import { describe, expect, it, vi } from "vitest";
import { SaigonTrafficManager } from "../TrafficManager";
import { sampleEdge, trafficStopLineInset } from "../roadGraph";
import { resolveCircleVsOBB, vehicleToOBB } from "../collisionSystem";
import type { RoadEdge, TurnArc, VehicleAgent } from "../types";
import { generateCity } from "../../../../citymap/cityGen";
import { extendTrafficGraph } from "../../../../citymap/cityTraffic";
import { buildCitySurface } from "../../../../citymap/citySurface";

const CITY = generateCity(undefined, { realWorld: true });
const SURFACE = buildCitySurface(CITY, { coreAttached: true });

function world(generated = false) {
  const traffic=new SaigonTrafficManager();
  vi.spyOn(traffic.pedestrians,"update").mockReturnValue([]);
  const extension = generated ? extendTrafficGraph(traffic.graph, CITY, { hasAsphalt: SURFACE.onSurface }) : null;
  if (extension) traffic.registerCityIntersections(extension.intersectionIds);
  const edges = extension ? extension.edgeIds.map(id => traffic.graph.edges.get(id)!) : [...traffic.graph.edges.values()];
  const edge=edges.find(e=>e.length>(generated?30:55) && (generated || e.carLaneOffsets.length===2) &&
     traffic.graph.intersections.get(e.toNode)?.signalized &&
     e.outgoingTurns.some(id=>traffic.graph.turns.get(id)?.kind==="straight" &&
       (!generated || (traffic.graph.turns.get(id)?.crosswalks.length ?? 0) > 0)))!;
  const lineS = edge.length - trafficStopLineInset(edge);
  const turn=edge.outgoingTurns.map(id=>traffic.graph.turns.get(id)!).find(t=>t.kind==="straight" && (!generated || t.crosswalks.length>0))!;
  let lamp: "red"|"amber"|"green"="green";
  const old=traffic.signals.getAxisState.bind(traffic.signals);
  vi.spyOn(traffic.signals,"getAxisState").mockImplementation((id,axis)=>{
    const state=old(id,axis);
    return id===edge.toNode && axis===edge.axis ? {...state,lamp} : state;
  });
  return {traffic,edge,turn,lineS,phase:(next:typeof lamp)=>{lamp=next;}};
}

const size=(category:"car"|"moto")=>category==="car"?{halfLength:2.2,halfWidth:.92}:{halfLength:.95,halfWidth:.38};
const gone=(v:VehicleAgent,e:RoadEdge)=>v.onTurn||v.edgeId!==e.id;
const forced=(t:TurnArc,v:VehicleAgent)=>{v.nextTurnId=t.id;v.laneChangeCooldown=0;v.hornCooldown=0;return v;};
const signalStep=(t:SaigonTrafficManager,e:RoadEdge,n:number,extras:Partial<Parameters<SaigonTrafficManager["step"]>[0]>={})=>{
  const p=sampleEdge(e,e.length-27,-9);
  for(let i=0;i<n;i++)t.step({dt:.05,playerX:p.x,playerY:4,playerZ:p.z,playerYaw:0,wetness:0,...extras});
};

