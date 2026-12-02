import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { waitForRoomBackgroundTurn } from "./roomBackgroundTurn";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame", "performance"] });
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  vi.stubGlobal("requestIdleCallback", undefined);
});

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it("never starts while the room is covered; waits for a post-paint gap after moving", async () => {
  const room = { isEntryCovered: true, outdoors: false, streetPreparationBusy: true };
  const start = vi.fn();
  const pending = waitForRoomBackgroundTurn(room).then(start);
  await vi.advanceTimersByTimeAsync(4000);
  expect(start).not.toHaveBeenCalled();
  room.isEntryCovered = false;
  await vi.advanceTimersByTimeAsync(500);
  expect(start).not.toHaveBeenCalled();
  room.streetPreparationBusy = false;
  await vi.advanceTimersByTimeAsync(140);
  await pending;
  expect(start).toHaveBeenCalledExactlyOnceWith(true);
});

it("bounds waiting during continuous input, but immediately cancels when the scene is left", async () => {
  const room = { isEntryCovered: false, outdoors: false, streetPreparationBusy: true };
  const resolveSoon = waitForRoomBackgroundTurn(room);
  await vi.advanceTimersByTimeAsync(2850);
  await expect(resolveSoon).resolves.toBe(true);
  const abort = new AbortController();
  const pending = waitForRoomBackgroundTurn({ ...room, isEntryCovered: true }, abort.signal);
  abort.abort();
  await vi.advanceTimersByTimeAsync(5000);
  await expect(pending).resolves.toBe(false);
});

it("makes prep urgent when the player leaves before it has finished", async () => {
  const room = { isEntryCovered: false, outdoors: false, streetPreparationBusy: true };
  const start = vi.fn();
  void waitForRoomBackgroundTurn(room).then(start);
  await vi.advanceTimersByTimeAsync(500);
  room.outdoors = true;
  await vi.advanceTimersByTimeAsync(140);
  expect(start).toHaveBeenCalledExactlyOnceWith(true);
});
