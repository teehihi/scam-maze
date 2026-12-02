import { browserFrameWork } from "../../../game/world/streaming/frameWorkQueue";

interface RoomWorkState {
  readonly isEntryCovered: boolean;
  readonly outdoors: boolean;
  readonly streetPreparationBusy?: boolean;
}

const QUIET_RETRY_MS = 72;
const MAX_BUSY_WAIT_MS = 2600;

/** Wait for a shared, post-paint scheduler turn. Never start room-first work under
 * the entry curtain, and let walking/looking take priority for a bounded time. */
export function waitForRoomBackgroundTurn(room: RoomWorkState, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) return Promise.resolve(false);
  return new Promise(resolve => {
    let cancel: (() => void) | undefined;
    let eligibleSince: number | undefined;
    const finish = (ready: boolean) => {
      cancel?.();
      cancel = undefined;
      signal?.removeEventListener("abort", abort);
      resolve(ready);
    };
    const abort = () => finish(false);
    const retry = () => {
      const id = window.setTimeout(advance, QUIET_RETRY_MS);
      cancel = () => window.clearTimeout(id);
    };
    const canRun = () => !document.hidden && !room.isEntryCovered && (
      room.outdoors || !room.streetPreparationBusy || performance.now() - (eligibleSince ?? performance.now()) >= MAX_BUSY_WAIT_MS
    );
    function advance() {
      cancel = undefined;
      if (document.hidden || room.isEntryCovered) {
        eligibleSince = undefined;
        retry();
        return;
      }
      eligibleSince ??= performance.now();
      if (!canRun()) { retry(); return; }
      cancel = browserFrameWork.enqueue("hydrate", () => {
        cancel = undefined;
        if (canRun()) finish(true);
        else retry();
      }, room.outdoors);
    }
    signal?.addEventListener("abort", abort, { once: true });
    advance();
  });
}