describe("green filtering, safe overtaking and red clearance",()=>{
  it.each(["moto","car"] as const)("never lets the %s bumper enter on red even after a hard wet step",category=>{
    const {traffic,edge,turn,lineS,phase}=world(true);phase("red");
    const dim=size(category),s=lineS-dim.halfLength-.19;
    const v=forced(turn,traffic.spawnVehicle({id:category,category,edgeId:edge.id,s,laneIndex:0,latOffset:0,speed:10,...dim}));
    // A previously optimistic amber decision cannot grant red entry from behind the line.
    v.committedJunctionId=edge.toNode;
    signalStep(traffic,edge,2,{wetness:1});
    expect(v.s+v.halfLength).toBeLessThan(lineS);
    expect(gone(v,edge)).toBe(false);
    expect(traffic.intersections.getActiveCount(edge.toNode)).toBe(0);
    phase("green");signalStep(traffic,edge,75);
    expect(gone(v,edge)).toBe(true);
  });

  it.each(["moto","car"] as const)("clears the junction when the %s bumper crossed just before red",category=>{
    const {traffic,edge,turn,lineS,phase}=world(true);
    const dim=size(category),s=lineS-dim.halfLength-.06;
    const v=forced(turn,traffic.spawnVehicle({id:category,category,edgeId:edge.id,s,laneIndex:0,latOffset:0,speed:3,...dim}));
    signalStep(traffic,edge,1);
    expect(v.s+v.halfLength).toBeGreaterThan(lineS);
    expect(v.onTurn).toBe(false);
    phase("red");
    let advanced=false;
    for(let i=0;i<125&&!advanced;i++){
      signalStep(traffic,edge,1);
      advanced=v.edgeId===turn.toEdgeId;
    }
    expect(advanced).toBe(true);
    expect(traffic.intersections.getActiveCount(edge.toNode)).toBe(0);
  });

  it("holds an already committed rider for a pedestrian still crossing",()=>{
    const {traffic,edge,turn,lineS}=world(true);
    const dim=size("moto"),start=lineS-dim.halfLength-.06;
    const v=forced(turn,traffic.spawnVehicle({id:"rider",category:"moto",edgeId:edge.id,s:start,latOffset:0,speed:4,...dim}));
    signalStep(traffic,edge,1);
    const s=v.s;
    expect(s+v.halfLength).toBeGreaterThan(lineS);
    v.speed=0;
    const k=turn.crosswalks[0];
    expect(k).toBeDefined();
    const p=sampleEdge(edge,edge.length+.2,0);
    signalStep(traffic,edge,40,{extraPedestrians:[{id:"crossing-pedestrian",x:p.x,z:p.z,vx:0,vz:0,radius:.35,inCrosswalkId:k}]});
    expect(v.s).toBeCloseTo(s,4);expect(gone(v,edge)).toBe(false);
  });

  it("keeps a green approach behind the paint when its destination lane cannot fit a car",()=>{
    const {traffic,edge,turn,lineS}=world(true);
    const dim=size("car"),s=lineS-dim.halfLength-.4;
    const ego=forced(turn,traffic.spawnVehicle({id:"queued-approach",category:"car",edgeId:edge.id,
      s,laneIndex:0,speed:0,...dim}));
    const next=traffic.graph.edges.get(turn.toEdgeId)!;
    const leader=traffic.spawnVehicle({id:"outgoing-queue",category:"car",edgeId:next.id,
      s:2.7,laneIndex:0, speed:0,...dim});
    ego.waitTime=25;  // A full exit must not be ignored after the ordinary courtesy timeout.
    const blocked=traffic.intersections.evaluateEntry(ego,turn,.4,1,traffic.vehicles,[]);
    expect(blocked.reason).toBe("box_full");
    expect(blocked.allowed).toBe(false);
    leader.s+=12;
    expect(traffic.intersections.evaluateEntry(ego,turn,.4,1,traffic.vehicles,[]).allowed).toBe(true);
  });

  it("a motorcycle goes around the grounded player as soon as it has green and side room",()=>{
    const {traffic,edge,turn,phase}=world();
    const s=edge.length-28;
    const v=forced(turn,traffic.spawnVehicle({id:"moto",category:"moto",edgeId:edge.id,s,latOffset:0,speed:0,...size("moto")}));
    const blocker=sampleEdge(edge,s+6,0);
    phase("green");
    let clearance=0,passed=false;
    for(let i=0;i<115&&!passed;i++){
      signalStep(traffic,edge,1,{playerX:blocker.x,playerY:0,playerZ:blocker.z});
      expect(resolveCircleVsOBB(blocker.x,blocker.z,.26,vehicleToOBB(v)).hit).toBe(false);
      clearance=Math.max(clearance,Math.abs(v.latOffset));
      passed=v.s>s+7||gone(v,edge);
    }
    expect(passed).toBe(true);
    expect(clearance).toBeGreaterThan(.80);
  });

  it.each([false,true])("a car honks and passes only if the other lane is clear (blocked=%s)",blocked=>{
    const {traffic,edge,turn}=world(),horn=vi.spyOn(traffic.audio,"playHorn").mockReturnValue(undefined);
    const s=edge.length-34;
    const lan=0, ego=forced(turn,traffic.spawnVehicle({id:"driver",category:"car",edgeId:edge.id,s,laneIndex:lan,speed:0,...size("car")}));
    const block=sampleEdge(edge,s+4,edge.carLaneOffsets[lan]);
    if(blocked){
      const footprint=sampleEdge(edge,s+7,edge.carLaneOffsets[1]);
      traffic.setStaticObstacles([{id:"parked",x0:footprint.x-.85,x1:footprint.x+.85,z0:footprint.z-2.2,z1:footprint.z+2.2}]);
    }
    signalStep(traffic,edge,170,{playerX:block.x,playerY:0,playerZ:block.z});
    expect(horn).toHaveBeenCalled();
    if(blocked) {
      expect(ego.s).toBeLessThan(s+4);
      expect(ego.laneIndex).toBe(lan);
    } else {
      expect(ego.s).toBeGreaterThan(s+4);
      expect(ego.laneIndex).toBe(1);
    }
  });
});
