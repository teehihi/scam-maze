/** Resume first shows the saved camera; ambient traffic and population fill in on later frames. */
export function createCityAmbientQueue() {
  let stopped = false;
  let started = false;
  let cancelPending: (() => void) | undefined;
  const tasks: Array<() => void> = [];

  const scheduleNext = () => {
    if (stopped || !tasks.length) return;
    // Spread mounts across different frames even when the idle callback is not supported or
    // several jobs would fit into a single idle period. No job may run before the first paint.
    const frame = window.requestAnimationFrame(() => {
      const run = () => {
        cancelPending = undefined;
        if (stopped) return;
        const task = tasks.shift();
        try { task?.(); }
        catch (error) { console.error("[saigon] ambient life failed to attach:", error); }
        scheduleNext();
      };
      if (typeof window.requestIdleCallback === "function") {
        const id = window.requestIdleCallback(run, { timeout: 500 });
        cancelPending = () => window.cancelIdleCallback(id);
      } else {
        const id = window.setTimeout(run, 0);
        cancelPending = () => window.clearTimeout(id);
      }
    });
    cancelPending = () => window.cancelAnimationFrame(frame);
  };

  return {
    add(task: () => void) {
      tasks.push(task);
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
