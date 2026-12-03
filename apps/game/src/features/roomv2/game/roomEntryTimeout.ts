import { AssetLoadError } from "../../../game/loading/loadingErrors";

export const ROOM_ENTRY_TIMEOUT_MS = 25_000;

/**
 * A renderer that cannot produce a live frame must not strand the entry curtain.
 * Time only the post-restore frame in the foreground: city construction, network
 * loading and native browser throttling in hidden tabs are not frame failures.
 */
export function waitForRoomPresentation(
  waitForFrame: (signal: AbortSignal) => Promise<void>,
  signal?: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const frame = new AbortController();
    let remaining = ROOM_ENTRY_TIMEOUT_MS;
    let timer: number | undefined;
    let since = 0;
    let settled = false;
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", schedule);
      signal?.removeEventListener("abort", cancel);
      if (!frame.signal.aborted) frame.abort();
      callback();
    };
    const cancel = () => finish(() => reject(new DOMException("Room entry was cancelled.", "AbortError")));
    function schedule() {
      if (timer !== undefined) {
        window.clearTimeout(timer);
        timer = undefined;
        remaining -= performance.now() - since;
      }
      if (document.hidden || settled) return;
      since = performance.now();
      timer = window.setTimeout(() => {
        timer = undefined;
        finish(() => reject(new AssetLoadError("stalled", "The restored view did not render in time.")));
      }, Math.max(0, remaining));
    }
    if (signal?.aborted) { cancel(); return; }
    signal?.addEventListener("abort", cancel, { once: true });
    document.addEventListener("visibilitychange", schedule);
    schedule();
    try {
      void waitForFrame(frame.signal).then(() => finish(resolve), error => finish(() => reject(error)));
    } catch (error) { finish(() => reject(error)); }
  });
}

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
