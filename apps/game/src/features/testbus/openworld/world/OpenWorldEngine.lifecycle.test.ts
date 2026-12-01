import { describe, expect, it, vi } from "vitest";
import { OpenWorldEngine } from "./OpenWorldEngine";

const browser = window as Window & { __saigonWorld?: unknown };

function ownedRuntime() {
  const disposable = { dispose: vi.fn() };
  const engine = Object.assign(Object.create(OpenWorldEngine.prototype), {
    external: null, raf: 0, cleanupListeners: vi.fn(), audio: disposable,
    traffic: disposable, streamer: disposable, atmosphere: disposable,
    districts: disposable, boardingHouse: disposable, street: disposable,
    cast: disposable, storyNpcs: disposable, humanPresence: new Map(),
    cityRT: disposable, warmupRT: disposable, dropTex: disposable, exteriorGlassMat: disposable,
    rainGlassMats: [], renderer: { dispose: vi.fn(), domElement: document.createElement("canvas") },
  }) as Pick<OpenWorldEngine, "dispose"> & { exposeDebugHandle(): void };
  return engine;
}

describe("owned OpenWorldEngine route disposal", () => {
  it("releases the global debug handle that retains the old world", () => {
    const engine = ownedRuntime();
    try {
      engine.exposeDebugHandle();
      expect(browser.__saigonWorld).toBeDefined();
      engine.dispose();
      expect(browser.__saigonWorld).toBeUndefined();
    } finally { delete browser.__saigonWorld; }
  });

  it("makes delayed cleanup ownership-safe during remounts", () => {
    const first = ownedRuntime(), second = ownedRuntime();
    try {
      first.exposeDebugHandle();
      const old = browser.__saigonWorld;
      second.exposeDebugHandle();
      const current = browser.__saigonWorld;
      expect(current).not.toBe(old);
      first.dispose();
      expect(browser.__saigonWorld).toBe(current);
      second.dispose();
      expect(browser.__saigonWorld).toBeUndefined();
    } finally { delete browser.__saigonWorld; }
  });
});
