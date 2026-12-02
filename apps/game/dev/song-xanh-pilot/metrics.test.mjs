import assert from "node:assert/strict";
import test from "node:test";
import {frameStats} from "./metrics.mjs";
test("rejects unusable timestamps",()=>assert.equal(frameStats([NaN,-2,Infinity,0]),null));
test("reports tail stalls instead of hiding them behind average FPS",()=>{
 assert.deepEqual(frameStats([...Array(95).fill(16.67),...Array(4).fill(40),165]),{
  samples:100,p50:16.67,p95:16.67,p99:40,max:165,over33:5,over50:1,
 });
});
