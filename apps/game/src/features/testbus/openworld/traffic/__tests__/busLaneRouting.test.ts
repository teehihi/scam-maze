import { describe, expect, it } from "vitest";
import { BusRouteController, ROUTE } from "../../simulation/transit";
import { SaigonTrafficManager } from "../index";
import { busLaneLayout } from "../busLanePolicy";

const NONE={front:false,rear:false};
const DT=.05;

describe("city bus lane policy",()=>{
  it("warns before pulling to the same origin kerb, dwells, then signals and merges with a rear-gap hold",()=>{
    const mgr=new SaigonTrafficManager();
    const route=new BusRouteController({circuit:mgr.busCircuit});
    const edge=mgr.graph.edges.get("LTT_S_NB")!;
    const lane=busLaneLayout(edge,1.32);
    route.stageAway();
    expect(route.x).toBeCloseTo(edge.start.x+lane.cruise,4);
    route.callBus(8);
    let rightBeforeLaterallyMoving=false;
    let shiftedWithRight=false;
    for(let i=0;i<260&&route.phase==="approaching";i++){
      route.update(DT,NONE,false,12);
      if(route.indicator===1&&Math.abs(route.lat-lane.cruise)<.01)rightBeforeLaterallyMoving=true;
      if(route.indicator===1&&route.lat>lane.cruise+.6)shiftedWithRight=true;
    }
    expect(rightBeforeLaterallyMoving).toBe(true);
    expect(shiftedWithRight).toBe(true);
    expect(route.phase).toBe("boarding");
    expect(route.x).toBeCloseTo(ROUTE.curbX,4);
    expect(route.z).toBeCloseTo(ROUTE.originZ,4);
    expect(route.indicator).toBe(0);
    for(let i=0;i<600;i++)route.update(DT,NONE,false,12,{hold:true});
    expect(route.phase).toBe("boarding");
    expect(route.pay(true)).toBe(true);
    expect(route.depart(true,false)).toBe(true);
    expect(route.indicator).toBe(-1);
    mgr.registerBus06(route.x,route.z,Math.PI);
    mgr.spawnVehicle({id:"rear-gap-car",category:"car",edgeId:edge.id,s:33,speed:10,halfWidth:.92,halfLength:2,
      latOffset:lane.cruise});
    const denied=mgr.planBus06(route.x,route.z,12,{lane:route.laneIntent});
    expect(denied.laneClear).toBe(false);
    for(let i=0;i<32;i++)route.update(DT,NONE,false,denied.speed,{laneClear:denied.laneClear});
    expect(route.phase).toBe("departing");
    expect(route.z).toBeCloseTo(ROUTE.originZ,4);
    expect(route.indicator).toBe(-1);
    let changedWhileSignaling=false;
    for(let i=0;i<120;i++){
      route.update(DT,NONE,false,12,{laneClear:true});
      if(route.indicator===-1&&route.lat<lane.curb-.15)changedWhileSignaling=true;
    }
    expect(route.phase).toBe("driving");
    expect(changedWhileSignaling).toBe(true);
    expect(route.lat).toBeCloseTo(lane.cruise,1);
    expect(route.indicator).toBe(0);
  });

  it("docks at the passenger terminus without moving the authored boarding point",()=>{
    const route=new BusRouteController();
    route.callBus();
    for(let i=0;i<170;i++)route.update(DT,NONE,false,12);
    expect(route.phase).toBe("boarding");
    expect(route.seated(true)).toBe(true);
    let sawSignal=false;
    for(let i=0;i<1800&&route.phase!=="arrived";i++){
      route.update(DT,NONE,false,12);
      if(route.indicator===1&&route.z<-100)sawSignal=true;
    }
    expect(sawSignal).toBe(true);
    expect(route.phase).toBe("arrived");
    expect(route.x).toBeCloseTo(ROUTE.curbX,4);
    expect(route.z).toBeCloseTo(ROUTE.destinationZ,4);
    expect(route.indicator).toBe(0);
    expect(route.doors.rear.target).toBe(1);
  });

  it("defaults ambient cruise to the inner lane and never invents a second lane on a narrow carriageway",()=>{
    const mgr=new SaigonTrafficManager();
    const edge=mgr.graph.edges.get("LTT_S_NB")!;
    const bus=mgr.spawnVehicle({id:"inner",category:"bus",edgeId:edge.id,s:12,laneIndex:1,halfWidth:1.32,halfLength:5.55});
    expect(bus.laneIndex).toBe(0);
    expect(bus.latOffset).toBe(edge.carLaneOffsets[0]);
    edge.carLaneOffsets=[0];edge.width=3.35;
    expect(busLaneLayout(edge,1.32)).toMatchObject({curb:0,cruise:0,multiple:false});
    const narrow=new BusRouteController({circuit:mgr.busCircuit});
    narrow.stageAway();
    narrow.callBus();
    for(let i=0;i<170;i++){
      narrow.update(DT,NONE,false,12,{laneClear:false});
      expect(narrow.lat).toBe(0);
    }
    expect(narrow.phase).toBe("boarding");
    expect(narrow.seated(true)).toBe(true);
    narrow.update(DT,NONE,false,12,{laneClear:false});
    expect(narrow.indicator).toBe(0);
    expect(narrow.phase).toBe("driving");
    expect(narrow.lat).toBe(0);
  });
});
