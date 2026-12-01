import { describe, expect, it, vi } from "vitest";
import { CityPerformance, createNonBlockingGpuTimer, slowestOnePercentFps, summarizeTimings } from "./cityPerformance";

describe("Saigon development profiler", () => {
  it("reports actual cadence and observed tail spikes, separate from CPU submission", () => {
    let now = 0;
    const perf = new CityPerformance({ now:()=>now, hidden:()=>false, heapBytes:()=>123 },false);
    expect(perf.report().frameTime).toBeNull();
    const capture = (at: number, submitMs: number) => {
      now = at;
      const update = perf.frameStart();
      now += 2; perf.noteSimulation(update);
      const submit = perf.renderStart();
      now += submitMs; perf.renderEnd(submit,{ calls:8,triangles:92,geometries:7,textures:6 });
    };
    capture(0,3); capture(16,1); capture(33,3); capture(230,1);
    const report = perf.report();
    expect(report.frameTime).toEqual({ count:3,meanMs:230/3,medianMs:17,p95Ms:197,p99Ms:197,maxMs:197 });
    expect(report.fps).toBeCloseTo(3000/230);
    expect(report.cpu.updateBeforeMainRender?.meanMs).toBe(2);
    expect(report.cpu.mainRenderSubmit?.meanMs).toBe(2);
    expect(report.gpu.mainRender).toBeNull();
    expect(report.queues.downloads).toBeNull();
    expect(report.heapBytes).toBe(123);
    expect(report.renderer).toEqual({ calls:8,triangles:92,geometries:7,textures:6 });
  });

  it("bounds the capture, preserves stages and rejects already buffered old tasks", () => {
    let now = 1;
    const perf = new CityPerformance({ now:()=>now, hidden:()=>false, heapBytes:()=>null },false);
    now = 61;
    perf.recordStage("constructor",1);
    perf.recordLongTask(0,85,"not in session");
    perf.recordLongTask(1,49,"short task");
    perf.recordLongTask(7,50,"main thread");
    for (let i=0;i<5000;i++) { now += 16; perf.frameStart(); }
    expect(perf.report().framesEvicted).toBe(903);
    expect(perf.report().longTasks.entries).toHaveLength(1);
    perf.resetWindow();
    expect(perf.report().frameTime).toBeNull();
    perf.recordLongTask(230,280,"stale entry");
    expect(perf.report().longTasks.entries).toHaveLength(0);
    expect(perf.report().startupStages[0]).toEqual({ label:"constructor",startMs:0,durationMs:60 });
  });

  it("defines 1% low from the actual slowest frames rather than inverse P99", () => {
    expect(slowestOnePercentFps(Array(99).fill(16))).toBeNull();
    expect(slowestOnePercentFps([...Array(198).fill(16),25,75])).toBe(20);
  });

  it("retains a full opt-in 60 s window at 120 Hz, then restores the original cap", () => {
    let now = 0;
    const perf = new CityPerformance({ now:()=>now,hidden:()=>false,heapBytes:()=>null },false);
    perf.resetWindow(9000);
    for (let i=0;i<=7200;i++) { now=i*1000/120; perf.frameStart(); }
    expect(perf.report().frameTime?.count).toBe(7200);
    expect(perf.report().framesEvicted).toBe(0);
    expect(perf.report().fps).toBeCloseTo(120);
    perf.resetWindow();
    for (let i=1;i<=5000;i++) { now+=16; perf.frameStart(); }
    expect(perf.report().frameTime?.count).toBe(4096);
    expect(perf.report().framesEvicted).toBe(903);
  });

  it("reports observed hydration latency, work outcomes, and window-local counters", () => {
    let now=1;
    const perf = new CityPerformance({ now:()=>now,hidden:()=>false,heapBytes:()=>null },false);
    perf.recordHydration(2,9,24,"ok");
    perf.recordHydration(10,15,20,"aborted");
    expect(perf.report().hydrationLatency).toMatchObject({completed:1,aborted:1,failed:0,
      queuedToStart:{medianMs:6},startToFinish:{maxMs:15}});
    now=55; perf.resetWindow(); perf.recordHydration(15,20,65,"ok");
    expect(perf.report().hydrationLatency).toMatchObject({completed:0,queuedToStart:null,startToFinish:null});
  });

  it("does not represent missing samples as zero and interpolates even medians", () => {
    expect(summarizeTimings([])).toBeNull();
    expect(summarizeTimings([4,2])?.medianMs).toBe(3);
  });

  it("never reads an unavailable GPU result, rejects disjoint samples, and releases queries", () => {
    let valid = false, disjoint = false;
    const result = vi.fn();
    const context = {
      getExtension: () => ({ TIME_ELAPSED_EXT:1, GPU_DISJOINT_EXT:2 }),
      createQuery: vi.fn(() => ({} as WebGLQuery)), deleteQuery: vi.fn(),
      beginQuery: vi.fn(), endQuery: vi.fn(), isContextLost: () => false,
      getParameter: () => disjoint, QUERY_RESULT_AVAILABLE:3, QUERY_RESULT:4,
      getQueryParameter: vi.fn((_q: WebGLQuery, id: number) => id === 3 ? valid : 1500000),
    };
    const timer = createNonBlockingGpuTimer(context,result)!;
    const frame = () => { timer.begin(); timer.end(); };
    for (let i=0;i<11;i++) frame();
    expect(context.beginQuery).toHaveBeenCalledTimes(1);
    expect(context.getQueryParameter.mock.calls.every(([_query,id])=>id === 3)).toBe(true);
    expect(result).not.toHaveBeenCalled();
    valid = true; frame();
    expect(result).toHaveBeenCalledWith(1.5);
    valid = false;
    for (let i=12;i<20;i++) frame();
    disjoint = true; valid = true; frame();
    expect(result).toHaveBeenCalledTimes(1);
    expect(context.deleteQuery).toHaveBeenCalledTimes(2);
    for (let i=21;i<30;i++) frame();
    timer.dispose();
    expect(context.deleteQuery).toHaveBeenCalledTimes(3);
  });
});
