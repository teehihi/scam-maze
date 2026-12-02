import { afterEach, expect, it, vi } from "vitest";
import { OpenWorldEngine } from "./OpenWorldEngine";

const start = OpenWorldEngine.prototype.startStandaloneFrames;

afterEach(() => vi.restoreAllMocks());
function provisionalEngine(overrides: Record<string, unknown> = {}) {
  return {
    disposed: false, external: null, raf: 0, clock: { start: vi.fn() },
    syncCamera: vi.fn(), tick: vi.fn(), ...overrides,
  };
}

it("sets camera to mounted spawn before scheduling the single first render", () => {
  const events: string[] = [];
  const frame = vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => { events.push("frame"); return 7; });
  const host = provisionalEngine();
  host.syncCamera.mockImplementation(() => events.push("camera"));
  host.clock.start.mockImplementation(() => events.push("clock"));
  const engine = host as unknown as OpenWorldEngine;
  start.call(engine);
  start.call(engine);
  expect(events).toEqual(["camera", "clock", "frame"]);
  expect(frame).toHaveBeenCalledExactlyOnceWith(host.tick);
  expect(host.tick).not.toHaveBeenCalled();
});

it("does not start a loop for embedded or disposed maps", () => {
  const frame = vi.spyOn(window, "requestAnimationFrame");
  for (const overrides of [{ disposed: true }, { external: {} }]) {
    const host = provisionalEngine(overrides);
    start.call(host as unknown as OpenWorldEngine);
    expect(host.syncCamera).not.toHaveBeenCalled();
  }
  expect(frame).not.toHaveBeenCalled();
});
