import { strict as assert } from "node:assert";
import { test } from "node:test";
import { assessPhase, observeQuiet, parseOptions, quietState, rendererKind, resourceGrowth, scenarioPhase,
  streamingSnapshot, summarizeRuns } from "./benchmark-saigon-lib.mjs";

test("hardware mode rejects contradictory options and keeps a repeatable input envelope", () => {
  const args=parseOptions(["--headed","--channel=chrome","--require-hardware","--scenarios=cold,cold,warm,drive"]);
  assert.deepEqual(args.scenarios,["cold","warm","drive"]); assert.equal(args.repeats,3);
  assert.throws(()=>parseOptions(["--software","--require-hardware"]),/mutually exclusive/);
  assert.throws(()=>parseOptions(["--scenarios=drive"]),/requires --headed/);
  assert.throws(()=>parseOptions(["--repeats=0"]),/integer/);
});
test("software and unknown identities are never presented as hardware measurements", () => {
  assert.equal(rendererKind("ANGLE (Apple, Apple M2, Metal)"),"hardware-indicated");
  assert.equal(rendererKind("ANGLE (Google, Swiftshader, Vulkan)"),"software");
  assert.equal(rendererKind("WebKit WebGL"),"unverified");
  assert.equal(rendererKind(undefined,true),"software");
});
test("resource growth keeps missing/unsupported values null", () => {
  const growth=resourceGrowth([{textures:4,heapBytes:null},{textures:6,heapBytes:100},{textures:5,heapBytes:null}]);
  assert.deepEqual(growth.textures,{count:3,first:4,last:5,delta:1,peak:6});
  assert.equal(growth.heapBytes,null);
});
test("aggregates comparable successful repetitions and keeps failed and software runs separate", () => {
  const run=(fps,kind)=>({ scenario:"cold",status:"ok",rendererKind:kind,performance:{fps} });
  const result=summarizeRuns([run(50,"hardware-indicated"),run(55,"hardware-indicated"),run(1,"software"),
    {scenario:"cold",status:"error",performance:{fps:0}}]);
  assert.equal(result.cold.errors,1);
  assert.deepEqual(result.cold.byRenderer["hardware-indicated"].fps,{count:2,min:50,max:55,median:52.5});
  assert.equal(result.cold.byRenderer.software.fps.median,1);
  assert.equal(result.cold.byRenderer.software.longTasks,null);
});

test("phased suites are opt-in, preserve legacy arguments, and expose the separate steady durations", () => {
  const legacy=parseOptions([]);
  assert.equal(legacy.suite,undefined);
  assert.equal(scenarioPhase("night"),"legacy");
  const steady=parseOptions(["--suite=steady","--headed","--render-attribution","--quiet-ms=400","--quiet-timeout-ms=12000"]);
  assert.equal(steady.steadyWalkMs,60000);
  assert.equal(steady.steadyStationaryMs,30000);
  assert.equal(steady.quietMs,400);
  assert.equal(steady.renderAttribution,true);
  assert(steady.scenarios.every(s=>scenarioPhase(s)==="steady"));
  assert.throws(()=>parseOptions(["--suite=steady"]),/requires --headed/);
  assert.throws(()=>parseOptions(["--suite=loading","--scenarios=cold"]),/mutually exclusive/);
  assert.throws(()=>parseOptions(["--suite=invalid"]),/Unknown suite/);
  assert.throws(()=>parseOptions(["--suite=loading","--quiet-timeout-ms=3000","--quiet-ms=4000"]),/must exceed/);
});

const settled=(overrides={})=>({
  hydrationPending:0,gpuPending:0,gpuCompiling:false,engineUploads:0,networkOutstanding:0,networkStarted:4,networkCompleted:4,
  networkFailed:0, textures:25,geometries:30,frameCount:90,frameClockMs:3000,stagedTextureMs:1,stagedGeometryMs:1,
  stagedProgramSubmitMs:1,residenceBuilt:false,residenceDetailed:false,downloads:null,decodes:null,...overrides,
});

test("quiet gate requires instrumentation, no jobs, stable resources, and advancing frames", () => {
  assert.equal(quietState(settled()).quiet,true);
  assert.equal(quietState({...settled(),gpuPending:null}).quiet,false);
  assert.equal(quietState(settled({gpuCompiling:true})).quiet,false);
  assert.equal(quietState(settled({residencePending:true})).quiet,false);
  assert.equal(quietState(settled({downloads:1})).quiet,false);
  const sample=observeQuiet(null,settled(),1000,2000);
  assert.equal(sample.settled,false);
  assert.equal(observeQuiet(sample.next,settled(),4000,2000).settled,false,"frozen browser");
  assert.equal(observeQuiet(sample.next,settled({frameCount:93}),2999,2000).settled,false);
  assert.equal(observeQuiet(sample.next,settled({frameCount:93}),3000,2000).settled,true);
  assert.equal(observeQuiet(sample.next,settled({frameCount:105,geometries:31}),4000,2000).settled,false);
  assert.equal(observeQuiet(sample.next,settled({frameCount:105,networkStarted:6,networkCompleted:6}),4000,2000).settled,false,
    "a whole request can start and finish between polls");
  assert.equal(observeQuiet(sample.next,settled({frameCount:105,hydrationPending:1}),4000,2000).next,null);
});

