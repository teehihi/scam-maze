import { browserFrameWork } from "../../game/world/streaming/frameWorkQueue";

/** Resume first shows the saved camera; ambient traffic and population fill in on later frames. */
export function createCityAmbientQueue() {
  let stopped = false;
  let started = false;
  let cancelPending: (() => void) | undefined;
  const tasks: Array<() => void> = [];
  const scheduleNext = () => {
    if (!started || stopped || cancelPending || !tasks.length) return;
    cancelPending = browserFrameWork.enqueue("ambient", () => {
      cancelPending = undefined;
      if (stopped) return;
      try { tasks.shift()?.(); }
      catch (error) { console.error("[saigon] ambient life failed to attach:", error); }
      scheduleNext();
    });
  };
  return {
    add(task: () => void) {
      if (stopped) return;
      tasks.push(task);
      scheduleNext();
    },
    start() {
      if (started || stopped) return;
      started = true;
      scheduleNext();
    },
    dispose() {
      stopped = true;
      cancelPending?.();
      cancelPending = undefined;
      tasks.length = 0;
    },
  };
}
