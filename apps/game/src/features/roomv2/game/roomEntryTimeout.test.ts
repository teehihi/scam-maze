// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ROOM_ENTRY_TIMEOUT_MS, waitForRoomPresentation } from "./roomEntryTimeout";

describe("the live room/street entry frame", () => {
  let hidden: boolean;
  beforeEach(() => {
    vi.useFakeTimers();
    hidden = false;
    vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
    vi.spyOn(performance, "now").mockImplementation(() => Date.now());
  });
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

  it("releases the curtain as soon as the actual frame arrives", async () => {
    let paint!: () => void;
    const prepared = waitForRoomPresentation(() => new Promise<void>(resolve => { paint = resolve; }));
    await vi.advanceTimersByTimeAsync(10);
    paint();
    await expect(prepared).resolves.toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("recovers from a stuck renderer without counting time tabbed away", async () => {
    const fail = vi.fn();
    let frameSignal!: AbortSignal;
    const failed = waitForRoomPresentation(signal => {
      frameSignal = signal;
      return new Promise<void>(() => {});
    }).catch(fail);
    await vi.advanceTimersByTimeAsync(5000);
    hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(ROOM_ENTRY_TIMEOUT_MS * 3);
    expect(fail).not.toHaveBeenCalled();
    hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(ROOM_ENTRY_TIMEOUT_MS - 5001);
    expect(fail).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await failed;
    expect(fail).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ code: "stalled" }));
    expect(frameSignal.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("removes the live waiter when the player cancels without unlocking the curtain", async () => {
    const transition = new AbortController();
    let child!: AbortSignal;
    const prepared = waitForRoomPresentation(signal => {
      child = signal;
      return new Promise<void>(resolve => signal.addEventListener("abort", () => resolve(), { once: true }));
    }, transition.signal);
    const rejected = expect(prepared).rejects.toMatchObject({ name: "AbortError" });
    transition.abort();
    await rejected;
    expect(child.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});
