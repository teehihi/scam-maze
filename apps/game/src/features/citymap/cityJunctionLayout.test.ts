import { describe, expect, it } from "vitest";
import type { City, CityStreet } from "./cityGen";
import { SaigonTrafficManager } from "../testbus/openworld/traffic";
import { extendTrafficGraph } from "./cityTraffic";
import { auditGeneratedTraffic } from "./cityTrafficAudit";
import { buildApproachZebra, intersectRoadCenterlines, planJunctionApproach, roadSegmentGapFromRect } from "./cityJunctionLayout";

type Pt = [number,number];
const street=(id:string,a:Pt,b:Pt,widthM=7.2): CityStreet=>({id,name:id,points:[a,b],widthM,klass:"street"});
const makeCity=(streets:CityStreet[])=>({streets}) as City;
const origin:Pt=[660,180];
const line=(id:string,d:Pt)=>street(id,origin,[origin[0]+d[0],origin[1]+d[1]]);
const ns={tx:0,tz:1,widthM:12.8,sidewalkM:1.6};
const ew={tx:1,tz:0,widthM:7.2,sidewalkM:1.6};

describe("generated junction geometry",()=>{
  it("finds intersections using true headings and tests diagonal protected strips",()=>{
    expect(intersectRoadCenterlines({x:0,z:0},{x:10,z:10},{x:0,z:10},{x:10,z:0})).toEqual({x:5,z:5});
    const bounds={x0:4,z0:4,x1:6,z1:6};
    expect(roadSegmentGapFromRect({x:0,z:0},{x:10,z:10},bounds)).toBe(0);
    expect(roadSegmentGapFromRect({x:0,z:8},{x:4,z:8},bounds)).toBe(2);
  });

  it("reserves a stop before the actual stripe and rejects missing asphalt or a blocked landing",()=>{
    const plan=planJunctionApproach(ew,[ns]);
    const hasAsphalt=(x:number,z:number)=>x>=6.4&&Math.abs(z)<3.6;
    const hasSidewalk=(x:number,z:number)=>x>=6.4&&Math.abs(z)>=3.6&&Math.abs(z)<=5.2;
    const zebra=buildApproachZebra({x:0,z:0},ew,1,plan.crosswalkOffset,plan.halfWidth,hasAsphalt,hasSidewalk,plan.stopOffset)!;
    expect(zebra).toBeDefined();
    expect(zebra.a.z).toBeCloseTo(-4.4);
    expect(zebra.b.z).toBeCloseTo(4.4);
    expect(zebra.a.x+zebra.halfWidth).toBeLessThan(plan.stopOffset-.3);
    expect(buildApproachZebra({x:0,z:0},ew,1,plan.crosswalkOffset,plan.halfWidth,
      (x,z)=>hasAsphalt(x,z)&&Math.abs(z)>.6,hasSidewalk,plan.stopOffset)).toBeNull();
    expect(buildApproachZebra({x:0,z:0},ew,1,plan.crosswalkOffset,plan.halfWidth,
      hasAsphalt,(x,z)=>hasSidewalk(x,z)&&z>0,plan.stopOffset)).toBeNull();
  });

  it("builds a true Y from three diagonally oriented street ends, and routes a car between branches",()=>{
    const manager=new SaigonTrafficManager();
    const city=makeCity([line("west",[-100,0]),line("northeast",[60,-100]),line("southeast",[60,100])]);
    const extension=extendTrafficGraph(manager.graph,city);
    const graph=manager.graph;
    const inter=[...graph.intersections.values()].find(j=>Math.hypot(j.center.x-origin[0],j.center.z-origin[1])<.1)!;
    expect(inter.name).toContain("chữ Y");
    expect(inter.signalized).toBe(false);
    expect(inter.turnIds).toHaveLength(6);
    expect(inter.crosswalkIds).toHaveLength(3);
    manager.registerCityIntersections(extension.intersectionIds);
    const turn=graph.turns.get(inter.turnIds.find(id=>graph.edges.get(graph.turns.get(id)!.fromEdgeId)!.streetName==="west")!)!;
    const edge=graph.edges.get(turn.fromEdgeId)!;
    expect(edge.carLaneOffsets).toEqual([0]);
    const vehicle=manager.spawnVehicle({id:"y-fork-car",edgeId:edge.id,category:"car",laneIndex:1,
      s:edge.length-14,speed:4,halfWidth:.92,halfLength:2.2});
    vehicle.nextTurnId=turn.id;
    expect(vehicle.laneIndex).toBe(0);
    let traversed=false;
    for (let i=0;i<900;i++) {
      manager.step({dt:1/60,wetness:0,playerX:origin[0]+1,playerY:2,playerZ:origin[1]+1,playerYaw:0});
      expect(Number.isFinite(vehicle.x) && Number.isFinite(vehicle.z)).toBe(true);
      if (vehicle.edgeId===turn.toEdgeId) { traversed=true; break; }
    }
    expect(traversed).toBe(true);
    expect(auditGeneratedTraffic(graph,extension).issues).toEqual([]);
  });

  it("samples and pulls a boulevard turnaround back onto asphalt without inventing a new road",()=>{
    const avenue={...street("avenue",[560,220],[760,220],21.2),klass:"avenue" as const};
    const city=makeCity([avenue]);
    const hasAsphalt=(x:number,z:number)=>x>=560 && x<=760 && Math.abs(z-220)<10.6;
    const prior=new SaigonTrafficManager();
    const legacy=extendTrafficGraph(prior.graph,city);
    expect(auditGeneratedTraffic(prior.graph,legacy,{hasAsphalt}).issues.filter(i=>i.kind==="turn-off-asphalt"))
      .toHaveLength(2);
    const current=new SaigonTrafficManager();
    const extension=extendTrafficGraph(current.graph,city,{hasAsphalt});
    expect(extension.edgeIds).toEqual(legacy.edgeIds);
    expect(auditGeneratedTraffic(current.graph,extension,{hasAsphalt}).issues).toEqual([]);
  });

  it("keeps a narrow X yield-controlled but phases a major X without same-phase movement conflicts",()=>{
    const manager=new SaigonTrafficManager();
    const main=street("main",[540,180],[780,180],12.8);
    const other=street("cross",[660,60],[660,300]);
    const extension=extendTrafficGraph(manager.graph,makeCity([main,other]));
    manager.registerCityIntersections(extension.intersectionIds);
    const active=extension.signalizedIntersectionIds;
    expect(active).toHaveLength(1);
    for (let t=0;t<100;t+=.4) {
      manager.signals.update(t);
      const ns=manager.signals.getAxisState(active[0],"ns").lamp;
      const ew=manager.signals.getAxisState(active[0],"ew").lamp;
      expect(ns==="green" && ew==="green").toBe(false);
    }
    const narrow=new SaigonTrafficManager();
    const allNarrow=extendTrafficGraph(narrow.graph,makeCity([{...main,widthM:7.2},other]));
    expect(allNarrow.signalizedIntersectionIds).toHaveLength(0);
  });
});
