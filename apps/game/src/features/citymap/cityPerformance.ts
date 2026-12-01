/** Dev-only Saigon telemetry. No animation loop, no scene traversal, and no blocking GPU reads. */
import { CityRenderAttribution } from "./cityRenderAttribution";
const FRAME_LIMIT = 4096;
const MAX_BENCHMARK_FRAME_LIMIT = 65536;
const MAX_EVENTS = 160;
const GPU_SAMPLE_EVERY = 10;
const GPU_MAX_PENDING = 4;

class Recent<T> {
  private values: T[] = [];
  private cursor = 0;
  dropped = 0;
  private capacity: number;
  constructor(capacity: number) { this.capacity = capacity; }
  push(value: T) {
    if (this.values.length < this.capacity) { this.values.push(value); return; }
    this.values[this.cursor] = value;
    this.cursor = (this.cursor + 1) % this.capacity;
    this.dropped++;
  }
  list(): T[] { return [...this.values.slice(this.cursor), ...this.values.slice(0,this.cursor)]; }
  clear(capacity = this.capacity) { this.values = []; this.cursor = 0; this.dropped = 0; this.capacity = capacity; }
}

/** Median is interpolated; tail percentiles use the nearest observed rank. Empty does not mean zero cost. */
export function summarizeTimings(samples: readonly number[]) {
  if (!samples.length) return null;
  const ordered = [...samples].sort((a,b) => a-b);
  const count = ordered.length;
  const mid = count >>> 1;
  const rank = (p: number) => ordered[Math.ceil(p * count) - 1];
  return {
    count, meanMs: ordered.reduce((a,b) => a+b,0)/count,
    medianMs: count % 2 ? ordered[mid] : (ordered[mid-1]+ordered[mid])/2,
    p95Ms: rank(.95), p99Ms: rank(.99), maxMs: ordered[count-1],
  };
}

/** Average of the slowest 1% of frame times, then converted to FPS. */
export function slowestOnePercentFps(samples: readonly number[]) {
  if (samples.length < 100) return null;
  const slowCount = Math.ceil(samples.length / 100);
  const tail = [...samples].sort((a,b) => b-a).slice(0,slowCount);
  const meanMs = tail.reduce((a,b) => a+b,0)/slowCount;
  return meanMs > 0 ? 1000/meanMs : null;
}

interface TimerExtension { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number }
type GpuContext = Pick<WebGL2RenderingContext, "createQuery" | "deleteQuery" | "beginQuery" |
  "endQuery" | "getQueryParameter" | "getParameter" | "isContextLost"> & {
  getExtension(name: "EXT_disjoint_timer_query_webgl2"): unknown;
  QUERY_RESULT_AVAILABLE: number;
  QUERY_RESULT: number;
};

export function createNonBlockingGpuTimer(gl: GpuContext, onSample: (ms: number) => void) {
  const ext = gl.getExtension("EXT_disjoint_timer_query_webgl2") as TimerExtension | null;
  if (!ext) return undefined;
  const pending: WebGLQuery[] = [];
  let active: WebGLQuery | undefined;
  let frames = 0;
  const clear = () => {
    for (const query of pending) gl.deleteQuery(query);
    pending.length = 0;
  };
  return {
    begin() {
      if (gl.isContextLost()) { active = undefined; pending.length = 0; return; }
      // Never request QUERY_RESULT until the GPU marks it available.
      if (pending.length) {
        const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
        if (disjoint) clear();
        else {
          while (pending.length && gl.getQueryParameter(pending[0],gl.QUERY_RESULT_AVAILABLE)) {
            const query = pending.shift()!;
            const ns = gl.getQueryParameter(query,gl.QUERY_RESULT) as number;
            if (Number.isFinite(ns) && ns >= 0) onSample(ns/1e6);
            gl.deleteQuery(query);
          }
        }
      }
      if (++frames % GPU_SAMPLE_EVERY !== 0 || pending.length >= GPU_MAX_PENDING) return;
      const query = gl.createQuery();
      if (query) {
        gl.beginQuery(ext.TIME_ELAPSED_EXT,query);
        active = query;
      }
    },
    end() {
      if (!active) return;
      if (!gl.isContextLost()) { gl.endQuery(ext.TIME_ELAPSED_EXT); pending.push(active); }
      active = undefined;
    },
    reset() { this.end(); clear(); frames = 0; },
    dispose() { this.end(); clear(); },
  };
}

type RendererCounters = { calls: number; triangles: number; geometries: number; textures: number };
type QueueValue = number | null;
export type SaigonPerfWork = "textureUploadSubmit" | "geometryUploadSubmit" | "shaderCompileSubmit" | "cityAmbientUpdate" | "bootWarmDrawSubmit";
type Span = { label: string; startMs: number; durationMs: number };
interface ProfilerEnvironment {
  now: () => number;
  hidden: () => boolean;
  heapBytes: () => number | null;
}

