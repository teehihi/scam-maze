export const SCENARIOS = ["cold","warm","walk","drive","fast","residence","vinfast","dense","rotate","day","night","rain","reentry"];
const automated = SCENARIOS.filter(s => s !== "drive");
export const PHASE_SCENARIOS = {
  loading: ["startup-cold","startup-warm"],
  streaming: ["stream-residential","stream-residence","stream-commercial","stream-rotate","stream-interior","stream-fast","stream-drive"],
  steady: ["steady-day","steady-night","steady-residential","steady-residence","steady-walk","steady-rotate","steady-drive"],
};
const suites = { legacy: automated, ...PHASE_SCENARIOS };
const playableBus = new Set(["drive","stream-drive","steady-drive"]);
export const scenarioPhase = scenario => Object.entries(PHASE_SCENARIOS).find(([,names])=>names.includes(scenario))?.[0] ?? "legacy";
const allScenarios = [...SCENARIOS,...Object.values(PHASE_SCENARIOS).flat()];
const usage = "benchmark-saigon.mjs [--base=http://localhost:5174] [--repeats=3] [--quality=auto|low|medium|high] [--headed] [--require-hardware] [--suite=legacy|loading|streaming|steady | --scenarios=cold,warm,...]";

export function parseOptions(argv) {
  const values = new Map();
  for (const value of argv) {
    const m = /^--([a-z-]+)(?:=(.*))?$/.exec(value);
    if (!m) throw new Error(usage);
    values.set(m[1],m[2] ?? "true");
  }
  for (const name of values.keys()) {
    if (!["base","repeats","headed","require-hardware","scenarios","software","out","revision","channel","timeout-ms","capture-ms",
      "width","height","settle-ms","drive-ms","help","single-process","suite","quiet-ms","quiet-timeout-ms",
      "steady-stationary-ms","steady-walk-ms","quality","render-attribution"].includes(name)) throw Error(`Unknown flag --${name}`);
  }
  function int(key, fallback, lo, hi) {
    const n = Number(values.get(key) ?? fallback);
    if (!Number.isInteger(n) || n < lo || n > hi) throw new Error(`--${key} must be an integer from ${lo} through ${hi}`);
    return n;
  }
  const base = new URL(values.get("base") ?? "http://127.0.0.1:5174");
  if (!["https:","http:"].includes(base.protocol)) throw new Error("Expected an HTTP development server");
  const software=values.has("software"), requireHardware=values.has("require-hardware"), headed=values.has("headed");
  if (software && requireHardware) throw new Error("--software and --require-hardware are mutually exclusive");
  const quality=values.get("quality")??"auto";
  if(!["auto","low","medium","high"].includes(quality))throw Error("Expected --quality=auto|low|medium|high");
  const suite = values.get("suite");
  if (suite && !Object.hasOwn(suites,suite)) throw Error(`Unknown suite; choose from ${Object.keys(suites).join(",")}`);
  if (suite && values.has("scenarios")) throw Error("--suite and --scenarios are mutually exclusive");
  const scenarios = [...new Set(values.has("scenarios") ? values.get("scenarios").split(",") : suites[suite ?? "legacy"])];
  if (scenarios.some(s=>!allScenarios.includes(s))) throw new Error(`Unknown scenario; choose from ${allScenarios.join(",")}`);
  if (!headed && !values.has("help") && scenarios.some(s=>playableBus.has(s))) throw Error("drive requires --headed for human-operated Bus 06");
  const opts={ base:base.href, repeats:int("repeats",3,1,12), headed, requireHardware, software, scenarios, ...(values.has("quality")?{quality}:{}),
    singleProcess:values.has("single-process"), channel:values.get("channel"), help: values.has("help"), usage,
    output:values.get("out") ?? "artifacts/saigon-benchmark.json", revision:values.get("revision") ?? null,
    captureMs:int("capture-ms",14000,2000,180000), settleMs:int("settle-ms",1500,0,30000),
    driveMs:int("drive-ms",35000,2000,180000), timeout:int("timeout-ms",120000,4000,3600000),
    width:int("width",1280,320,3840), height:int("height",720,240,2160) };
  if (scenarios.some(s=>scenarioPhase(s)!=="legacy") || values.has("render-attribution")) {
    Object.assign(opts,{ suite:suite ?? null, renderAttribution:values.has("render-attribution"),
      quietMs:int("quiet-ms",2000,250,30000),quietTimeoutMs:int("quiet-timeout-ms",45000,1000,180000),
      steadyStationaryMs:int("steady-stationary-ms",30000,2000,180000),
      steadyWalkMs:int("steady-walk-ms",60000,2000,180000) });
    if (opts.quietTimeoutMs<=opts.quietMs) throw Error("--quiet-timeout-ms must exceed --quiet-ms");
  }
  return opts;
}

