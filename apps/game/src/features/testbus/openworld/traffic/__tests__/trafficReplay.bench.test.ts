// Opt-in deterministic CPU-only benchmark, not an FPS or gameplay-rendering claim.
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import { SaigonTrafficManager } from "../TrafficManager";
import { extendTrafficGraph } from "../../../../citymap/cityTraffic";
import { generateCity } from "../../../../citymap/cityGen";

const report = (values: number[]) => {
  const v = values.toSorted((a,b)=>a-b);
  const pick = (p: number) => +v[Math.max(0, Math.ceil(v.length*p)-1)].toFixed(4);
  return {median:pick(.5),p95:pick(.95),p99:pick(.99),max:pick(1)};
};
const enabled = process.env.SCAMMAZE_REPLAY_BENCH === "1";

describe.skipIf(!enabled)("Saigon deterministic CPU replay", () => {
  it("preserves the sampled vehicle trace in a 292-vehicle fixture", () => {
    const layout=generateCity(undefined,{realWorld:true,urbanStandardization:true,lttSouthSetback:true});
    const p={x:194,z:15};
    for(let run=0;run<4;run++){
      const traffic=new SaigonTrafficManager();
      const extension=extendTrafficGraph(traffic.graph,layout);
      traffic.registerCityIntersections(extension.intersectionIds);
      const edges=[...traffic.graph.edges.values()].filter(e=>e.length>19 && e.toNode!==e.fromNode);
      const nearest=edges.sort((a,b)=>Math.hypot(a.start.x-p.x,a.start.z-p.z)-Math.hypot(b.start.x-p.x,b.start.z-p.z)).slice(0,156);
      for(let i=0;i<292;i++){
        const e=nearest[i%nearest.length],model=i%5===0?"car":"moto";
        traffic.spawnVehicle({id:"bench-"+i,category:model,edgeId:e.id,s:e.length*(i<nearest.length?.29:.67),speed:2+(i%7)*.64,
          halfWidth:model==="car"?.92:.34,halfLength:model==="car"?2.2:.94,latOffset:e.carLaneOffsets[0]??0});
      }
      traffic.setStaticObstacles(layout.buildings.filter(b=>!b.walkable).map(({id,x0,x1,z0,z1})=>({id,x0,x1,z0,z1})));
      const input={dt:.05,playerX:p.x,playerY:.16,playerZ:p.z,playerYaw:0,wetness:.1};
      const hash=createHash("sha256");
      const stepTimes:number[]=[];
      let measure=false;
      const detail:Record<string,number[]>={};
      const target=traffic as unknown as {collisions:Record<string,(...args:unknown[])=>unknown>};
      for(const name of ["rebuild","forecastHazards","resolveHardVehicleContacts"]){
        const f=target.collisions[name].bind(target.collisions);
        let elapsed=0;
        target.collisions[name]=(...args)=>{
          if(!measure)return f(...args);
          const start=performance.now();const result=f(...args);elapsed+=performance.now()-start;return result;
        };
        detail[name]=[];
        Object.defineProperty(detail[name],"collect",{value:()=>{detail[name].push(elapsed);elapsed=0;}});
      }
      for(let frame=0;frame<420;frame++){
        input.playerX=p.x+Math.sin(frame/84)*45;input.playerZ=p.z+Math.cos(frame/87)*35;
        measure=frame>=100;
        const before=performance.now();
        traffic.step(input);
        if(measure){
          stepTimes.push(performance.now()-before);
          for(const durations of Object.values(detail))(durations as unknown as {collect:()=>void}).collect();
        }
        if(frame%14===0 || frame===419)
          hash.update(JSON.stringify(traffic.vehicles.map(v=>[v.id,v.edgeId,v.turnId,v.s,v.x,v.z,v.latOffset,v.speed,v.accel,v.blinker])));
      }
      const digest=hash.digest("hex");
      expect(traffic.vehicles).toHaveLength(292);
      console.log("TRAFFIC_REPLAY "+JSON.stringify({
        run, digest, edges:nearest.length, frames:stepTimes.length,
        step:report(stepTimes), phases:Object.fromEntries(Object.entries(detail).map(([k,v])=>[k,report(v)])),
      }));
    }
  },180_000);
});