const browserEnvironment: ProfilerEnvironment = {
  now: () => performance.now(),
  hidden: () => document.hidden,
  heapBytes: () => {
    const perf = performance as Performance & { memory?: { usedJSHeapSize?: number } };
    return perf.memory?.usedJSHeapSize ?? null;
  },
};

export class CityPerformance {
  private readonly since: number;
  private windowStart: number;
  private frame = new Recent<number>(FRAME_LIMIT);
  private simulation = new Recent<number>(FRAME_LIMIT);
  private traffic = new Recent<number>(FRAME_LIMIT);
  private submission = new Recent<number>(FRAME_LIMIT);
  private gpu = new Recent<number>(FRAME_LIMIT);
  private frameCounts = new Recent<RendererCounters>(FRAME_LIMIT);
  private hydrationWait = new Recent<number>(MAX_EVENTS);
  private hydrationWork = new Recent<number>(MAX_EVENTS);
  private hydrationCompleted = 0;
  private hydrationFailed = 0;
  private hydrationAborted = 0;
  private tasks = new Recent<Span>(MAX_EVENTS);
  private stages = new Recent<Span>(MAX_EVENTS);
  private runMarks = new Recent<{ label: string; elapsedMs: number }>(MAX_EVENTS);
  private events: Record<SaigonPerfWork,Recent<number>> = {
    textureUploadSubmit: new Recent(MAX_EVENTS), geometryUploadSubmit: new Recent(MAX_EVENTS),
    shaderCompileSubmit: new Recent(MAX_EVENTS), cityAmbientUpdate: new Recent(MAX_EVENTS), bootWarmDrawSubmit: new Recent(MAX_EVENTS),
  };
  private renderer: RendererCounters | null = null;
  private gpuTimer?: ReturnType<typeof createNonBlockingGpuTimer>;
  private attribution?: CityRenderAttribution;
  private observer?: PerformanceObserver;
  private lastFrame: number | undefined;
  private docHidden = false;
  private visitedRenderers = new Set<object>();
  private engineUploads: QueueValue = null;
  private loaderQueue = { downloads: null as QueueValue, decodes: null as QueueValue, uploads: null as QueueValue, chunkHydrations: null as QueueValue };
  private readonly visibilityChanged = () => { this.lastFrame = undefined; this.docHidden = this.env.hidden(); };

  readonly renderAttributionEnabled: boolean;
  private readonly env: ProfilerEnvironment;
  private readonly traceStage?: (stage: Span) => void;
  constructor(env: ProfilerEnvironment = browserEnvironment, observe = typeof document !== "undefined",
    privateStageTrace?: (stage: Span) => void, renderAttributionEnabled = false) {
    this.renderAttributionEnabled = renderAttributionEnabled;
    this.env = env;
    this.traceStage = privateStageTrace;
    this.since = this.windowStart = env.now();
    if (observe) {
      this.visibilityChanged();
      document.addEventListener("visibilitychange",this.visibilityChanged);
      if (typeof PerformanceObserver !== "undefined" && PerformanceObserver.supportedEntryTypes?.includes("longtask")) {
        const observer = new PerformanceObserver(list => {
          for (const task of list.getEntries()) this.recordLongTask(task.startTime,task.duration,task.name);
        });
        try { observer.observe({ type:"longtask", buffered:true }); this.observer = observer; }
        catch { observer.disconnect(); }
      }
    }
  }