export function rendererKind(raw, requestedSoftware=false) {
  if (requestedSoftware || /swiftshader|llvmpipe|software|softpipe|mesa offscreen|basic render driver/i.test(raw ?? "")) return "software";
  if (raw && /apple|intel|metal|radeon|amd|nvidia|geforce|qualcomm|adreno|mali|powervr/i.test(raw)) return "hardware-indicated";
  return "unverified";
}

export function resourceGrowth(samples) {
  const out = {};
  for (const key of ["textures","geometries","heapBytes","activeRenderers","canvasCount"]) {
    const measured=samples.map(s=>s[key]).filter(Number.isFinite);
    const first=measured[0],last=measured.at(-1);
    out[key]=measured.length > 1 ? { count:measured.length,first,last,delta:last-first,peak:Math.max(...measured) } : null;
  }
  return out;
}

/** Optional counters stay null; an unobserved queue must never be treated as zero. */
export function streamingSnapshot(perf, network, residence) {
  const numeric=v=>Number.isFinite(v) ? v : null;
  const hydrate=perf?.streaming?.hydration,gpu=perf?.streaming?.gpu;
  const sum=(a,b)=>Number.isFinite(a)&&Number.isFinite(b) ? a+b : null;
  return {
    downloads:numeric(perf?.queues?.downloads),decodes:numeric(perf?.queues?.decodes),
    hydrationPending:numeric(perf?.queues?.chunkHydrations ?? sum(hydrate?.queued,hydrate?.inFlight)),
    gpuPending:numeric(gpu?.pending ?? perf?.queues?.uploads),
    gpuCompiling:typeof gpu?.compiling==="boolean" ? gpu.compiling : null,
    engineUploads:numeric(perf?.queues?.engineTextureUploads), networkOutstanding:numeric(network?.outstanding),
    networkStarted:numeric(network?.started), networkCompleted:numeric(network?.completed),networkFailed:numeric(network?.failed),
    textures:numeric(perf?.renderer?.textures), geometries:numeric(perf?.renderer?.geometries),
    frameCount:Number.isFinite(perf?.frameTime?.count) ? perf.frameTime.count+(numeric(perf.framesEvicted)??0) : null,
    frameClockMs:numeric(perf?.sampleWindowMs),
    stagedTextureMs:numeric(gpu?.textureMs), stagedGeometryMs:numeric(gpu?.geometryMs),
    stagedProgramSubmitMs:numeric(gpu?.programSubmitMs),
    residenceBuilt:typeof residence?.built==="boolean" ? residence.built : null,
    residenceDetailed:typeof residence?.detailed==="boolean" ? residence.detailed : null,
    residencePending:typeof residence?.pending==="boolean" ? residence.pending : null,
    residenceMaxBuildSliceMs:numeric(residence?.maxBuildSliceMs),
  };
}

/** Do not call it steady if essential queues are absent or important counts are still changing. */
export function quietState(s) {
  const required=["hydrationPending","gpuPending","engineUploads","networkOutstanding","textures","geometries","frameCount","frameClockMs",
    "networkStarted","networkCompleted","networkFailed","stagedTextureMs","stagedGeometryMs","stagedProgramSubmitMs"];
  const missing=required.filter(key=>!Number.isFinite(s[key]));
  if(typeof s.gpuCompiling!=="boolean")missing.push("gpuCompiling");
  const busy=["downloads","decodes","hydrationPending","gpuPending","engineUploads","networkOutstanding"].filter(key=>s[key]>0);
  if(s.gpuCompiling)busy.push("gpuCompiling");
  if(s.residencePending)busy.push("residencePending");
  const signature=JSON.stringify([
    s.networkStarted,s.networkCompleted,s.networkFailed,s.textures,s.geometries,
    s.stagedTextureMs,s.stagedGeometryMs,s.stagedProgramSubmitMs,s.residenceBuilt,s.residenceDetailed,s.residencePending,
    s.residenceMaxBuildSliceMs,
  ]);
  return {quiet:!missing.length&&!busy.length,missing,busy,signature};
}

