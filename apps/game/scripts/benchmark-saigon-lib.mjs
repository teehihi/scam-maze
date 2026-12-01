export const SCENARIOS = ["cold","warm","walk","drive","fast","residence","vinfast","dense","rotate","day","night","rain","reentry"];
const automated = SCENARIOS.filter(s => s !== "drive");
const usage = "benchmark-saigon.mjs [--base=http://localhost:5174] [--repeats=3] [--headed] [--require-hardware] [--scenarios=cold,warm,...]";

export function parseOptions(argv) {
  const values = new Map();
  for (const value of argv) {
    const m = /^--([a-z-]+)(?:=(.*))?$/.exec(value);
    if (!m) throw new Error(usage);
    values.set(m[1],m[2] ?? "true");
  }
  for (const name of values.keys()) {
    if (!["base","repeats","headed","require-hardware","scenarios","software","out","revision","channel","timeout-ms","capture-ms",
      "width","height","settle-ms","drive-ms","help","single-process"].includes(name)) throw Error(`Unknown flag --${name}`);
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
  const scenarios = [...new Set((values.get("scenarios") ?? automated.join(",")).split(","))];
  if (scenarios.some(s=>!SCENARIOS.includes(s))) throw new Error(`Unknown scenario; choose from ${SCENARIOS.join(",")}`);
  if (scenarios.includes("drive") && !headed) throw Error("drive requires --headed for human-operated Bus 06");
  return { base:base.href, repeats:int("repeats",3,1,12), headed, requireHardware, software, scenarios,
    singleProcess:values.has("single-process"), channel:values.get("channel"), help: values.has("help"), usage,
    output:values.get("out") ?? "artifacts/saigon-benchmark.json", revision:values.get("revision") ?? null,
    captureMs:int("capture-ms",14000,2000,180000), settleMs:int("settle-ms",1500,0,30000),
    driveMs:int("drive-ms",35000,2000,180000), timeout:int("timeout-ms",120000,4000,3600000),
    width:int("width",1280,320,3840), height:int("height",720,240,2160) };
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

function spread(values) {
  const xs=values.filter(Number.isFinite).sort((a,b)=>a-b);
  if (!xs.length) return null;
  const middle = xs.length >>> 1;
  return {count:xs.length, min:xs[0], max:xs.at(-1),
    median:xs.length%2 ? xs[middle] : (xs[middle-1]+xs[middle])/2 };
}

export function summarizeRuns(runs) {
  const result = {};
  for (const scenario of new Set(runs.map(r=>r.scenario))) {
    const selected=runs.filter(r=>r.scenario===scenario);
    const byRenderer={};
    for(const renderer of ["hardware-indicated","software","unverified"]) {
      const valid=selected.filter(r=>r.status==="ok"&&r.rendererKind===renderer);
      if(!valid.length) continue;
      byRenderer[renderer] = {
        runs:valid.length, readyMs:spread(valid.map(r=>r.readyMs)),
        fps:spread(valid.map(r=>r.performance?.fps)),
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
      };
    }
    result[scenario]={attempts:selected.length, errors:selected.filter(r=>r.status==="error").length,
      skipped:selected.filter(r=>r.status==="skipped").length, byRenderer};
  }
  return result;
}
