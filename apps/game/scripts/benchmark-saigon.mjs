#!/usr/bin/env node
/** Reproducible Saigon captures on the developer's browser; see docs/performance/BASELINE.md. */
import { mkdir,writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { cpus,platform,release } from "node:os";
import { parseOptions,rendererKind,resourceGrowth,summarizeRuns } from "./benchmark-saigon-lib.mjs";

const options=parseOptions(process.argv.slice(2));
if (options.help) { console.log(options.usage); process.exit(0); }
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const args=[];
if(options.software) args.push("--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader");
if(options.singleProcess) args.push("--no-zygote","--single-process","--in-process-gpu");
const launchBrowser=()=>chromium.launch({
  executablePath:process.env.CHROME_PATH, channel:options.channel, headless:!options.headed,args,
});
const route=new URL("/saigon?perf=1&perfTrace=1",options.base).href;
const results={schemaVersion:2,createdAt:new Date().toISOString(),revision:options.revision,
  environment:{browser:null,platform:platform(),os:release(),cpu:cpus()[0]?.model ?? null},
  options:{...options,usage:undefined,help:undefined,viewport:{width:options.width,height:options.height,deviceScaleFactor:1}},
  runs:[],summary:{}};
const assetPath=/\.(glb|gltf|bin|ktx2|webp|png|jpe?g|avif|basis)(?:\?|$)/i;
const errorMessage=e=>String(e).split("\n")[0];

async function instrument(page) {
  const protocol=await page.context().newCDPSession(page);
  await protocol.send("Network.enable");
  let state,trace,seen=new Map();
  const reset=()=>{ seen.clear(); trace=[]; state={peakConcurrentAssetRequests:0,started:0,completed:0,failed:0,
    cacheHits:0,bytesReceived:0}; };
  reset();
  protocol.on("Network.requestWillBeSent", e=>{
    if (!assetPath.test(e.request.url) || seen.has(e.requestId)) return;
    seen.set(e.requestId,false);
    state.started++; state.peakConcurrentAssetRequests=Math.max(state.peakConcurrentAssetRequests,seen.size);
  });
  protocol.on("Network.requestServedFromCache",e=>{if(seen.has(e.requestId)) seen.set(e.requestId,true);});
  protocol.on("Network.responseReceived",e=>{
    if(seen.has(e.requestId)&&(e.response.fromDiskCache||e.response.fromServiceWorker)) seen.set(e.requestId,true);
  });
  protocol.on("Network.loadingFinished",e=>{
    if(!seen.has(e.requestId)) return;
    if(seen.get(e.requestId)) state.cacheHits++;
    state.completed++; state.bytesReceived+=e.encodedDataLength; seen.delete(e.requestId);
  });
  protocol.on("Network.loadingFailed",e=>{if(seen.delete(e.requestId))state.failed++;});
  page.on("console",msg=>{
    const header="[saigon-perf-stage] ",line=msg.text();
    if(line.startsWith(header))try { trace.push(JSON.parse(line.slice(header.length))); } catch { /* keep other stages */ }
  });
  return {reset,read:()=>({network:{...state,outstanding:seen.size},startupTrace:[...trace]})};
}

async function save() {
  results.summary=summarizeRuns(results.runs);
  await mkdir(dirname(options.output),{recursive:true});
  await writeFile(options.output,JSON.stringify(results,null,2)+"\n");
}

const targets={
  day:{hour:13,weather:"clear"},night:{hour:22,weather:"clear"},rain:{hour:13,weather:"monsoon"},
};
const sample=page=>page.evaluate(()=>{
  const data=window.__saigonEngine, engine=data?.engine;
  const perf=data?.performance?.report();
  const state=window.__saigonWorld?.getState();
  const traffic=engine?.traffic.getTelemetry?.();
  const gl=engine?.renderer.getContext();
  const ext=gl?.getExtension("WEBGL_debug_renderer_info");
  return {
    performance:perf ?? null, position:state?.feet ?? null,
    weather:state?.weather ?? null,timeOfDay:state?.timeOfDay ?? null,
    webglRenderer:ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : null,
    selectedSoftwarePath:data?.software ?? null, canvasCount:document.querySelectorAll("canvas").length,
    residence:data?.getResidenceStreamStats?.() ?? null,
    population:traffic ? {trafficVehiclesInSimulation:traffic.vehicleCount,vehiclesInJunctions:traffic.activeInJunctions,
      cityPedestrians:data.cityPedestrians ?? null,cityWalkers:data.cityWalkers ?? null,cityGathering:data.cityGathering ?? null} : null,
    bus:engine?.route ? {onBus:engine.onBus,phase:engine.route.phase,x:engine.route.x,z:engine.route.z,
      speed:engine.route.speed} : null,
    navigation:performance.getEntriesByType("navigation").map(x=>({type:x.type,domContentLoadedMs:x.domContentLoadedEventEnd,durationMs:x.duration})),
  };
});
const ready=page=>page.waitForFunction(()=>window.__saigonEngine?.performance?.report()?.marks
  .some(m=>m.label==="first expansion update after spawn preparation"),null,{polling:500,timeout:options.timeout});
const mark=(page,label)=>page.evaluate(label=>window.__saigonEngine.performance.mark(label),label);
const reset=page=>page.evaluate(()=>window.__saigonEngine.performance.resetWindow());
const feet=(page,{x,y=.16,z,yaw,pitch=0})=>page.evaluate(p=>window.__saigonWorld.setPos(...p),[x,y,z,yaw,pitch]);
const inspect=page=>page.evaluate(()=>({text:document.body.innerText.slice(0,300),canvasCount:document.querySelectorAll("canvas").length,
  elapsedMs:performance.now()})).catch(()=>null);
const lookup=(page,id)=>page.evaluate(id=>window.__saigonEngine.cameraCheckpoints.find(point=>point.id===id)??null,id);
const distance=(a,b)=>a && b ? Math.hypot(a.x-b.x,a.z-b.z) : null;
async function choose(page,id,fallback) {
  const place=await lookup(page,id);
  if(!place&&!fallback) throw new Error(`Checkpoint not available: ${id}`);
  await feet(page,place??fallback);
  return place?.id ?? null;
}
function configure(page,config) { return page.evaluate(({hour,weather})=>{
  const engine=window.__saigonEngine.engine;
  engine.setAutoCycle(false); engine.setTimeOfDay(hour);
  engine.atmosphere.autoWeather=false; engine.atmosphere.setWeather(weather,{immediate:true});
},config); }
async function input(page,key,ms) {
  await page.keyboard.down(key);
  try { await page.waitForTimeout(ms); } finally { await page.keyboard.up(key); }
}
const resourceSample=shot=>({
  textures:shot.performance?.renderer?.textures ?? null,geometries:shot.performance?.renderer?.geometries ?? null,
  heapBytes:shot.performance?.heapBytes ?? null,activeRenderers:shot.performance?.activeInstrumentedRenderers ?? null,
  canvasCount:shot.canvasCount,
});

async function execute(page,scenario) {
  const pause=(ms=options.captureMs)=>page.waitForTimeout(ms);
  const begin=async label=>{await pause(options.settleMs); await reset(page); await mark(page,label);};
  if(scenario==="cold"||scenario==="warm") {
    await mark(page,`${scenario} startup sample and first seconds of play`); await pause(); return {synthetic:false};
  }
  await configure(page,targets[scenario]??targets.day);
  if(scenario==="walk") {
    const checkpoint=await choose(page,"residential-1");
    await begin("walk through a residential street using normal keyboard input");
    const start=(await sample(page)).position;
    await input(page,"w",options.captureMs);
    const walked=distance(start,(await sample(page)).position);
    if(walked===null||walked<3)throw Error("Residential walk was blocked or the document did not receive input");
    return {synthetic:false,checkpoint,displacement:walked};
  }
  if(scenario==="drive") {
    await feet(page,{x:-6,z:-59,yaw:Math.PI});
    console.error("DRIVE: in the opened Chrome window board Bus 06, sit, and confirm. Do not skip the ride. Capture starts automatically when it rolls.");
    await page.waitForFunction(()=>{
      const engine=window.__saigonEngine?.engine;
      return engine?.onBus&&engine.route.rideActive&&engine.route.phase==="driving"&&engine.route.speed>1;
    },null,{polling:400,timeout:options.timeout});
    await reset(page); await mark(page,"actual Bus 06 ride, no skip");
    const start=(await sample(page)).bus;
    const elapsed=Date.now();
    const path=[];
    do {
      await pause(Math.min(1000,options.driveMs));
      const current=await page.evaluate(()=>{const e=window.__saigonEngine.engine;return {x:e.route.x,z:e.route.z,phase:e.route.phase,onBus:e.onBus};});
      path.push(current);
      if(!current.onBus||current.phase==="arrived")break;
    } while(Date.now()-elapsed<options.driveMs);
    const routeMeters=path.reduce((a,p,i)=>a+(distance(i>0?path[i-1]:start,p)??0),0);
    const crossingIds=await page.evaluate(path=>{
      const map=window.__saigonEngine.engine.traffic.graph.intersections;
      return [...map].filter(([,node])=>path.some(p=>Math.hypot(p.x-node.center.x,p.z-node.center.z)<=10)).map(([id])=>id);
    },path);
    if(routeMeters<15||crossingIds.length<2)throw Error(`Bus sample did not cover two mapped intersections (${routeMeters.toFixed(1)} m, ${crossingIds.length} junctions). Extend --drive-ms.`);
    return {synthetic:false,vehicle:"Bus 06",routeMeters,crossingIds};
  }
  if(scenario==="fast") {
    await feet(page,{x:117,z:-76,yaw:-Math.PI/2});
    await begin("synthetic fast camera along authored D32 corridor");
    // Sample positions within the authored arterial extent, without changing simulation time/speed.
    await page.evaluate(duration=>new Promise(resolve=>{
      const start=performance.now();
      const tick=setInterval(()=>{
        const t=Math.min(1,(performance.now()-start)/duration);
        window.__saigonWorld.setPos(117+280*t,.20,-76,-Math.PI/2,.02);
        if(t>=1){clearInterval(tick);resolve();}
      },80);
    }),options.captureMs);
    return {synthetic:true,distanceMeters:280,plannedMetersPerSecond:280000/options.captureMs};
  }
  if(scenario==="residence") {
    const parcel=await page.evaluate(()=>window.__saigonEngine.performance.benchmarkSites.residence);
    if(!parcel)throw Error("Sông Xanh parcel unavailable");
    const z=(parcel.z0+parcel.z1)/2;
    await feet(page,{x:parcel.x1+165,z,yaw:Math.PI/2});
    await begin("synthetic fixed-distance Sông Xanh approach");
    for(const offset of [144,124,105,84,68,48,29]) {
      await feet(page,{x:parcel.x1+offset,z,yaw:Math.PI/2}); await pause(options.captureMs/7);
    }
    const stream=(await sample(page)).residence;
    if(!stream?.detailed)throw Error("Residence detail not activated by the end of the captured approach");
    return {synthetic:true,stream};
  }
  if(scenario==="vinfast") {
    await feet(page,{x:167.875,z:-69,yaw:Math.PI});
    await begin("VinFast showroom entrance and interior");
    await input(page,"w",Math.min(3300,options.captureMs*.4));
    const arrived=(await sample(page)).position;
    if(!arrived||arrived.z<=-64||arrived.x<159.94||arrived.x>175.81)throw Error("Showroom walk did not enter the authored building bounds");
    await pause(Math.max(100,options.captureMs-Math.min(3300,options.captureMs*.4)));
    return {synthetic:false,entered:arrived};
  }
  if(scenario==="dense") {
    const checkpoint=await choose(page,"commercial-1");
    await begin("commercial street with normal traffic and pedestrians enabled");
    await pause();
    const population=(await sample(page)).population;
    if(!population||population.trafficVehiclesInSimulation===0||!(population.cityPedestrians>0)) throw Error("Dense case had no measured traffic or city pedestrians");
    return {synthetic:false,checkpoint,population};
  }
  if(scenario==="rotate") {
    await feet(page,{x:117,z:-70.8,yaw:0});
    await begin("synthetic two fast camera turns at Long Q9 east intersection");
    for(let i=1;i<=24;i++) { await feet(page,{x:117,z:-70.8,yaw:i*Math.PI/6,pitch:.05}); await pause(options.captureMs/24); }
    return {synthetic:true,turnDegrees:720};
  }
  if(scenario==="reentry") {
    const transitions=[];
    for(let i=0;i<4;i++) {
      await page.evaluate(()=>{history.pushState({},"","/");dispatchEvent(new PopStateEvent("popstate"));});
      await page.waitForFunction(()=>!window.__saigonEngine,null,{timeout:options.timeout});
      await pause(Math.min(500,options.settleMs));
      transitions.push({cycle:i+1,state:"menu",canvasCount:await page.locator("canvas").count()});
      await page.evaluate(value=>{history.pushState({},"",value);dispatchEvent(new PopStateEvent("popstate"));},route);
      await ready(page);
      await configure(page,targets.day);
      await feet(page,{x:117,z:-70.8,yaw:-Math.PI/2});
      await pause(options.settleMs); await reset(page); await pause(Math.max(1000,options.captureMs/4));
      transitions.push({cycle:i+1,state:"saigon",...resourceSample(await sample(page))});
    }
    return {synthetic:false,transitions,growth:resourceGrowth(transitions.filter(p=>p.state==="saigon"))};
  }
  // Same location, fixed clock, and settled weather for each time-of-day scenario.
  await feet(page,{x:117,z:-70.8,yaw:-Math.PI/2});
  await begin(`fixed intersection scene: ${scenario}`); await pause();
  return {synthetic:false,...targets[scenario]};
}

try {
  for(let iteration=1;iteration<=options.repeats;iteration++) {
    let browser, context;
    try {
      // Fresh process per repeat also prevents inherited GPU/process state and avoids isolated-context
      // reuse limitations of constrained single-process Chromium.
      browser=await launchBrowser();
      results.environment.browser ??= browser.version();
      context=await browser.newContext({viewport:{width:options.width,height:options.height},deviceScaleFactor:1});
      const page=await context.newPage(), observer=await instrument(page);
      let hasWarmCache=false, pageCrashed=false;
      page.on("crash",()=>{pageCrashed=true;});
      for(const scenario of options.scenarios) {
        if(pageCrashed) { results.runs.push({iteration,scenario,status:"skipped",reason:"Previous scenario crashed this page"}); continue; }
        const started=Date.now();
        observer.reset();
        try {
          if(scenario==="warm"&&!hasWarmCache) {
            await page.goto(route,{waitUntil:"domcontentloaded",timeout:options.timeout}); await ready(page);
            observer.reset();
          }
          const readyStarted=Date.now();
          if(scenario==="warm")await page.reload({waitUntil:"domcontentloaded",timeout:options.timeout});
          else await page.goto(route,{waitUntil:"domcontentloaded",timeout:options.timeout});
          await ready(page); hasWarmCache=true;
          const readyMs=Date.now()-readyStarted;
          const initial=await sample(page);
          const renderer=rendererKind(initial.webglRenderer,options.software||initial.selectedSoftwarePath===true);
          if(options.requireHardware&&renderer!=="hardware-indicated")throw Error(`Hardware acceleration not verified: ${initial.webglRenderer ?? "none reported"}`);
          const detail=await execute(page,scenario);
          const final=await sample(page);
          if(!final.performance?.frameTime?.count)throw Error("No playable frame samples");
          results.runs.push({iteration,scenario,status:"ok",rendererKind:renderer,readyMs,wallMs:Date.now()-started,...final,detail,
            resources:resourceGrowth([resourceSample(initial),resourceSample(final)]),...observer.read()});
        } catch(error) {
          results.runs.push({iteration,scenario,status:"error",error:errorMessage(error),
            wallMs:Date.now()-started,partial:await inspect(page),...observer.read()});
          console.error(`[repeat ${iteration}] ${scenario}: ${errorMessage(error)}`);
        }
        await save();
      }
    } catch(error) {
      for (const scenario of options.scenarios) if(!results.runs.some(r=>r.iteration===iteration&&r.scenario===scenario)) {
        results.runs.push({iteration,scenario,status:"error",error:errorMessage(error)});
      }
      console.error(`[repeat ${iteration}] browser context: ${errorMessage(error)}`);
    } finally {
      await context?.close().catch(()=>{});
      await browser?.close().catch(()=>{});
    }
  }
} finally {await save();}
if(results.runs.some(r=>r.status!=="ok"))process.exitCode=1;
console.log(options.output);
