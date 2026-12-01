import * as T from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { browserFrameWork } from "../../../../game/world/streaming/frameWorkQueue";
import { mountBinhTayStallModels } from "./binhTayStallModels";

const flush=async()=>{for(let i=0;i<10;i++)await Promise.resolve();};
function fixture() {
  const scene=new T.Group(), geometry=new T.BoxGeometry(), material=new T.MeshStandardMaterial();
  scene.add(new T.Mesh(geometry,material));
  return {gltf:{scene} as unknown as GLTF,dispose:vi.spyOn(geometry,"dispose")};
}
afterEach(()=>vi.restoreAllMocks());
describe("Binh Tay model hydration",()=>{
  it("holds at two active model fetches and attaches one prepared pack at a time",async()=>{
    const pending=new Set<()=>void>();
    vi.spyOn(browserFrameWork,"enqueue").mockImplementation((_,fn)=>{pending.add(fn);return()=>{pending.delete(fn);};});
    const load=vi.spyOn(GLTFLoader.prototype,"loadAsync").mockImplementation(async()=>fixture().gltf);
    const root=new T.Group(),controller=new AbortController();
    const done=mountBinhTayStallModels(root,controller.signal);
    await flush();
    expect(load).toHaveBeenCalledTimes(2);
    expect(root.children).toHaveLength(0);
    expect(pending.size).toBe(2);
    const first=pending.values().next().value!;
    pending.delete(first);first();
    await flush();
    expect(root.children).toHaveLength(1);
    expect(load).toHaveBeenCalledTimes(3);
    controller.abort();
    await done;
    expect(root.children).toHaveLength(1);
    expect(pending.size).toBe(0);
  });
  it("disposes a GLB decoded after the route was cancelled without enqueueing or attaching it",async()=>{
    const root=new T.Group(),controller=new AbortController();
    const item=fixture();
    const release:Array<()=>void>=[];
    vi.spyOn(GLTFLoader.prototype,"loadAsync").mockImplementation(()=>new Promise<GLTF>(resolve=>release.push(()=>resolve(item.gltf))));
    const enqueue=vi.spyOn(browserFrameWork,"enqueue");
    const pending=mountBinhTayStallModels(root,controller.signal);
    controller.abort();
    release.forEach(done=>done());
    await pending;
    expect(item.dispose).toHaveBeenCalledTimes(2);
    expect(enqueue).not.toHaveBeenCalled();
    expect(root.children).toHaveLength(0);
  });
});
