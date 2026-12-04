// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { Engine } from "./engine";

const asEngine = (value: unknown) => value as Engine;
afterEach(() => vi.unstubAllGlobals());

describe("room entry render work", () => {
  it("still paints on ordinary adoption but skips the extra warm draw under a guarded curtain", () => {
    const frame = vi.fn();
    const container = document.createElement("div");
    const fake = {
      opts: { prepareEntry: true },
      renderer: { domElement: document.createElement("canvas"), getSize: () => ({ x: 0, y: 0 }) },
      renderWarmFrame: frame,
    };
    Engine.prototype.attachTo.call(asEngine(fake), container, vi.fn(), true);
    expect(container.contains(fake.renderer.domElement)).toBe(true);
    expect(frame).not.toHaveBeenCalled();
    Engine.prototype.attachTo.call(asEngine(fake), container, vi.fn());
    expect(frame).toHaveBeenCalledOnce();
  });

  it.each([false, true])("warms arms but draws the hidden room only for indoor entry (street=%s)", async (outdoorRestore) => {
    const compile = vi.fn();
    const warmDraw = vi.fn();
    const arms = vi.fn();
    const fake = {
      opts: { prepareEntry: true, outdoorRestore },
      arms: { ready: Promise.resolve() },
      updateCamera: vi.fn(), updateArms: arms,
      ui: { fade: 1 }, finalPass: { uniforms: { uFade: { value: 0 } } },
      renderer: { compile }, renderWarmFrame: warmDraw,
    };
    const callEntry = Engine.prototype as unknown as { prepareEntryFrame(): Promise<void> };
    await callEntry.prepareEntryFrame.call(fake);
    expect(arms).toHaveBeenCalledOnce();
    expect(compile).toHaveBeenCalledTimes(outdoorRestore ? 0 : 1);
    expect(warmDraw).toHaveBeenCalledTimes(outdoorRestore ? 0 : 1);
  });

  it("does no hidden render or simulation while awaiting street terrain, then immediately resumes", () => {
    const request = vi.fn(() => 1);
    vi.stubGlobal("requestAnimationFrame", request);
    const started = new Error("frame reached the world");
    const readWorld = vi.fn(() => { throw started; });
    const fake = {
      live: true, disposed: false, t: 0, entryCovered: true, checkpointRestorePending: true,
      loop: vi.fn(),
      get outside() { return readWorld(); },
    };
    for (let i = 0; i < 60; i++) Engine.prototype.loop.call(asEngine(fake), i * 1000 / 60);
    expect(request).toHaveBeenCalledTimes(60);
    expect(readWorld).not.toHaveBeenCalled();
    expect(fake.t).toBeCloseTo(59 / 60);
    fake.checkpointRestorePending = false;
    expect(() => Engine.prototype.loop.call(asEngine(fake), 1000)).toThrow(started);
    expect(readWorld).toHaveBeenCalledOnce();
  });
});
