import assert from "node:assert/strict";
import test from "node:test";
import {createAssetCounters,parseLifecycleOptions,routeExitIssues,summarizeLifecycle} from "./benchmark-saigon-lifecycle-lib.mjs";

test("validates lifecycle mode, hardware, warmup and URL flags",()=>{
  const o=parseLifecycleOptions(["--workload=districts","--base=http://localhost:5189","--quality=high","--headed","--cycles=4","--require-hardware","--gc"]);
  assert.equal(o.base,"http://localhost:5189/"); assert.equal(o.warmupCycles,1); assert.equal(o.gc,true);
  assert.equal(parseLifecycleOptions(["--cycles=1"]).warmupCycles,0);
  for(const args of [["--base=localhost:5189"],["--software","--require-hardware"],["--cycles=0"],
    ["--cycles=2","--warmup-cycles=2"],["--cycles=2","--cycles=3"],["--workload=invalid"],["--headed=true"]])assert.throws(()=>parseLifecycleOptions(args));
});
test("asset accounting is cumulative, deduplicated and reports cancellation separately",()=>{
  const c=createAssetCounters(url=>url.endsWith(".glb"));
  const get=(id,url)=>c.requested({requestId:id,request:{url}});
  get("a","other");get("b","new.glb");get("b","new.glb");get("c","cached.glb");get("d","canceled.glb");get("e","failed.glb");
  c.response({requestId:"c",response:{fromServiceWorker:true}});
  c.finished({requestId:"b",encodedDataLength:123});c.finished({requestId:"c",encodedDataLength:0});
  c.failed({requestId:"d",canceled:true});c.failed({requestId:"e",canceled:false});
  assert.deepEqual(c.snapshot(),{started:4,completed:2,failed:1,cancelled:1,cacheHits:1,encodedBytes:123,peakInFlight:4,inFlight:0});
});
test("matching keeps warmup, heartbeat, quality and GC policy out of the wrong group",()=>{
  const row=(cycle,bytes,point="menu",memoryPolicy="natural",qualitySignature="same")=>({cycle,point,memoryPolicy,browser:{qualitySignature},heap:{usedSize:bytes}});
  const report=summarizeLifecycle([row(1,999),row(2,100),row(2,512,"heartbeat"),row(2,95,"menu","after-forced-gc"),
    row(3,104),row(3,120,"menu","natural","other"),row(4,120),row(5,126)],1);
  assert.equal(report.observedHighWater.heapUsedBytes.highWater,999);
  assert.equal(report.matched.length,3);
  const result=report.matched.find(g=>g.memoryPolicy==="natural"&&g.qualitySignature==="same");
  assert.deepEqual(result.metrics.heapUsedBytes,{samples:4,first:100,last:126,delta:26,highWater:126,headMedian:102,tailMedian:123,tailMinusHead:21});
  assert.equal(result.metrics.geometryCount,null);
});
test("menu invariants reject retained world/engine references and owned layout workers",()=>{
  assert.deepEqual(routeExitIssues({browser:{path:"/",engineHandle:false,worldHandle:false},workers:{live:3,layoutLive:0}}),[]);
  assert.equal(routeExitIssues({browser:{path:"/saigon",engineHandle:true,worldHandle:true},workers:{layoutLive:1}}).length,4);
});