/** Pure gate for tests/replay. Require actual measured frames, not only a running wall clock. */
export function observeQuiet(previous, sample, now, quietMs) {
  const state=quietState(sample);
  const streak=state.quiet && previous?.signature===state.signature ? previous : null;
  const next=state.quiet ? streak ?? {signature:state.signature,sinceMs:now,frameCount:sample.frameCount} : null;
  const settled=!!streak && now-streak.sinceMs>=quietMs && sample.frameCount-streak.frameCount>=2;
  return {next,settled,state};
}

export function assessPhase(phase, start, end, performance) {
  const delta=(k)=>start[k]!==null&&end[k]!==null ? end[k]-start[k] : null;
  const streamed=[];
  if(delta("networkStarted")>0 || delta("networkCompleted")>0) streamed.push("asset requests");
  if(["stagedTextureMs","stagedGeometryMs","stagedProgramSubmitMs"].some(key=>delta(key)>0)) streamed.push("staged GPU work");
  if((performance?.hydrationLatency?.completed??0)>0 || end.hydrationPending>0) streamed.push("chunk hydration");
  if(["textureUploadSubmit","geometryUploadSubmit","shaderCompileSubmit","bootWarmDrawSubmit"].some(key=>
    (performance?.cpu?.work?.[key]?.count??0)>0)) streamed.push("engine preparation");
  if(start.residenceBuilt===false&&end.residenceBuilt===true ||
    start.residenceDetailed===false&&end.residenceDetailed===true) streamed.push("residence activation");
  if(["textures","geometries"].some(key=>Math.abs(delta(key)??0)>0)) streamed.push("renderer resource churn");
  const hydration=performance?.hydrationLatency;
  const issues=[];
  const interruptions=[];
  if((hydrateCount(hydration,"failed") + hydrateCount(hydration,"aborted"))>0) interruptions.push("hydration failed or cancelled");
  if(delta("networkFailed")>0) interruptions.push("asset request failed or cancelled");
  const quiet=quietState(end);
  if(phase==="steady") {
    if(!quiet.quiet) issues.push(`resources not quiet at capture end: ${[...quiet.busy,...quiet.missing].join(", ")}`);
    if(streamed.length) issues.push(`new streaming or resource preparation: ${streamed.join(", ")}`);
    issues.push(...interruptions);
  }
  if(phase==="streaming" && !streamed.length) issues.push("no observable streaming; not an active streaming result");
  if((performance?.framesEvicted??0)>0) issues.push("frame samples were evicted; no full-window percentiles");
  return {valid:issues.length===0,evidence:streamed,issues,interruptions,rendererResourceDelta:{textures:delta("textures"),geometries:delta("geometries")}};
}
const hydrateCount=(h,key)=>Number.isFinite(h?.[key])?h[key]:0;

function spread(values) {
  const xs=values.filter(Number.isFinite).sort((a,b)=>a-b);
  if (!xs.length) return null;
  const middle = xs.length >>> 1;
  return {count:xs.length, min:xs[0], max:xs.at(-1),
    median:xs.length%2 ? xs[middle] : (xs[middle-1]+xs[middle])/2 };
}

