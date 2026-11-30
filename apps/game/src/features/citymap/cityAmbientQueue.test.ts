import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCityAmbientQueue } from "./cityAmbientQueue";

describe("deferred Saigon ambient jobs", () => {
  const raf = vi.fn<(callback: FrameRequestCallback) => number>();
  const idle = vi.fn<(callback: () => void) => number>();
  beforeEach(() => {
    raf.mockReset().mockReturnValue(101);
    idle.mockReset().mockReturnValue(201);
    vi.stubGlobal("requestAnimationFrame", raf);
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    vi.stubGlobal("requestIdleCallback", idle);
    vi.stubGlobal("cancelIdleCallback", vi.fn());
  });
  afterEach(() => vi.unstubAllGlobals());

  it("starts only when the restored scene is visible and runs at most one job per frame", () => {
    const queue = createCityAmbientQueue();
    const order: number[] = [];
    queue.add(() => { order.push(1); });
    queue.add(() => { order.push(2); });
    expect(raf).not.toHaveBeenCalled();
    queue.start();
    queue.start();
    expect(order).toEqual([]);
    expect(raf).toHaveBeenCalledOnce();
    raf.mock.calls[0][0](0);
    expect(order).toEqual([]);
    idle.mock.calls[0][0]();
    expect(order).toEqual([1]);
    expect(idle).toHaveBeenCalledOnce();
    raf.mock.calls[1][0](16);
    idle.mock.calls[1][0]();
    expect(order).toEqual([1, 2]);
    expect(raf).toHaveBeenCalledTimes(2);
  });

  it("falls back to a later timer when idle callbacks are unavailable", async () => {
    vi.stubGlobal("requestIdleCallback", undefined);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const queue = createCityAmbientQueue();
      const task = vi.fn();
      queue.add(task);
      queue.start();
      raf.mock.calls[0][0](0);
      expect(task).not.toHaveBeenCalled();
      await vi.runOnlyPendingTimersAsync();
      expect(task).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("cancels queued work on exit/remount, including a late callback", () => {
    const queue = createCityAmbientQueue();
    const task = vi.fn();
    queue.add(task);
    queue.start();
    raf.mock.calls[0][0](0);
    queue.dispose();
    expect(window.cancelIdleCallback).toHaveBeenCalledWith(201);
    idle.mock.calls[0][0]();
    queue.start();
    expect(task).not.toHaveBeenCalled();
    expect(raf).toHaveBeenCalledOnce();
  });
});
