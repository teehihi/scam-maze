#!/usr/bin/env node
/** One browser and SPA document for repeated resource lifecycle observations; not an FPS baseline. */
import { mkdir,rename,writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { cpus,platform,release } from "node:os";
import { observeQuiet,rendererKind,streamingSnapshot } from "./benchmark-saigon-lib.mjs";
import { createAssetCounters,parseLifecycleOptions,routeExitIssues,summarizeLifecycle } from "./benchmark-saigon-lifecycle-lib.mjs";

const options=parseLifecycleOptions(process.argv.slice(2));
if(options.help){console.log(options.usage);process.exit(0);}
const route=new URL("/saigon?perf=1&perfHud=0&perfTrace=1",options.base);
if(options.quality==="high")route.searchParams.set("hq","1");
const output={schemaVersion:1,createdAt:new Date().toISOString(),options,hardware:null,environment:{platform:platform(),os:release(),cpu:cpus()[0]?.model??null},
  status:"running",completedCycles:0,samples:[],transitions:[],issues:[],browserEvents:[]};
const started=performance.now(),elapsed=()=>Math.round(performance.now()-started);
const day={hour:13,weather:"clear",maxRain:.02,maxWet:.05,maxNight:.1};
const wetNight={hour:22,weather:"monsoon",minRain:.88,minWet:.85,minNight:.85};
const avenue={x:117,y:.16,z:-70.8,yaw:-Math.PI/2,pitch:0};
const door={x:167.875,y:.16,z:-69,yaw:Math.PI,pitch:0};
const room=feet=>feet&&feet.z>-64&&feet.x>=159.94&&feet.x<=175.81;
let browser,context,page,cdp,documentId,qualitySignature;
const assets=createAssetCounters(url=>{try{return /\.(?:glb|gltf|bin|ktx2|webp|png|jpe?g|avif|basis|mp3|ogg|wav|opus)$/i.test(new URL(url).pathname);}catch{return false;}});
const workers=new Map();
let workerCreated=0,workerPeak=0;
const workerStats=()=>({created:workerCreated,peak:workerPeak,live:workers.size,
  layoutLive:[...workers.values()].filter(url=>/cityLayout\.worker/i.test(url)).length});
const errorText=e=>String(e?.message??e).slice(0,500);
const record=(event,message)=>{if(output.browserEvents.length<500)output.browserEvents.push({elapsedMs:elapsed(),event,message:errorText(message)});};
const request=(name)=>cdp.send(name).catch(()=>null);
async function persist(){
  output.summary=summarizeLifecycle(output.samples,options.warmupCycles);
  await mkdir(dirname(options.out),{recursive:true});
  const tmp=`${options.out}.${process.pid}.tmp`;
  await writeFile(tmp,JSON.stringify(output,null,2)+"\n");
  await rename(tmp,options.out);
}

async function installProbe(){
  await context.addInitScript(quality=>{
    try {
      const key="scammaze_settings_v1", settings=JSON.parse(localStorage.getItem(key)??"{}");
      localStorage.setItem(key,JSON.stringify({...settings,language:"en",graphicsQuality:quality==="high"?"high":"medium"}));
    } catch { /* a document without storage is not ready for a quality signature */ }
    const nativeGetContext=HTMLCanvasElement.prototype.getContext;
    const seen=new WeakSet(), entries=[];
    let created=0,reclaimed=0;
    HTMLCanvasElement.prototype.getContext=function (...args){
      const gl=Reflect.apply(nativeGetContext,this,args);
      if(gl&&["webgl","webgl2","experimental-webgl"].includes(args[0])&&!seen.has(gl)){
        seen.add(gl);created++;
        entries.push({context:new WeakRef(gl),canvas:new WeakRef(this)});
      }
      return gl;
    };
    window.__lifecycleProbe={documentId:crypto.randomUUID(),contexts(){
      let attachedLive=0,detachedLive=0,lost=0;
      for(let i=entries.length-1;i>=0;i--){
        const gl=entries[i].context.deref(),canvas=entries[i].canvas.deref();
        if(!gl){entries.splice(i,1);reclaimed++;continue;}
        if(gl.isContextLost())lost++;
        else if(canvas?.isConnected)attachedLive++;
        else detachedLive++;
      }
      return {created,reclaimed,attachedLive,detachedLive,lost};
    }};
  },options.quality);
}

const ready=()=>page.waitForFunction(()=>window.__saigonEngine?.performance?.report(false)?.marks
  ?.some(m=>m.label==="first expansion update after spawn preparation"),null,{polling:500,timeout:options.timeoutMs});
const navigate=url=>page.evaluate(url=>{history.pushState({},"",url);dispatchEvent(new PopStateEvent("popstate"));},url);
const pose=p=>page.evaluate(({x,y=.16,z,yaw,pitch=0})=>window.__saigonWorld.setPos(x,y,z,yaw,pitch),p);
const climate=(desired,immediate)=>page.evaluate(({desired,immediate})=>{
  const e=window.__saigonEngine.engine;
  e.setAutoCycle(false);e.setTimeOfDay(desired.hour);e.atmosphere.autoWeather=false;
  e.atmosphere.setWeather(desired.weather,{immediate});
},{desired,immediate});
const hold=ms=>page.waitForTimeout(ms);
async function waitQuiet(desired,{detailed,label}){
  const begin=performance.now();let previous=null,lastReason="no frames";
  do {
    const state=await page.evaluate(()=>{
      const host=window.__saigonEngine;
      return {perf:host?.performance.report(false),residence:host?.getResidenceStreamStats?.(),state:host?.engine.atmosphere.state};
    });
    const a=assets.snapshot();
    const s=streamingSnapshot(state.perf,{...a,outstanding:a.inFlight,failed:a.failed+a.cancelled},state.residence);
    const air=state.state;
    const climateReady=air&&Math.abs(air.timeOfDay-desired.hour)<.05&&air.weather===desired.weather
      &&air.rainIntensity>=(desired.minRain??0)&&air.rainIntensity<=(desired.maxRain??1)
      &&air.wetness>=(desired.minWet??0)&&air.wetness<=(desired.maxWet??1)
      &&air.nightFactor>=(desired.minNight??0)&&air.nightFactor<=(desired.maxNight??1);
    const districtReady=detailed===undefined||s.residenceDetailed===detailed;
    const check=observeQuiet(climateReady&&districtReady?previous:null,s,performance.now(),options.quietMs);
    if(climateReady&&districtReady&&check.settled)return {label,waitMs:Math.round(performance.now()-begin),state:s,climate:air};
    previous=climateReady&&districtReady?check.next:null;
    lastReason=[...check.state.busy,...check.state.missing,!climateReady?"weather/time unsettled":null,
      !districtReady?`expected residence detailed=${detailed}`:null].filter(Boolean).join(", ")||"resource signature kept changing or no frames advanced";
    await hold(350);
  }while(performance.now()-begin<options.timeoutMs);
  throw Error(`${label}: did not stabilize (${lastReason})`);
}

const reset=()=>page.evaluate(cap=>window.__saigonEngine.performance.resetWindow(cap),Math.ceil(options.holdMs*.25));
async function capture(cycle,point,memoryPolicy="natural",full=true){
  const browserState=await page.evaluate(async full=>{
    const data=window.__saigonEngine,e=data?.engine,r=e?.renderer,st=window.__saigonWorld?.getState();
    const gl=r?.getContext(),ext=gl?.getExtension("WEBGL_debug_renderer_info");
    const gpu=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):null;
    const p=window.__lifecycleProbe,contexts=p?.contexts()??null;
    let cache=null;
    if(full&&typeof caches!=="undefined")try{
      const names=(await caches.keys()).filter(n=>/scammaze|saigon/i.test(n));
      const sizes=await Promise.all(names.map(async n=>(await (await caches.open(n)).keys()).length));
      cache={names,assetEntryCount:sizes.reduce((a,b)=>a+b,0)};
    }catch{ /* optional cached asset inventory, not renderer memory */ }
    const atmosphere=e?.atmosphere.state;
    const stored=JSON.parse(localStorage.getItem("scammaze_settings_v1")??"{}");
    const info=r?.info;
    const pReport=full?data?.performance.report(false):null;
    return {browser:{path:location.pathname,documentId:p?.documentId??null,canvasCount:document.querySelectorAll("canvas").length,
      contexts,engineHandle:!!data,worldHandle:!!window.__saigonWorld,gpu,
      qualitySignature:JSON.stringify({quality:stored.graphicsQuality??null,hq:new URLSearchParams(location.search).get("hq"),
        viewport:[innerWidth,innerHeight,devicePixelRatio],pixelRatio:r?.getPixelRatio?.()??null,
        drawingBuffer:r?[gl.drawingBufferWidth,gl.drawingBufferHeight]:null,shadows:r?.shadowMap.enabled??null}),
      location:st?.feet??null,climate:atmosphere?{time:atmosphere.timeOfDay,weather:atmosphere.weather,rain:atmosphere.rainIntensity,
        wetness:atmosphere.wetness,nightFactor:atmosphere.nightFactor}:null,
      renderer:info?{calls:info.render.calls,triangles:info.render.triangles,textures:info.memory.textures,
        geometries:info.memory.geometries,programs:info.programs?.length??null}:null,cache,residence:data?.getResidenceStreamStats?.()??null},
      performance:pReport?{fps:pReport.fps,frameTime:pReport.frameTime,longTasks:pReport.longTasks?{
        supported:pReport.longTasks.supported,count:pReport.longTasks.count,
        maxRetainedMs:pReport.longTasks.entries?.length?Math.max(...pReport.longTasks.entries.map(t=>t.durationMs)):null,
        entriesEvicted:pReport.longTasks.entriesEvicted}:null,
        queues:pReport.queues,streaming:pReport.streaming,gpu:pReport.gpu,rendererWindow:pReport.rendererWindow,
        activeRenderers:pReport.activeInstrumentedRenderers,
        marks:pReport.marks?.filter(m=>m.label==="first expansion update after spawn preparation")}:null};
  },full);
  const kind=rendererKind(browserState.browser.gpu,options.software);
  if(browserState.browser.engineHandle){
    output.hardware??={kind,renderer:browserState.browser.gpu};
    if(options.requireHardware&&kind!=="hardware-indicated")throw Error(`Hardware acceleration not verified (${kind})`);
    if(qualitySignature&&browserState.browser.qualitySignature!==qualitySignature)throw Error("Saigon quality or drawing buffer changed during lifecycle run");
    qualitySignature??=browserState.browser.qualitySignature;
  }
  if(!browserState.browser.documentId)throw Error("Missing same-document lifecycle instrumentation");
  documentId??=browserState.browser.documentId;
  if(browserState.browser.documentId!==documentId)throw Error("Document reloaded during lifecycle run");
  const [heap,dom]=await Promise.all([request("Runtime.getHeapUsage"),request("Memory.getDOMCounters")]);
  const sample={cycle,point,memoryPolicy,elapsedMs:elapsed(),...browserState,heap,dom,workers:workerStats(),assets:assets.snapshot()};
  output.samples.push(sample);return sample;
}

