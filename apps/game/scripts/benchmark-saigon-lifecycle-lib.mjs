const usage="benchmark-saigon-lifecycle.mjs [--workload=reentry|districts] [--cycles=8] [--quality=default|high] [--headed --require-hardware] [--gc]";

export function parseLifecycleOptions(argv) {
  const opts=new Map(), flags=new Set(["headed","require-hardware","software","single-process","gc","help"]);
  const values=new Set(["base","cycles","quality","workload","revision","out","width","height","timeout-ms","quiet-ms","hold-ms","sample-ms","channel","warmup-cycles"]);
  for(const arg of argv) {
    const match=/^--([a-z]+(?:-[a-z]+)*)(?:=(.+))?$/.exec(arg);
    if(!match||!(flags.has(match[1])&&!match[2]||values.has(match[1])&&match[2]))throw Error(`Invalid argument ${arg}; ${usage}`);
    if(opts.has(match[1]))throw Error(`Duplicate argument ${arg}`);
    opts.set(match[1],match[2]??true);
  }
  const int=(key,def,min,max)=>{
    const n=Number(opts.get(key)??def);
    if(!Number.isInteger(n)||n<min||n>max)throw Error(`--${key} must be an integer ${min}–${max}`);
    return n;
  };
  const base=new URL(opts.get("base")??"http://127.0.0.1:5174");
  if(!["http:","https:"].includes(base.protocol))throw Error("Expected an HTTP development server");
  const workload=opts.get("workload")??"reentry", quality=opts.get("quality")??"default";
  if(!["reentry","districts"].includes(workload))throw Error("Expected --workload=reentry|districts");
  if(!["default","high"].includes(quality))throw Error("Expected --quality=default|high");
  if(opts.has("software")&&opts.has("require-hardware"))throw Error("Software mode cannot require hardware");
  const cycles=int("cycles",8,1,100),warmupCycles=int("warmup-cycles",Math.min(1,cycles-1),0,cycles-1);
  return {help:opts.has("help"),usage,base:base.href,workload,quality,cycles,warmupCycles,
    headed:opts.has("headed"),requireHardware:opts.has("require-hardware"),software:opts.has("software"),
    gc:opts.has("gc"),singleProcess:opts.has("single-process"),channel:opts.get("channel"),
    out:opts.get("out")??`artifacts/saigon-lifecycle-${workload}.json`,revision:opts.get("revision")??null,
    width:int("width",1280,320,3840),height:int("height",720,240,2160),dpr:1,timeoutMs:int("timeout-ms",90000,1500,600000),
    quietMs:int("quiet-ms",2000,100,10000),holdMs:int("hold-ms",6000,500,60000),
    sampleMs:int("sample-ms",5000,250,60000)};
}

export function createAssetCounters(isAsset) {
  const ongoing=new Map();
  const totals={started:0,completed:0,failed:0,cancelled:0,cacheHits:0,encodedBytes:0,peakInFlight:0};
  return {
    requested({requestId,request:{url}}) {
      if(!isAsset(url)||ongoing.has(requestId))return;
      ongoing.set(requestId,false);totals.started++;
      totals.peakInFlight=Math.max(totals.peakInFlight,ongoing.size);
    },
    servedFromCache({requestId}) { if(ongoing.has(requestId))ongoing.set(requestId,true); },
    response({requestId,response}) {
      if(response.fromDiskCache||response.fromServiceWorker||response.fromPrefetchCache)
        this.servedFromCache({requestId});
    },
    finished({requestId,encodedDataLength}) {
      if(!ongoing.has(requestId))return;
      totals.cacheHits+=Number(ongoing.get(requestId));
      totals.completed++;
      if(Number.isFinite(encodedDataLength))totals.encodedBytes+=encodedDataLength;
      ongoing.delete(requestId);
    },
    failed({requestId,canceled}) {
      if(!ongoing.delete(requestId))return;
      totals[canceled?"cancelled":"failed"]++;
    },
    snapshot() {return {...totals,inFlight:ongoing.size};},
  };
}

const metrics={
  heapUsedBytes:s=>s.heap?.usedSize,
  backingStorageBytes:s=>s.heap?.backingStorageSize,
  domDocuments:s=>s.dom?.documents,
  domNodes:s=>s.dom?.nodes,
  domListeners:s=>s.dom?.jsEventListeners,
  canvases:s=>s.browser?.canvasCount,
  attachedLiveWebGL:s=>s.browser?.contexts?.attachedLive,
  detachedLiveWebGL:s=>s.browser?.contexts?.detachedLive,
  workerLive:s=>s.workers?.live,
  layoutWorkerLive:s=>s.workers?.layoutLive,
  assetInFlight:s=>s.assets?.inFlight,
  textureCount:s=>s.browser?.renderer?.textures,
  geometryCount:s=>s.browser?.renderer?.geometries,
  shaderPrograms:s=>s.browser?.renderer?.programs,
  browserCacheEntries:s=>s.browser?.cache?.assetEntryCount,
  frameP95Ms:s=>s.performance?.frameTime?.p95Ms,
  frameP99Ms:s=>s.performance?.frameTime?.p99Ms,
  frameFps:s=>s.performance?.fps,
  longTaskCount:s=>s.performance?.longTasks?.supported?s.performance.longTasks.count:null,
};

function median(xs) {
  const sorted=xs.toSorted((a,b)=>a-b), middle=sorted.length>>>1;
  return sorted.length ? sorted.length%2 ? sorted[middle] : (sorted[middle-1]+sorted[middle])/2 : null;
}
function ranges(rows) {
  return Object.fromEntries(Object.entries(metrics).map(([metric,read])=>{
    const seen=rows.map(read).filter(Number.isFinite);
    if(!seen.length)return [metric,null];
    const first=seen[0],last=seen.at(-1),n=seen.length>=6?3:seen.length>=4?2:0;
    const headMedian=n?median(seen.slice(0,n)):null;
    const tailMedian=n?median(seen.slice(-n)):null;
    return [metric,{samples:seen.length,first,last,delta:last-first,highWater:Math.max(...seen),
      headMedian,tailMedian,tailMinusHead:headMedian===null?null:tailMedian-headMedian}];
  }));
}

/** Only match like anchors, GC policies and quality signatures. Do not infer a leak from a slope. */
export function summarizeLifecycle(samples,warmupCycles) {
  const groups={};
  for(const row of samples) {
    if(row.point==="heartbeat"||row.cycle<=warmupCycles)continue;
    const key=JSON.stringify([row.point,row.memoryPolicy,row.browser.qualitySignature]);
    (groups[key]??=[]).push(row);
  }
  return {observedHighWater:ranges(samples.filter(s=>s.memoryPolicy==="natural")),
    matched:Object.entries(groups).map(([key,rows])=>{
      const [point,memoryPolicy,qualitySignature]=JSON.parse(key);
      return {point,memoryPolicy,qualitySignature,rows:rows.length,metrics:ranges(rows)};
    })};
}

export function routeExitIssues(snapshot) {
  const issues=[];
  if(snapshot.browser?.path!=="/")issues.push("menu route not restored");
  if(snapshot.browser?.engineHandle)issues.push("Saigon engine handle retained on menu");
  if(snapshot.browser?.worldHandle)issues.push("OpenWorld engine handle retained on menu");
  if(snapshot.workers?.layoutLive>0)issues.push("Saigon layout worker retained on menu");
  return issues;
}
