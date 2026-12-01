/** Yield a foreground loading stage to a real browser paint. Hidden tabs may suspend rAF. */
export function waitForLoadingPaint(signal: AbortSignal): Promise<void> {
  if (signal.aborted || typeof window === "undefined" || typeof window.requestAnimationFrame !== "function" || document.hidden) {
    return Promise.resolve();
  }
  return new Promise(resolve => {
    let frame = 0;
    const finish = () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(deadline);
      signal.removeEventListener("abort",finish);
      resolve();
    };
    // rAF runs *before* paint; schedule the next one so a new loading screen can become visible first.
    frame = window.requestAnimationFrame(() => { frame = window.requestAnimationFrame(finish); });
    const deadline = window.setTimeout(finish,80);
    signal.addEventListener("abort",finish,{once:true});
  });
}
