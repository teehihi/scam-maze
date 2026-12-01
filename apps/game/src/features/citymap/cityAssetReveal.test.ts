import * as T from "three";
import { describe, expect, it, vi } from "vitest";
import { createCityAssetReveal, createCityGeometryWarmup } from "./cityAssetReveal";

function harness() {
  const turns = new Set<() => void>();
  const calls: string[] = [];
  const warmer = {
    texture: vi.fn((_: T.Texture) => { calls.push("texture"); }),
    geometry: vi.fn((_: T.BufferGeometry) => { calls.push("geometry"); }),
    programs: vi.fn((_: T.Object3D): void | Promise<void> => { calls.push("programs"); }),
  };
  const queue = createCityAssetReveal(warmer, {
    schedule(run) { turns.add(run); return () => { turns.delete(run); }; },
  });
  const frame = () => {
    const run = turns.values().next().value!;
    turns.delete(run); run();
  };
  const asset = new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial({
    map: new T.DataTexture(new Uint8Array(16), 2, 2),
  }));
  return { queue, warmer, frame, turns, calls, asset };
}

describe("Saigon visible asset staging", () => {
  it("does not attach a model until textures, buffers and shader programs have taken separate turns", () => {
    const { queue, asset, calls, frame } = harness();
    const parent = new T.Group();
    queue.stage(asset, () => { calls.push("publish"); parent.add(asset); });
    expect(calls).toEqual([]);
    frame();
    expect(calls).toEqual(["texture"]);
    frame();
    expect(calls.at(-1)).toBe("geometry");
    frame();
    expect(calls.at(-1)).toBe("programs");
    expect(parent.children).toHaveLength(0);
    frame();
    expect(parent.children).toEqual([asset]);
  });

  it("shares previously uploaded asset resources and stays fair across overlapping loads", () => {
    const { queue, asset, warmer, frame, turns } = harness();
    const publish = vi.fn();
    queue.stage(asset, publish);
    queue.stage(asset.clone(), publish);
    expect(turns.size).toBe(1);
    for (let i = 0; i < 6; i++) frame();
    expect(warmer.texture).toHaveBeenCalledOnce();
    expect(warmer.geometry).toHaveBeenCalledOnce();
    expect(warmer.programs).toHaveBeenCalledTimes(2);
    expect(publish).toHaveBeenCalledTimes(2);
  });

  it("promotes nearby furniture out of a background idle wait and preserves regular progress", () => {
    const { queue, asset, frame, turns } = harness();
    const order: string[] = [];
    let near = false;
    queue.stage(new T.Group(), () => order.push("regular"));
    queue.stage(asset, () => order.push("near"), undefined, () => near);
    const firstScheduled = turns.values().next().value!;
    near = true;
    queue.refreshPriority();
    expect(turns.size).toBe(1);
    expect(turns.has(firstScheduled)).toBe(false);
    firstScheduled(); // A browser idle callback already handed off before cancellation.
    expect(order).toEqual([]);
    expect(turns.size).toBe(1);
    for (let i = 0; i < 6; i++) frame();
    expect(order).toEqual(["near", "regular"]);
  });

  it("falls back to a normal publish once even when GPU warmup fails", () => {
    const { queue, asset, warmer, frame, turns } = harness();
    const publish = vi.fn();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      warmer.texture.mockImplementationOnce(() => { throw new Error("driver"); });
      queue.stage(asset, publish);
      frame();
      expect(publish).not.toHaveBeenCalled();
      frame();
      expect(publish).toHaveBeenCalledOnce();
      expect(turns.size).toBe(0);
    } finally { warn.mockRestore(); }
  });

  it("discards staged and late assets after route disposal without publishing them", () => {
    const { queue, asset, frame, turns } = harness();
    const publish = vi.fn(), discard = vi.fn();
    queue.stage(asset, publish, discard);
    frame();
    const stale = turns.values().next().value!;
    queue.dispose();
    stale();
    queue.stage(asset, publish, discard);
    expect(publish).not.toHaveBeenCalled();
    expect(discard).toHaveBeenCalledTimes(2);
    expect(turns.size).toBe(0);
  });

  it("waits for shader readiness without queuing another compile or publishing early", async () => {
    const { queue, asset, warmer, frame, turns } = harness();
    let ready: () => void = () => {};
    warmer.programs.mockImplementationOnce(() => new Promise<void>(resolve => {ready=resolve;}));
    const published=vi.fn();
    queue.stage(asset,published);
    queue.stage(asset.clone(),published);
    for(let i=0;i<4;i++)frame();
    expect(warmer.programs).toHaveBeenCalledOnce();
    expect(published).not.toHaveBeenCalled();
    expect(queue.gpuStats()).toMatchObject({compiling:true,pending:2});
    expect(turns.size).toBe(0);
    ready();
    await Promise.resolve(); await Promise.resolve();
    while(turns.size)frame();
    expect(warmer.programs).toHaveBeenCalledTimes(2);
    expect(published).toHaveBeenCalledTimes(2);
  });

  it("slices asset discovery instead of traversing the GLB while its loader callback is running", () => {
    const { queue, warmer, frame } = harness();
    const object=new T.Group();
    const material=new T.MeshBasicMaterial();
    const geometry=new T.BoxGeometry();
    for(let i=0;i<400;i++)object.add(new T.Mesh(geometry,material));
    const published=vi.fn();
    queue.stage(object,published);
    frame();
    expect(warmer.geometry).not.toHaveBeenCalled();
    expect(published).not.toHaveBeenCalled();
    for(let i=0;i<12&&!published.mock.calls.length;i++)frame();
    expect(warmer.geometry).toHaveBeenCalledOnce();
    expect(published).toHaveBeenCalledOnce();
  });

  it("revalidates unfinished uploads after WebGL context restoration", () => {
    const texture=vi.fn(), geometry=vi.fn(), programs=vi.fn();
    let lost=false;
    const turns=new Set<()=>void>();
    const queue=createCityAssetReveal({texture,geometry,programs,contextLost:()=>lost},{
      schedule(run){turns.add(run);return()=>turns.delete(run);},
    });
    const frame=()=>{const cb=turns.values().next().value!;turns.delete(cb);cb();};
    const asset=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial({map:new T.DataTexture(new Uint8Array(16),2,2)}));
    const published=vi.fn();
    queue.stage(asset,published);
    frame();
    lost=true;
    frame();
    expect(turns.size).toBe(0);
    expect(texture).toHaveBeenCalledOnce();
    lost=false;
    queue.refreshPriority();
    for(let i=0;i<4;i++)frame();
    expect(texture).toHaveBeenCalledTimes(2);
    expect(published).toHaveBeenCalledOnce();
  });

  it("restores draw range, renderer target, clear and shadow settings if the scratch pass fails", () => {
    const previous = new T.WebGLRenderTarget(24, 24);
    const geometry = new T.BoxGeometry();
    geometry.setDrawRange(6, 18);
    const renderer = {
      autoClear: true, shadowMap: { needsUpdate: true },
      getContext: () => ({ isContextLost: () => false }),
      getRenderTarget: () => previous, getActiveCubeFace: () => 2, getActiveMipmapLevel: () => 1,
      setRenderTarget: vi.fn(),
      render: vi.fn(() => {
        expect(geometry.drawRange).toEqual({ start: 0, count: 3 });
        expect(renderer.autoClear).toBe(false);
        throw new Error("scratch error");
      }),
    };
    const warmer = createCityGeometryWarmup(renderer as unknown as T.WebGLRenderer);
    expect(() => warmer.upload(geometry)).toThrow("scratch error");
    expect(geometry.drawRange).toEqual({ start: 6, count: 18 });
    expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(previous, 2, 1);
    expect(renderer.autoClear).toBe(true);
    expect(renderer.shadowMap.needsUpdate).toBe(true);
    warmer.dispose();
  });
});
