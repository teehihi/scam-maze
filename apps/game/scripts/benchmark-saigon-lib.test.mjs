import { strict as assert } from "node:assert";
import { test } from "node:test";
import { parseOptions,rendererKind,resourceGrowth,summarizeRuns } from "./benchmark-saigon-lib.mjs";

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