async function checkpoint(cycle,point,rendered=true){
  if(rendered){
    await reset();
    const deadline=performance.now()+options.holdMs;
    while(deadline-performance.now()>options.sampleMs+100){await hold(options.sampleMs);await capture(cycle,"heartbeat","natural",false);}
    await hold(Math.max(0,deadline-performance.now()));
  }
  const sample=await capture(cycle,point);
  if(options.gc){
    if(await request("HeapProfiler.collectGarbage")!==null)await capture(cycle,point,"after-forced-gc",true);
    else if(!output.issues.some(x=>x.message==="Forced garbage collection unsupported"))output.issues.push({cycle,message:"Forced garbage collection unsupported"});
  }
  return sample;
}

async function walking(key,ms){
  await page.keyboard.down(key);
  try{await hold(ms);}finally{await page.keyboard.up(key);}
}
const locate=()=>page.evaluate(()=>window.__saigonWorld.getState().feet);
async function districtCycle(cycle){
  await pose(avenue);await climate(day,true);
  output.transitions.push({cycle,...await waitQuiet(day,{detailed:false,label:"outdoor noon before district"})});
  await checkpoint(cycle,"outdoor-day");
  // Real input via the debug map camera: not a synthetic interior coordinate injection.
  await pose(door);await walking("w",3300);
  if(!room(await locate()))throw Error("Showroom walk did not enter its authored bounds");
  output.transitions.push({cycle,...await waitQuiet(day,{label:"VinFast showroom inside"})});
  await checkpoint(cycle,"showroom-inside");
  await walking("s",3400);
  if(room(await locate()))throw Error("Showroom exit did not cross the authored threshold");
  const parcel=await page.evaluate(()=>window.__saigonEngine.performance.benchmarkSites.residence);
  if(!parcel)throw Error("Sông Xanh benchmark parcel unavailable");
  const z=(parcel.z0+parcel.z1)/2;
  for(const offset of [165,144,124,105,84,68,48,29]){await pose({x:parcel.x1+offset,z,yaw:Math.PI/2});await hold(250);}
  output.transitions.push({cycle,...await waitQuiet(day,{detailed:true,label:"Sông Xanh clear noon"})});
  await checkpoint(cycle,"residence-day");
  await climate(wetNight,false);
  output.transitions.push({cycle,...await waitQuiet(wetNight,{detailed:true,label:"Sông Xanh rainy night"})});
  await checkpoint(cycle,"residence-wet-night");
  await pose(avenue);await climate(day,false);
  output.transitions.push({cycle,...await waitQuiet(day,{detailed:false,label:"returned outdoors and clear again"})});
  await checkpoint(cycle,"outdoor-return-day");
}

