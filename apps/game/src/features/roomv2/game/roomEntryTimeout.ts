import { AssetLoadError } from "../../../game/loading/loadingErrors";

export const ROOM_ENTRY_TIMEOUT_MS = 25_000;

/** Cancellation releases a room's renderer, even when an import or shader promise never resolves. */
export function waitForRoomEntry<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const finish = (callback: () => void) => {
      window.clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      callback();
    };
    const onAbort = () => finish(() => reject(new DOMException("Room entry was cancelled.", "AbortError")));
    const timer = window.setTimeout(() => finish(() => reject(new AssetLoadError("stalled", "Preparing the room timed out."))), ROOM_ENTRY_TIMEOUT_MS);
    signal.addEventListener("abort", onAbort, { once: true });
    work.then(result => finish(() => resolve(result)), error => finish(() => reject(error)));
    if (signal.aborted) onAbort();
  });
}
