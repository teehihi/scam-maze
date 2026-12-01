import type { City, CityRect } from "./cityGen";
import { buildSaigonLayout, restoreCityLayout, type CityLayoutPhases, type CityLayoutReply, type CityLayoutSuccess } from "./cityLayoutData";

type LayoutWorker = Pick<Worker, "onmessage" | "onerror" | "onmessageerror" | "terminate" | "postMessage">;
type RequestOptions = { signal?: AbortSignal; createWorker?: () => LayoutWorker; timeoutMs?: number };

export interface PreparedSaigonCity {
  city: City;
  protectedSolidRects: readonly CityRect[];
  execution: "worker" | "main";
  computeMs: number;
  restoreMs: number;
  workerStartupAndTransitMs: number | null;
  phases: CityLayoutPhases;
}

function abortError(signal?: AbortSignal) {
  return signal?.reason ?? new DOMException("City layout preparation cancelled", "AbortError");
}

export function requestCityLayout(
  rectangles: readonly CityRect[],
  options: RequestOptions = {},
): Promise<CityLayoutSuccess> {
  const { signal, createWorker = () => new Worker(new URL("./cityLayout.worker.ts", import.meta.url), { type: "module" }) } = options;
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(abortError(signal)); return; }
    const worker = createWorker();
    let settled = false;
    let timeout: ReturnType<typeof setTimeout>;
    const finish = (result: CityLayoutReply | null, error?: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      signal?.removeEventListener("abort", onAbort);
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
      worker.terminate();
      if (!result || "error" in result) reject(error ?? new Error(result?.error ?? "City layout unavailable"));
      else resolve(result);
    };
    const onAbort = () => finish(null, abortError(signal));
    timeout = setTimeout(() => finish(null, new Error("City layout worker timed out")), options.timeoutMs ?? 45_000);
    signal?.addEventListener("abort", onAbort, { once: true });
    worker.onmessage = (event: MessageEvent<CityLayoutReply>) => finish(event.data);
    worker.onerror = () => finish(null, new Error("Could not initialize the city layout worker"));
    worker.onmessageerror = () => finish(null, new Error("Could not decode the city layout"));
    try { worker.postMessage(rectangles); } catch (error) { finish(null, error); }
  });
}

export async function prepareSaigonLayout(
  protectedSolidRects: readonly CityRect[],
  options: RequestOptions = {},
): Promise<PreparedSaigonCity> {
  const { signal } = options;
  if (signal?.aborted) throw abortError(signal);
  if (typeof Worker !== "undefined" || options.createWorker) {
    try {
      const requested = performance.now();
      const { data, computeMs, phases } = await requestCityLayout(protectedSolidRects, options);
      if (signal?.aborted) throw abortError(signal);
      const start = performance.now();
      const city = restoreCityLayout(data);
      return { city, protectedSolidRects, execution: "worker", computeMs, restoreMs: performance.now() - start,
        workerStartupAndTransitMs: Math.max(0,start-requested-computeMs), phases };
    } catch (error) {
      if (signal?.aborted) throw error;
      // An unavailable worker must not leave the main loading screen waiting indefinitely.
      if (import.meta.env.DEV) console.warn("City layout worker unavailable; using the synchronous generator.", error);
    }
  }
  const start = performance.now();
  const phases: CityLayoutPhases = {};
  return { city: buildSaigonLayout(protectedSolidRects, (label, ms) => { phases[label]=ms; }), protectedSolidRects,
    execution: "main", computeMs: performance.now() - start, restoreMs: 0, workerStartupAndTransitMs:null, phases };
}
