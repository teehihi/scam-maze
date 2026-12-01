import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const source = readFileSync("scripts/game-asset-worker.js","utf8");
interface WorkerFetch {
  request: Request;
  respondWith: (result: Promise<Response>) => void;
  waitUntil: (complete: Promise<unknown>) => void;
}

const buildWorker = (network = async () => new Response("asset", { headers:{"content-type":"model/gltf-binary"} })) => {
  const scope = "https://game.example/";
  let onFetch: ((event: WorkerFetch) => void) | undefined;
  const storage = new Map<string, Response>();
  const fetch = vi.fn(network);
  const writes: Promise<unknown>[] = [];
  runInNewContext(source, {
    revisions: {"asset.glb":"r1"},URL,fetch,
    self: {registration:{scope},addEventListener:(name: string,fn: (event: WorkerFetch)=>void)=>{
      if(name==="fetch") onFetch=fn;
    }},
    caches:{open:async()=>({
      match:async(key:string)=>storage.get(key)?.clone(),
      put:async(key:string,response:Response)=>{storage.set(key,response);},
    })},
  });
  const dispatch = (url="asset.glb",init?:RequestInit) => {
    let result: Promise<Response> | undefined;
    onFetch!({
      request:new Request(new URL(url,scope),init),
      respondWith: (next)=>{result=next;},
      waitUntil: (next)=>writes.push(next),
    });
    return result;
  };
  return {fetch,dispatch,storage,settle:()=>Promise.all(writes)};
};

describe("the on-demand story asset service worker",()=>{
  it("coalesces simultaneous cache misses and serves an ordinary warm retry from its revision",async()=>{
    const worker=buildWorker();
    const result=await Promise.all(Array.from({length:5},()=>worker.dispatch()!));
    expect(await Promise.all(result.map(res=>res.text()))).toEqual(Array(5).fill("asset"));
    await worker.settle();
    expect(await (await worker.dispatch()!).text()).toBe("asset");
    expect(worker.fetch).toHaveBeenCalledOnce();
    expect(worker.storage.size).toBe(1);
  });

  it("does not persist transient errors or route/Range requests",async()=>{
    let tries=0;
    const worker=buildWorker(async()=>++tries===1 ? new Response("not ready",{status:503}) : new Response("asset"));
    expect(worker.dispatch("page")).toBeUndefined();
    expect(worker.dispatch("asset.glb",{headers:{Range:"bytes=0-8"}})).toBeUndefined();
    expect((await worker.dispatch()!).status).toBe(503);
    expect((await worker.dispatch()!).status).toBe(200);
    expect((await worker.dispatch()!).status).toBe(200);
    await worker.settle();
    expect(worker.fetch).toHaveBeenCalledTimes(2);
  });
});