function summarizeAttributedPasses(runs) {
  if(!runs.some(run=>run.performance?.renderAttribution))return {};
  const renderPasses={};
  for(const group of ["startup","runtime","background"]) {
    const byPass=new Map();
    for(const r of runs) for(const pass of r.performance?.renderAttribution?.[group]?.passes ?? []) {
      const rows=byPass.get(pass.pass)??[];
      rows.push(pass);
      byPass.set(pass.pass,rows);
    }
    renderPasses[group]=[...byPass.entries()].map(([pass,rows])=>({
      pass,runsWithSamples:rows.length,callsPerSample:spread(rows.map(r=>r.callsPerSample)),
      trianglesPerSample:spread(rows.map(r=>r.trianglesPerSample)),
      cpuExclusiveP95Ms:spread(rows.map(r=>r.cpuExclusiveMs?.p95Ms)),
    })).sort((a,b)=>(b.trianglesPerSample?.median??0)-(a.trianglesPerSample?.median??0) ||
      (b.callsPerSample?.median??0)-(a.callsPerSample?.median??0));
  }
  return {renderPasses};
}

export function summarizeRuns(runs) {
  const result = {};
  for (const scenario of new Set(runs.map(r=>r.scenario))) {
    const selected=runs.filter(r=>r.scenario===scenario);
    const byRenderer={};
    for(const renderer of ["hardware-indicated","software","unverified"]) {
      const valid=selected.filter(r=>r.status==="ok"&&r.rendererKind===renderer);
      if(!valid.length) continue;
      const phase=scenarioPhase(scenario);
      byRenderer[renderer] = {
        runs:valid.length, readyMs:spread(valid.map(r=>r.readyMs)),
        fps:phase==="loading" ? null : spread(valid.map(r=>r.performance?.fps)),
        onePercentLowFps:spread(valid.map(r=>r.performance?.onePercentLowFps)),
        frameMedianMs:spread(valid.map(r=>r.performance?.frameTime?.medianMs)),
        frameP95Ms:spread(valid.map(r=>r.performance?.frameTime?.p95Ms)),
        frameP99Ms:spread(valid.map(r=>r.performance?.frameTime?.p99Ms)),
        frameMaxMs:spread(valid.map(r=>r.performance?.frameTime?.maxMs)),
        drawCallsMean:spread(valid.map(r=>r.performance?.rendererWindow?.calls?.mean)),
        trianglesMean:spread(valid.map(r=>r.performance?.rendererWindow?.triangles?.mean)),
        longTasks:spread(valid.map(r=>r.performance?.longTasks?.supported ? r.performance.longTasks.count : null)),
        hydrationQueueP95Ms:spread(valid.map(r=>r.performance?.hydrationLatency?.queuedToStart?.p95Ms)),
        gpuMedianMs:spread(valid.map(r=>r.performance?.gpu?.mainRender?.medianMs)),
        cpuSimulationMedianMs:spread(valid.map(r=>r.performance?.cpu?.updateBeforeMainRender?.medianMs)),
        ...summarizeAttributedPasses(valid),
        ...(phase==="legacy" ? {} : {
          windowMs:spread(valid.map(r=>r.performance?.sampleWindowMs)),
          textureCount:spread(valid.map(r=>r.performance?.renderer?.textures)),
          geometryCount:spread(valid.map(r=>r.performance?.renderer?.geometries)),
          drawCallsPeak:spread(valid.map(r=>r.performance?.rendererWindow?.calls?.peak)),
          trianglesPeak:spread(valid.map(r=>r.performance?.rendererWindow?.triangles?.peak)),
          gpuP95Ms:spread(valid.map(r=>r.performance?.gpu?.mainRender?.p95Ms)),
          cpuSubmitP95Ms:spread(valid.map(r=>r.performance?.cpu?.mainRenderSubmit?.p95Ms)),
          trafficCpuP95Ms:spread(valid.map(r=>r.performance?.cpu?.traffic?.p95Ms)),
        }),
      };
      if(phase==="loading") for(const key of ["onePercentLowFps","frameMedianMs","frameP95Ms","frameP99Ms","frameMaxMs"]) byRenderer[renderer][key]=null;
    }
    result[scenario]={attempts:selected.length, errors:selected.filter(r=>r.status==="error").length,
      skipped:selected.filter(r=>r.status==="skipped").length, byRenderer,
      ...(scenarioPhase(scenario)==="legacy"?{}:{phase:scenarioPhase(scenario),invalid:selected.filter(r=>r.status==="invalid").length})};
  }
  return result;
}