  now() { return this.env.now(); }
  frameStart() {
    const now = this.now();
    if (this.docHidden) return undefined;
    if (this.lastFrame !== undefined && now > this.lastFrame) this.frame.push(now-this.lastFrame);
    this.lastFrame = now;
    return now;
  }
  noteSimulation(start: number | undefined) { if (start !== undefined) this.simulation.push(this.now()-start); }
  noteTraffic(start: number | undefined) { if (start !== undefined) this.traffic.push(this.now()-start); }
  renderStart() { this.gpuTimer?.begin(); return this.now(); }
  renderEnd(start: number, counts: RendererCounters) {
    this.gpuTimer?.end();
    this.submission.push(this.now()-start);
    this.renderer = counts;
    this.frameCounts.push(counts);
  }
  rendererAttached(renderer: object, context: GpuContext) {
    if (this.visitedRenderers.has(renderer)) return;
    this.visitedRenderers.add(renderer);
    if (!this.gpuTimer) this.gpuTimer = createNonBlockingGpuTimer(context, ms => this.gpu.push(ms));
  }
  attachRenderAttribution(...args: ConstructorParameters<typeof CityRenderAttribution>) {
    if (!this.renderAttributionEnabled) return;
    this.attribution?.dispose();
    this.attribution = new CityRenderAttribution(...args);
    return this.attribution;
  }
  startRenderAttribution(...args: Parameters<CityRenderAttribution["start"]>) {
    if (!this.docHidden) return this.attribution?.start(...args);
    return undefined;
  }
  rendererDetached(renderer: object) {
    this.visitedRenderers.delete(renderer);
    if (this.visitedRenderers.size === 0) {
      this.gpuTimer?.dispose(); this.gpuTimer = undefined;
      this.attribution?.dispose(); this.attribution = undefined;
    }
  }
  recordHydration(queuedAt: number, startedAt: number, finishedAt: number, result: "ok" | "failed" | "aborted") {
    if (startedAt < this.windowStart) return; // No mixed sample across benchmark windows.
    this.hydrationWait.push(Math.max(0,startedAt-queuedAt));
    this.hydrationWork.push(Math.max(0,finishedAt-startedAt));
    if (result === "ok") this.hydrationCompleted++;
    else if (result === "failed") this.hydrationFailed++;
    else this.hydrationAborted++;
  }
  setEngineUploads(pending: number) { this.engineUploads = pending; }
  setQueues(update: Partial<typeof this.loaderQueue>) { Object.assign(this.loaderQueue,update); }
  recordWork(channel: SaigonPerfWork, start: number) { this.events[channel].push(this.now()-start); }
  recordStage(label: string, start: number) {
    const span = { label,startMs:start-this.since,durationMs:this.now()-start };
    this.stages.push(span); this.traceStage?.(span);
  }
  recordLongTask(start: number,duration: number,label: string) {
    // Ignore buffered work unrelated to the capture and any old completed sample window.
    if (start >= this.windowStart && duration >= 50) this.tasks.push({label,startMs:start-this.since,durationMs:duration});
  }
  mark(label: string) { this.runMarks.push({label,elapsedMs:this.now()-this.since}); }
  resetWindow(retainedFrames = FRAME_LIMIT) {
    // A benchmark may explicitly request a longer dev-only window (e.g. 60 s at 120 Hz).
    // The original 4096 limit remains the default for the HUD and historical benchmark.
    const capacity = Number.isSafeInteger(retainedFrames)
      ? Math.max(FRAME_LIMIT, Math.min(MAX_BENCHMARK_FRAME_LIMIT, retainedFrames)) : FRAME_LIMIT;
    this.lastFrame = undefined;
    this.windowStart = this.now();
    this.frame.clear(capacity); this.simulation.clear(capacity); this.traffic.clear(capacity);
    this.submission.clear(capacity); this.gpu.clear(capacity); this.frameCounts.clear(capacity);
    this.tasks.clear(); this.runMarks.clear(); this.hydrationWait.clear(); this.hydrationWork.clear();
    this.hydrationCompleted = this.hydrationFailed = this.hydrationAborted = 0;
    Object.values(this.events).forEach(series => series.clear());
    this.gpuTimer?.reset();
    this.attribution?.reset();
  }
  report(includeAttribution = true) {
    const frames = this.frame.list();
    const frameTime = summarizeTimings(frames);
    const renderFrames = this.frameCounts.list();
    return {
      schemaVersion: 2,
      elapsedMs: this.now()-this.since,
      sampleWindowMs: this.now()-this.windowStart,
      fps: frameTime && frameTime.meanMs > 0 ? 1000/frameTime.meanMs : null,
      onePercentLowFps: slowestOnePercentFps(frames),
      frameTime, framesEvicted: this.frame.dropped,
      cpu: {
        updateBeforeMainRender: summarizeTimings(this.simulation.list()),
        traffic: summarizeTimings(this.traffic.list()),
        mainRenderSubmit: summarizeTimings(this.submission.list()),
        work: Object.fromEntries(Object.entries(this.events).map(([key,series]) => [key,summarizeTimings(series.list())])),
      },
      gpu: { timerQuerySupported: Boolean(this.gpuTimer), mainRender: summarizeTimings(this.gpu.list()) },
      renderAttribution: includeAttribution ? this.attribution?.report() ?? null : null,
      heapBytes: this.env.heapBytes(),
      renderer: this.renderer && {...this.renderer},
      rendererWindow: renderFrames.length ? Object.fromEntries((["calls","triangles","geometries","textures"] as const).map(metric => {
        const values = renderFrames.map(counts => counts[metric]);
        return [metric,{ mean:values.reduce((a,b)=>a+b,0)/values.length, peak:Math.max(...values) }];
      })) : null,
      hydrationLatency: { completed:this.hydrationCompleted, failed:this.hydrationFailed, aborted:this.hydrationAborted,
        queuedToStart:summarizeTimings(this.hydrationWait.list()), startToFinish:summarizeTimings(this.hydrationWork.list()),
        samplesEvicted:this.hydrationWait.dropped },
      activeInstrumentedRenderers: this.visitedRenderers.size,
      queues: {...this.loaderQueue, engineTextureUploads:this.engineUploads},
      longTasks: { supported: Boolean(this.observer), count:this.tasks.list().length + this.tasks.dropped, entries:this.tasks.list(), entriesEvicted:this.tasks.dropped },
      startupStages: this.stages.list(),
      marks: this.runMarks.list(),
    };
  }
  dispose() {
    this.observer?.disconnect(); this.gpuTimer?.dispose(); this.gpuTimer = undefined;
    this.visitedRenderers.clear();
    this.attribution?.dispose(); this.attribution = undefined;
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange",this.visibilityChanged);
  }
}

export type CityPerfReport = ReturnType<CityPerformance["report"]>;