test("snapshot preserves unsupported queues, keeps bounded frame series advancing, and supports zero values", () => {
  const raw={frameTime:{count:4096},framesEvicted:27,sampleWindowMs:50000,renderer:{textures:7,geometries:8},
    queues:{downloads:null,decodes:0,engineTextureUploads:0},streaming:{hydration:{queued:0,inFlight:0},
      gpu:{pending:0,compiling:false,textureMs:0,geometryMs:0,programSubmitMs:0}}};
  const snap=streamingSnapshot(raw,{started:1,completed:1,failed:0,outstanding:0},{built:false,detailed:false});
  assert.equal(snap.downloads,null);
  assert.equal(snap.decodes,0);
  assert.equal(snap.frameCount,4123);
  assert.equal(quietState(snap).quiet,true);
});

test("unconfirmed streaming and contaminated steady windows are excluded from aggregation", () => {
  const start=settled(), prepared=settled({stagedGeometryMs:6,geometries:36,residenceBuilt:true});
  assert.equal(assessPhase("streaming",start,start,{}).valid,false);
  assert.equal(assessPhase("streaming",start,prepared,{}).valid,true);
  assert.equal(assessPhase("steady",start,prepared,{}).valid,false);
  assert.equal(assessPhase("steady",start,start,{cpu:{work:{shaderCompileSubmit:{count:1}}}}).valid,false);
  assert.equal(assessPhase("steady",start,start,{hydrationLatency:{aborted:1}}).valid,false);
  assert.equal(assessPhase("steady",start,settled({engineUploads:1}),{}).valid,false);
  assert.equal(assessPhase("steady",start,settled({textures:24}),{}).valid,false);
  assert.equal(assessPhase("steady",start,start,{}).valid,true);
  assert.equal(assessPhase("steady",start,start,{framesEvicted:700}).valid,false);
  const out=summarizeRuns([
    {scenario:"stream-residential",status:"ok",rendererKind:"hardware-indicated",performance:{fps:31}},
    {scenario:"stream-residential",status:"invalid",rendererKind:"hardware-indicated",performance:{fps:120}},
    {scenario:"steady-day",status:"ok",rendererKind:"hardware-indicated",performance:{fps:57}},
    {scenario:"startup-cold",status:"ok",rendererKind:"hardware-indicated",readyMs:5432,performance:{fps:20,frameTime:{p95Ms:100}}},
  ]);
  assert.equal(out["stream-residential"].invalid,1);
  assert.equal(out["stream-residential"].byRenderer["hardware-indicated"].fps.median,31);
  assert.equal(out["steady-day"].byRenderer["hardware-indicated"].fps.median,57);
  assert.equal(out["startup-cold"].byRenderer["hardware-indicated"].readyMs.median,5432);
  assert.equal(out["startup-cold"].byRenderer["hardware-indicated"].fps,null);
  assert.equal(out["startup-cold"].byRenderer["hardware-indicated"].frameP95Ms,null);
});

test("ranked pass aggregates separate runtime, startup, and background, without inventing absent work", () => {
  const pass=(name,calls,triangles,p95Ms)=>({pass:name,callsPerSample:calls,trianglesPerSample:triangles,cpuExclusiveMs:{p95Ms}});
  const runs=[{runtime:{passes:[pass("main-camera",35,55,2),pass("shadow-map",12,80,3)]},startup:{passes:[pass("main-camera",1,2,10)]}},
    {runtime:{passes:[pass("main-camera",45,65,4)]},background:{passes:[pass("reflection",10,45,2)]}}];
  const summary=summarizeRuns(runs.map(renderAttribution=>({scenario:"steady-night",status:"ok",rendererKind:"hardware-indicated",
    performance:{renderAttribution}})))["steady-night"].byRenderer["hardware-indicated"].renderPasses;
  assert.equal(summary.runtime[0].pass,"shadow-map");
  assert.equal(summary.runtime[0].runsWithSamples,1);
  assert.equal(summary.runtime[0].callsPerSample.median,12);
  assert.equal(summary.runtime[1].cpuExclusiveP95Ms.median,3);
  assert.equal(summary.startup[0].cpuExclusiveP95Ms.median,10);
  assert.equal(summary.background[0].pass,"reflection");
});

test("benchmarks explicit device quality without changing legacy defaults",()=>{
  const low=parseOptions(["--quality=low","--scenarios=startup-cold"]);
  assert.equal(low.quality,"low");
  assert.equal(parseOptions(["--scenarios=startup-cold"]).quality,undefined);
  assert.throws(()=>parseOptions(["--quality=ultra"]),/--quality=auto/);
});
