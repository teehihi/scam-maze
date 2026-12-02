#!/usr/bin/env node
/** Reproducible Saigon captures on the developer's browser; see docs/performance/BASELINE.md. */
import { mkdir,writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { cpus,platform,release } from "node:os";
import { assessPhase, observeQuiet, parseOptions, quietState, rendererKind, resourceGrowth,
  scenarioPhase, streamingSnapshot, summarizeRuns } from "./benchmark-saigon-lib.mjs";

const options=parseOptions(process.argv.slice(2));
if (options.help) { console.log(options.usage); process.exit(0); }
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const args=[];
if(options.software) args.push("--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader");
if(options.singleProcess) args.push("--no-zygote","--single-process","--in-process-gpu");
const launchBrowser=()=>chromium.launch({
  executablePath:process.env.CHROME_PATH, channel:options.channel, headless:!options.headed,args,
});
const routeUrl=new URL("/saigon?perf=1&perfTrace=1",options.base);
if(options.quality && options.quality!=="auto")routeUrl.searchParams.set("quality",options.quality);
if(options.renderAttribution)routeUrl.searchParams.set("perfAttribution","1");
const route=routeUrl.href;
const phasedUrl=new URL(route);
phasedUrl.searchParams.set("perfHud","0");
const phasedRoute=phasedUrl.href;
const usesPhases=options.scenarios.some(s=>scenarioPhase(s)!=="legacy");
const results={schemaVersion:usesPhases||options.renderAttribution?3:2,createdAt:new Date().toISOString(),revision:options.revision,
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
const sample=(page,includeBoundary=false)=>page.evaluate(includeBoundary=>{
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
    selectedSoftwarePath:data?.software ?? null, softwareRenderer:engine?.isSoftwareRenderer??null,
    renderBudget:engine?.cityRenderBudget??null, drawingBuffer:gl?{width:gl.drawingBufferWidth,height:gl.drawingBufferHeight}:null,
    canvasCount:document.querySelectorAll("canvas").length,
    residence:data?.getResidenceStreamStats?.() ?? null,
    population:traffic ? {trafficVehiclesInSimulation:traffic.vehicleCount,vehiclesInJunctions:traffic.activeInJunctions,
      cityPedestrians:data.cityPedestrians ?? null,cityWalkers:data.cityWalkers ?? null,cityGathering:data.cityGathering ?? null} : null,
    bus:engine?.route ? {onBus:engine.onBus,phase:engine.route.phase,x:engine.route.x,z:engine.route.z,
      speed:engine.route.speed} : null,
    navigation:performance.getEntriesByType("navigation").map(x=>({type:x.type,domContentLoadedMs:x.domContentLoadedEventEnd,durationMs:x.duration})),
    ...(includeBoundary ? { pageNowMs:window.performance.now(),
      view:state ? { yaw:state.yaw??null,pitch:state.pitch??null,zone:state.zone??null } : null } : {}),
  };
},includeBoundary);
const ready=page=>page.waitForFunction(()=>window.__saigonEngine?.performance?.report()?.marks
  .some(m=>m.label==="first expansion update after spawn preparation"),null,{polling:500,timeout:options.timeout});
const mark=(page,label)=>page.evaluate(label=>window.__saigonEngine.performance.mark(label),label);
const reset=(page,capacity)=>capacity===undefined
  ? page.evaluate(()=>window.__saigonEngine.performance.resetWindow())
  : page.evaluate(capacity=>window.__saigonEngine.performance.resetWindow(capacity),capacity);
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

const phaseSnapshot=(shot,observer)=>streamingSnapshot(shot.performance,observer.read().network,shot.residence);
async function waitQuiet(page,observer,label) {
  const started=performance.now();
  let previous=null;
  let last;
  do {
    const shot=await sample(page,true);
    const snapshot=phaseSnapshot(shot,observer);
    const now=performance.now();
    last=observeQuiet(previous,snapshot,now,options.quietMs);
    if(last.settled) return {waitMs:Math.round(now-started),quietForMs:Math.round(now-last.next.sinceMs),
      frameSamples: snapshot.frameCount-last.next.frameCount,snapshot};
    previous=last.next;
    await page.waitForTimeout(350);
  } while(performance.now()-started<options.quietTimeoutMs);
  const {busy=[],missing=[]}=last?.state ?? {};
  throw Error(`${label} did not stabilize after ${options.quietTimeoutMs} ms (${[...busy,...missing].join(", ") || "resource signature kept changing or no frames advanced"})`);
}

const roomBounds=p=>p && p.z>-64 && p.x>=159.94 && p.x<=175.81;
const position=page=>page.evaluate(()=>window.__saigonWorld?.getState()?.feet??null);
const avenue={x:117,z:-70.8,yaw:-Math.PI/2};
const showroomDoor={x:167.875,z:-69,yaw:Math.PI};
const busWaiting={x:-6,z:-59,yaw:Math.PI};

async function steerContinuous(page,pose,ms,distanceM) {
  await page.evaluate(({p,ms,length})=>new Promise(resolve=>{
    const start=performance.now();
    const step=()=>{
      const progress=Math.min(1,(performance.now()-start)/ms);
      window.__saigonWorld.setPos(p.x-Math.sin(p.yaw)*length*progress,p.y??.16,
        p.z-Math.cos(p.yaw)*length*progress,p.yaw,p.pitch??0);
      if(progress<1)setTimeout(step,80);else resolve();
    };
    step();
  }),{p:pose,ms,length:distanceM});
}

async function cameraTurns(page,pose,ms) {
  for(let i=1;i<=24;i++) {
    await feet(page,{...pose,yaw:pose.yaw+i*Math.PI/6,pitch:.05});
    await page.waitForTimeout(ms/24);
  }
}

async function warmBusCorridor(page,observer) {
  const stops=await page.evaluate(()=>{
    const circuit=window.__saigonEngine.engine.route.circuit;
    const a=circuit.stopD("LTT_S_NB"),b=circuit.stopD("LTT_M2_NB");
    if(!Number.isFinite(a)||!Number.isFinite(b)||b<=a)throw Error("Cannot identify the actual Bus 06 route");
    return Array.from({length:Math.ceil((b-a)/20)+1},(_,i)=>{
      const {x,z,yaw}=circuit.poseAt(Math.min(b,a+i*20));
      return {x,z,yaw:yaw+Math.PI};
    });
  });
  for(let i=0;i<stops.length;i++) {
    await feet(page,stops[i]);
    await waitQuiet(page,observer,`Bus 06 corridor warm-up ${i+1}/${stops.length}`);
  }
  return stops;
}

async function waitForBus(page,scenario) {
  console.error(`${scenario.toUpperCase()}: in the opened Chrome window board Bus 06, sit, and confirm. Do not skip the ride. Capture starts on departure.`);
  await page.waitForFunction(()=>{
    const engine=window.__saigonEngine?.engine;
    return engine?.onBus&&engine.route.rideActive&&engine.route.phase==="driving"&&engine.route.speed>1;
  },null,{polling:200,timeout:options.timeout});
}

async function measureBusWindow(page,start) {
  const elapsed=performance.now(),path=[];
  do {
    await page.waitForTimeout(Math.min(850,options.driveMs));
    const point=await page.evaluate(()=>{const e=window.__saigonEngine.engine;return {
      x:e.route.x,z:e.route.z,phase:e.route.phase,onBus:e.onBus,
    };});
    path.push(point);
    if(!point.onBus||point.phase==="arrived") break;
  } while(performance.now()-elapsed<options.driveMs);
  const routeMeters=path.reduce((sum,p,i)=>sum+(distance(i>0?path[i-1]:start,p)??0),0);
  const crossingIds=await page.evaluate(path=>{
    const junctions=window.__saigonEngine.engine.traffic.graph.intersections;
    return [...junctions].filter(([,node])=>path.some(p=>Math.hypot(p.x-node.center.x,p.z-node.center.z)<=10)).map(([id])=>id);
  },path);
  if(routeMeters<15||crossingIds.length<2)throw Error(`Bus sample did not cover two mapped intersections (${routeMeters.toFixed(1)} m, ${crossingIds.length} junctions). Extend --drive-ms.`);
  return {synthetic:false,vehicle:"Bus 06",routeMeters,crossingIds};
}

function startupResult(shot) {
  const perf=shot.performance;
  const readyMark=perf?.marks?.find(m=>m.label==="first expansion update after spawn preparation");
  if(!Number.isFinite(readyMark?.elapsedMs))throw Error("No timed playable readiness marker");
  const profilerRouteStartMs=shot.pageNowMs-perf.elapsedMs;
  // At the sampling boundary the profiler elapsed clock and performance.now() use the same document clock.
  const navigationToReadyMs=profilerRouteStartMs+readyMark.elapsedMs;
  const observedLongTasks=perf.longTasks?.entries?.filter(task=>task.startMs<readyMark.elapsedMs) ?? [];
  const startupStages=perf.startupStages?.filter(stage=>stage.startMs+stage.durationMs<=readyMark.elapsedMs)??[];
  return {readyMs:navigationToReadyMs, final:{...shot,performance:{
    ...perf, sampleWindowMs:readyMark.elapsedMs,fps:null,onePercentLowFps:null,frameTime:null,rendererWindow:null,
    cpu:null,gpu:null,
    longTasks:{...perf.longTasks,entries:observedLongTasks,
      count:perf.longTasks?.entriesEvicted ? null : observedLongTasks.length,
      observedCount:observedLongTasks.length},
    startupStages,marks:perf.marks.filter(m=>m.elapsedMs<=readyMark.elapsedMs),
  }}, detail:{synthetic:false,profilerRouteStartMs,routeToReadyMs:readyMark.elapsedMs,
    observedAtNavigationMs:shot.pageNowMs,postReadyObservationMs:shot.pageNowMs-navigationToReadyMs,
    startupLongTaskDetailsTruncated:Boolean(perf.longTasks?.entriesEvicted)}};
}

function watchVisibility(page) {
  return page.evaluate(()=>{
    window.__benchmarkVisibility?.dispose();
    const state={hidden:document.hidden,events:0,dispose:()=>document.removeEventListener("visibilitychange",onChange)};
    const onChange=()=>{state.events++;state.hidden ||= document.hidden;};
    window.__benchmarkVisibility=state;
    document.addEventListener("visibilitychange",onChange);
  });
}

const readVisibility=page=>page.evaluate(()=>{
  const state=window.__benchmarkVisibility;
  if(!state)return null;
  state.dispose();
  delete window.__benchmarkVisibility;
  return {hidden:state.hidden,events:state.events};
});

/** Isolate prescribed actions from setup, cooling/warming and legacy mixed windows. */
async function runPhase(page,observer,scenario) {
  const phase=scenarioPhase(scenario);
  await configure(page,scenario==="steady-night"?targets.night:targets.day);
  let pose,detail={},warmup;
  const isBus=scenario.endsWith("-drive");
  if(isBus) {
    if(phase==="steady")detail.warmupCorridor=await warmBusCorridor(page,observer);
    pose=busWaiting;
  } else if(scenario==="steady-walk"||scenario==="steady-residential") {
    pose=await lookup(page,"residential-1");
    if(!pose)throw Error("Checkpoint not available: residential-1");
  } else if(scenario.endsWith("-residence")) {
    const parcel=await page.evaluate(()=>window.__saigonEngine.performance.benchmarkSites.residence);
    if(!parcel)throw Error("Sông Xanh parcel unavailable");
    pose={x:parcel.x1+(phase==="steady"?29:165),z:(parcel.z0+parcel.z1)/2,yaw:Math.PI/2};
  } else if(scenario==="stream-interior") pose=showroomDoor;
  else if(scenario==="stream-fast") pose={x:117,z:-76,yaw:-Math.PI/2,pitch:.02};
  else if(scenario==="stream-rotate"||scenario==="steady-rotate") pose={...avenue,yaw:0};
  else if(!["stream-residential","stream-commercial"].includes(scenario)) pose=avenue;

  if(pose) await feet(page,pose);
  if(scenario==="steady-walk") {
    await input(page,"w",3500); await input(page,"s",3500);
    await feet(page,pose);
  } else if(scenario==="steady-rotate") {
    await cameraTurns(page,pose,options.captureMs);
    await feet(page,pose);
  }
  warmup=await waitQuiet(page,observer,`${scenario} source view`);
  if(isBus) await waitForBus(page,scenario);
  const before=await sample(page,true), netBefore=observer.read().network;
  const start=streamingSnapshot(before.performance,netBefore,before.residence);
  if(scenario==="stream-residence"&&(start.residenceBuilt!==false||start.residenceDetailed!==false)) {
    throw Error("Sông Xanh was already resident before the approach; not a cold streaming scenario");
  }
  if(scenario==="steady-residence"&&start.residenceDetailed!==true)throw Error("Sông Xanh detail did not become visible during warm-up");
  await watchVisibility(page);
  const specifiedMs=isBus ? options.driveMs : scenario==="steady-walk" ? options.steadyWalkMs
    : phase==="steady" && scenario!=="steady-rotate" ? options.steadyStationaryMs : options.captureMs;
  const frameCapacity=Math.ceil((specifiedMs+2000)*300/1000);
  await reset(page,frameCapacity);
  await mark(page,`${phase} action begins: ${scenario}`);
  if(isBus) Object.assign(detail,await measureBusWindow(page,before.bus));
  else if(scenario==="stream-residential"||scenario==="stream-commercial") {
    // Placement starts the window before the destination can prefetch (virtual movement to start only).
    const destination=scenario==="stream-residential"?"residential-1":"commercial-1";
    const checkpoint=await choose(page,destination);
    const here=await position(page);
    await input(page,"w",options.captureMs);
    const displacement=distance(here,await position(page));
    if(displacement===null||displacement<3)throw Error(`${destination} approach walk stalled`);
    Object.assign(detail,{synthetic:false,syntheticSetup:true,checkpoint,displacement});
  } else if(scenario==="stream-residence") {
    for(const offset of [144,124,105,84,68,48,29]) {
      await feet(page,{...pose,x:pose.x-165+offset});
      await page.waitForTimeout(options.captureMs/7);
    }
    Object.assign(detail,{synthetic:true,method:"fixed-distance approach",destination:"Song Xanh"});
  } else if(scenario==="stream-interior") {
    const leg=Math.min(3300,options.captureMs/3);
    await input(page,"w",leg);
    const entered=await position(page);
    if(!roomBounds(entered))throw Error("Showroom walk did not enter the authored building bounds");
    await page.waitForTimeout(options.captureMs-2*leg);
    await input(page,"s",leg);
    const exited=await position(page);
    if(!exited||exited.z>-65)throw Error("Showroom exit not reached");
    Object.assign(detail,{synthetic:false,entered,exited});
  } else if(scenario==="stream-fast") {
    await steerContinuous(page,pose,options.captureMs,280);
    Object.assign(detail,{synthetic:true,distanceMeters:280,plannedMetersPerSecond:280000/options.captureMs,
      method:"synthetic high-speed path; not vehicle physics"});
  } else if(scenario.endsWith("-rotate")) {
    await cameraTurns(page,pose,options.captureMs);
    Object.assign(detail,{synthetic:true,turnDegrees:720});
  } else if(scenario==="steady-walk") {
    const legs=Math.max(2,2*Math.ceil(options.steadyWalkMs/7000));
    const legMs=options.steadyWalkMs/legs,displacements=[];
    for(let i=0;i<legs;i++) {
      const here=await position(page);
      await input(page,i%2===0?"w":"s",legMs);
      displacements.push(distance(here,await position(page)));
    }
    if(displacements.filter(d=>d>.75).length<legs*.75)throw Error("Too many walking legs were blocked to validate a walk");
    Object.assign(detail,{synthetic:false,checkpoint:pose.id,legMs,displacements,pathLength:displacements.reduce((sum,d)=>sum+(d??0),0)});
  } else {
    await page.waitForTimeout(options.steadyStationaryMs);
    Object.assign(detail,{synthetic:false,checkpoint:pose.id??scenario, ...(targets[scenario==="steady-night"?"night":"day"])});
  }
  const final=await sample(page,true), netAfter=observer.read().network;
  const visibility=await readVisibility(page);
  if(scenario==="stream-residence"&&final.residence?.detailed!==true)throw Error("Sông Xanh detail did not activate");
  const end=streamingSnapshot(final.performance,netAfter,final.residence);
  const validation=assessPhase(phase,start,end,final.performance);
  if(!visibility||visibility.hidden) {
    validation.valid=false;
    validation.issues.push("document was hidden during capture");
  }
  if(phase==="steady"&&!quietState(start).quiet) {
    validation.valid=false;
    validation.issues.unshift("resources were busy or unobserved at capture start");
  }
  const population=final.population;
  return {final, detail:{...detail,warmup,validation,visibility,population,specifiedMs,frameCapacity,
    phaseStart:{position:before.position,view:before.view,counters:start},
    phaseEnd:{position:final.position,view:final.view,counters:end},
    networkWindow:Object.fromEntries(["started","completed","failed","cacheHits","bytesReceived"].map(k=>[k,netAfter[k]-netBefore[k]]))},
    status:validation.valid ? "ok" : "invalid",
    resources:resourceGrowth([resourceSample(before),resourceSample(final)])};
}

/** Each named phase gets an isolated browser, cache and scene. Only startup-warm reloads its preconditioned context. */
async function runPhasedScenario(iteration,scenario) {
  const phase=scenarioPhase(scenario), started=Date.now();
  let browser,context,page,observer;
  try {
    browser=await launchBrowser();
    results.environment.browser ??= browser.version();
    context=await browser.newContext({viewport:{width:options.width,height:options.height},deviceScaleFactor:1});
    page=await context.newPage();
    observer=await instrument(page);
    if(scenario==="startup-warm") {
      await page.goto(phasedRoute,{waitUntil:"domcontentloaded",timeout:options.timeout});
      await ready(page);
      await waitQuiet(page,observer,"Warm reload precondition");
      observer.reset();
    }
    const readyStarted=Date.now();
    if(scenario==="startup-warm")await page.reload({waitUntil:"domcontentloaded",timeout:options.timeout});
    else await page.goto(phasedRoute,{waitUntil:"domcontentloaded",timeout:options.timeout});
    await ready(page);
    const observedReadyMs=Date.now()-readyStarted, initial=await sample(page,true);
    const renderer=rendererKind(initial.webglRenderer,options.software||(initial.softwareRenderer??initial.selectedSoftwarePath)===true);
    if(options.requireHardware&&renderer!=="hardware-indicated") throw Error(`Hardware acceleration not verified: ${initial.webglRenderer ?? "none reported"}`);
    if(options.renderAttribution&&!initial.performance?.renderAttribution)throw Error("Render attribution not available on this revision");
    const result=phase==="loading" ? {...startupResult(initial),status:"ok"} : await runPhase(page,observer,scenario);
    if(phase!=="loading"&&!result.final.performance?.frameTime?.count)throw Error("No playable frame samples");
    results.runs.push({iteration,scenario,phase,status:result.status,rendererKind:renderer,
      readyMs:result.readyMs??observedReadyMs,observedReadyMs,wallMs:Date.now()-started,
      ...result.final,detail:result.detail,resources:result.resources??null,...observer.read()});
    if(result.status==="invalid")console.error(`[repeat ${iteration}] ${scenario}: ${result.detail.validation.issues.join("; ")}`);
  } catch(error) {
    results.runs.push({iteration,scenario,phase,status:"error",error:errorMessage(error),wallMs:Date.now()-started,
      partial:page ? await inspect(page) : null,...observer?.read()});
    console.error(`[repeat ${iteration}] ${scenario}: ${errorMessage(error)}`);
  } finally {
    await context?.close().catch(()=>{});
    await browser?.close().catch(()=>{});
  }
}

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

const legacyScenarios=options.scenarios.filter(scenario=>scenarioPhase(scenario)==="legacy");
const phasedScenarios=options.scenarios.filter(scenario=>scenarioPhase(scenario)!=="legacy");
async function runLegacyScenarios(iteration) {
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
      for(const scenario of legacyScenarios) {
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
          const renderer=rendererKind(initial.webglRenderer,options.software||(initial.softwareRenderer??initial.selectedSoftwarePath)===true);
          if(options.requireHardware&&renderer!=="hardware-indicated")throw Error(`Hardware acceleration not verified: ${initial.webglRenderer ?? "none reported"}`);
          if(options.renderAttribution&&!initial.performance?.renderAttribution)throw Error("Render attribution not available on this revision");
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
      for (const scenario of legacyScenarios) if(!results.runs.some(r=>r.iteration===iteration&&r.scenario===scenario)) {
        results.runs.push({iteration,scenario,status:"error",error:errorMessage(error)});
      }
      console.error(`[repeat ${iteration}] browser context: ${errorMessage(error)}`);
    } finally {
      await context?.close().catch(()=>{});
      await browser?.close().catch(()=>{});
    }
}

try {
  for(let iteration=1;iteration<=options.repeats;iteration++) {
    if(legacyScenarios.length)await runLegacyScenarios(iteration);
    for(const scenario of phasedScenarios) {
      await runPhasedScenario(iteration,scenario);
      await save();
    }
  }
} finally {await save();}
if(results.runs.some(r=>r.status!=="ok"))process.exitCode=1;
console.log(options.output);
