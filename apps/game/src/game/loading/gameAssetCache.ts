// A short, ordered queue of genuinely shared street resources. Heavy landmarks,
// traffic and parked map routes are never proactively fetched here. Furniture
// already starts with the native street, so do not race it with a second request.
const STREET_STARTER = [
  "/assets/testbus/ow/images/survey/map.webp",
  "/assets/testbus/ow/images/survey/normal.webp",
  "/assets/testbus/ow/images/survey/rough.webp",
] as const;

export function registerGameAssetCache(): void {
  if (!import.meta.env.PROD || !window.isSecureContext || !("serviceWorker" in navigator)) return;
  void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}game-asset-worker.js`).catch(() => undefined);
}

/** Fetch static bytes only, one at a time. Three decodes them later at their usual use sites. */
export async function prefetchStreetStarter(signal: AbortSignal): Promise<void> {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (!navigator.serviceWorker?.controller || connection?.saveData || /^(slow-)?2g$/.test(connection?.effectiveType ?? "")) return;
  const init: RequestInit & { priority: "low" } = { signal, priority: "low" };
  for (const url of STREET_STARTER) {
    if (signal.aborted || document.hidden) return;
    try {
      const response = await fetch(url, init);
      // Drain, don't keep a second copy of a GLB in JS memory.
      const reader = response.body?.getReader();
      if (!reader) continue;
      try { while (!(await reader.read()).done) { /* only cache the response */ } }
      finally { reader.releaseLock(); }
    } catch { if (signal.aborted) return; }
  }
}
