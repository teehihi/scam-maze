type Lane = "upload" | "ambient" | "hydrate";
type Entry = { run: () => void; lane: Lane; near: boolean };
type IdleSlice = { didTimeout: boolean; timeRemaining(): number };

/**
 * One renderer-wide preparation turn per visual frame. RAF opens a gate, while the
 * task itself runs after paint (timer/idle). Idle notifications are not a budget by
 * themselves: a slow frame suppresses work briefly, and starvation has a hard bound.
 */
export const browserFrameWork = (() => {
  let tasks: Entry[] = [];
  let cancel: (() => void) | undefined;
  let pendingNear = false;
  let version = 0;
  let previousFrame: number | undefined;
  let slowDeferrals = 0;
  let foregroundTurns = 0;
  const metrics = { completed: 0, slowDeferrals: 0, maxTaskMs: 0 };
  const pending = () => tasks.some(task => task.near);

  function schedule() {
    if (!tasks.length) { previousFrame = undefined; return; }
    const near = pending();
    if (cancel) {
      if (!near || pendingNear) return;
      cancel(); // An imminent asset need not wait for a background idle deadline.
    }
    pendingNear = near;
    const stamp = ++version;
    const frame = window.requestAnimationFrame(ts => {
      if (stamp !== version) return;
      cancel = undefined;
      const overloaded = previousFrame !== undefined && ts - previousFrame > 24;
      previousFrame = ts;
      if (overloaded && slowDeferrals < (near ? 1 : 2)) {
        slowDeferrals++;
        metrics.slowDeferrals++;
        schedule();
        return;
      }
      const execute = (idle?: IdleSlice) => {
        if (stamp !== version) return;
        cancel = undefined;
        if (idle && !idle.didTimeout && idle.timeRemaining() < 2 && slowDeferrals < 2 && !pending()) {
          slowDeferrals++;
          metrics.slowDeferrals++;
          schedule();
          return;
        }
        slowDeferrals = 0;
        // Re-read priority at execution: queue membership may have changed since RAF.
        const foreground = tasks.findIndex(task => task.near);
        const background = tasks.findIndex(task => !task.near);
        const index = foreground >= 0 && (foregroundTurns < 3 || background < 0) ? foreground : Math.max(0, background);
        const [entry] = tasks.splice(index, 1);
        if (entry) {
          foregroundTurns = entry.near ? foregroundTurns + 1 : 0;
          const start = performance.now();
          try { entry.run(); }
          finally {
            metrics.completed++;
            metrics.maxTaskMs = Math.max(metrics.maxTaskMs, performance.now() - start);
            schedule();
          }
        }
      };
      if (!near && typeof window.requestIdleCallback === "function") {
        const idle = window.requestIdleCallback(execute, { timeout: 150 });
        cancel = () => window.cancelIdleCallback(idle);
      } else {
        const timer = window.setTimeout(execute, 0);
        cancel = () => window.clearTimeout(timer);
      }
    });
    cancel = () => window.cancelAnimationFrame(frame);
  }

  return {
    enqueue(lane: Lane, run: () => void, near = false): () => void {
      const task = {run, lane, near};
      tasks.push(task);
      schedule();
      return () => {
        const i = tasks.indexOf(task);
        if (i < 0) return;
        tasks.splice(i, 1);
        if (!tasks.length) {
          version++;
          cancel?.();
          cancel = undefined;
          previousFrame = undefined;
          slowDeferrals = 0;
          foregroundTurns = 0;
        }
      };
    },
    stats() {
      return { ...metrics, uploads: tasks.filter(t => t.lane === "upload").length,
        ambient: tasks.filter(t => t.lane === "ambient").length, hydrationStarts: tasks.filter(t => t.lane === "hydrate").length };
    },
  };
})();