try{
  const {chromium}=await import(process.env.PLAYWRIGHT_MODULE??"playwright");
  const args=[];
  if(options.software)args.push("--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader");
  if(options.singleProcess)args.push("--no-zygote","--single-process","--in-process-gpu");
  browser=await chromium.launch({args,headless:!options.headed,channel:options.channel,executablePath:process.env.CHROME_PATH});
  output.environment.browser=browser.version();
  context=await browser.newContext({viewport:{width:options.width,height:options.height},deviceScaleFactor:options.dpr});
  await installProbe();
  page=await context.newPage();
  cdp=await context.newCDPSession(page);
  await cdp.send("Network.enable");
  cdp.on("Network.requestWillBeSent",e=>assets.requested(e));
  cdp.on("Network.requestServedFromCache",e=>assets.servedFromCache(e));
  cdp.on("Network.responseReceived",e=>assets.response(e));
  cdp.on("Network.loadingFinished",e=>assets.finished(e));
  cdp.on("Network.loadingFailed",e=>assets.failed(e));
  page.on("worker",worker=>{
    workerCreated++;workers.set(worker,worker.url());workerPeak=Math.max(workerPeak,workers.size);
    worker.once("close",()=>workers.delete(worker));
  });
  page.on("crash",()=>record("crash","browser page crashed"));
  page.on("pageerror",error=>record("pageerror",error));
  page.on("console",m=>{
    const line=m.text();
    if(/too many active webgl|webgl context lost/i.test(line))record("webgl",line);
    else if(line.startsWith("[saigon-perf-stage]"))record("stage",line);
  });
  await page.goto(route.href,{waitUntil:"domcontentloaded",timeout:options.timeoutMs});
  await ready();
  await capture(0,"startup");
  for(let cycle=1;cycle<=options.cycles;cycle++){
    console.error(`${options.workload}: ${cycle}/${options.cycles}`);
    if(options.workload==="districts")await districtCycle(cycle);
    else{
      await climate(day,true);await pose(avenue);
      output.transitions.push({cycle,...await waitQuiet(day,{label:"Saigon fixed outdoor anchor"})});
      await checkpoint(cycle,"saigon-day");
      await navigate("/");
      await page.waitForFunction(()=>location.pathname==="/"&&!window.__saigonEngine,null,{polling:250,timeout:options.timeoutMs});
      await hold(options.quietMs);
      const exited=await checkpoint(cycle,"menu",false);
      for(const message of routeExitIssues(exited))output.issues.push({cycle,message});
      if(cycle<options.cycles){await navigate(route.href);await ready();}
    }
    output.completedCycles=cycle;
    await persist();
  }
  output.status=output.issues.length?"completed-with-issues":"completed";
}catch(error){output.status="failed";output.error=errorText(error);console.error(output.error);}
finally{
  output.elapsedMs=elapsed();output.workers=workerStats();output.assets=assets.snapshot();
  await browser?.close().catch(()=>null);
  await persist();
  console.error(`${output.status}: ${output.completedCycles}/${options.cycles} written to ${options.out}`);
  if(output.status!=="completed")process.exitCode=1;
}
