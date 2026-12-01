import { afterEach, describe, expect, it, vi } from "vitest";
import { createChapterLoader } from "./chapterLoader";
import { fetchAssetProbe } from "./assetFetcher";
import { verifyAsset } from "./assetVerification";
import { createFakeFetch, createTestDeps, makeGlb, makePng, TEST_CHAPTER } from "../../test/fakeAssets";

const newGame = {kind:"new-game", chapterId:TEST_CHAPTER.id} as const;

afterEach(() => vi.useRealTimers());

describe("chapter startup boundaries and buffers", () => {
  it("drains the GLB, retains only its split header and JSON, and still detects truncation", async () => {
    const bytes = makeGlb(undefined,5 * 1024 * 1024);
    const signal = new AbortController().signal;
    const fake = createFakeFetch();
    const pending = fake.manual("/model.glb");
    const promise = fetchAssetProbe("/model.glb","gltf",{fetchImpl:fake.fetchImpl,signal,onProgress:()=>{}});
    const prefixEnd = 20 + new DataView(bytes.buffer).getUint32(12,true);
    pending.respond({contentLength:bytes.byteLength});
    pending.push(bytes.slice(0,11));
    pending.push(bytes.slice(11,prefixEnd+30));
    pending.push(bytes.slice(prefixEnd+30));
    pending.finish();
    const full = await promise;
    expect(full.prefix.byteLength).toBe(prefixEnd);
    expect(full.byteLength).toBe(bytes.byteLength);
    expect(verifyAsset("gltf",full.prefix,full.byteLength)).toEqual({ok:true});
    expect(verifyAsset("gltf",full.prefix,full.byteLength-1)).toMatchObject({ok:false});
  });

  it("starts required assets first and never opens more than three concurrent requests", async () => {
    const fake=createFakeFetch();
    const assets=Array.from({length:8},(_,i)=>({
      id:String(i),url:`/file-${i}.png`,kind:"image" as const,loadingText:"File",optional:i<3,
    }));
    const handles=assets.map(asset=>fake.manual(asset.url));
    const deps=createTestDeps(fake.fetchImpl,{getChapter:()=>({...TEST_CHAPTER,assets})});
    const loader=createChapterLoader(newGame,deps);
    loader.start();
    expect(fake.calls).toEqual(assets.slice(3,6).map(asset=>asset.url));
    handles.slice(3,6).forEach(handle=>{handle.respond();handle.push(makePng());handle.finish();});
    await vi.waitFor(()=>expect(fake.calls).toHaveLength(6));
    expect(fake.calls.slice(3,6)).toEqual([assets[6].url,assets[7].url,assets[0].url]);
    loader.cancel();
  });

  it("times out a required stalled asset even as optional bytes keep arriving", async () => {
    vi.useFakeTimers();
    const fake=createFakeFetch();
    const optional={id:"optional",url:"/hello.png",kind:"image" as const,loadingText:"Optional",optional:true};
    const optionalDownload=fake.manual(optional.url);
    const [model,texture]=TEST_CHAPTER.assets;
    const stall=fake.manual(model.url);
    fake.serve(texture.url,makePng());
    const loader=createChapterLoader(newGame,createTestDeps(fake.fetchImpl,{
      getChapter:()=>({...TEST_CHAPTER,assets:[model,texture,optional]}),
      stallTimeoutMs:500,
    }));
    loader.start();
    stall.respond({contentLength:800});
    optionalDownload.respond({contentLength:500});
    for(let i=0;i<6;i++){
      optionalDownload.push(new Uint8Array(8));
      await vi.advanceTimersByTimeAsync(81);
    }
    expect(loader.getSnapshot().stage).toBe("loading-assets");
    await vi.advanceTimersByTimeAsync(30);
    expect(loader.getSnapshot().error).toMatchObject({code:"stalled"});
    expect(optionalDownload.signal?.aborted).toBe(true);
  });

  it("reports timeout even if the fetch implementation settles neither on failure nor cancellation", async () => {
    vi.useFakeTimers();
    const fetchImpl=vi.fn(()=>new Promise<Response>(()=>{}));
    const loader=createChapterLoader(newGame,createTestDeps(fetchImpl,{stallTimeoutMs:300}));
    loader.start();
    await vi.advanceTimersByTimeAsync(301);
    expect(loader.getSnapshot().error?.code).toBe("stalled");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("defers entry work to the curtain boundary and avoids probing a throwaway GPU context", async () => {
    let resume!: () => void;
    const yieldToPaint = vi.fn(() => new Promise<void>(resolve => { resume=resolve; }));
    const probeDevice = vi.fn(() => ({ok:true} as const));
    const probeRoomDevice = vi.fn(() => ({ok:true} as const));
    const fetchImpl = vi.fn(() => Promise.reject(new Error("No room manifest fetch.")));
    const loader = createChapterLoader({...newGame,entryScene:"room"},createTestDeps(fetchImpl,{
      yieldToPaint,probeDevice,probeRoomDevice,getChapter:()=>({...TEST_CHAPTER,gameplayAvailable:true}),
    }));
    loader.start();
    expect(loader.getSnapshot().stage).toBe("starting");
    expect(probeRoomDevice).not.toHaveBeenCalled();
    resume();
    await vi.waitFor(()=>expect(loader.getSnapshot().stage).toBe("ready"));
    expect(probeDevice).not.toHaveBeenCalled();
    expect(probeRoomDevice).toHaveBeenCalledOnce();
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
