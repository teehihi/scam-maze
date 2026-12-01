import { describe, expect, it } from "vitest";
import { SaigonTrafficManager } from "../testbus/openworld/traffic";
import { BusCircuit, BUS06_ROUTE_EDGES } from "../testbus/openworld/traffic/busCircuit";
import { sampleEdge, sampleTurn } from "../testbus/openworld/traffic/roadGraph";
import { extendTrafficGraph } from "./cityTraffic";
import { buildCitySurface } from "./citySurface";
import { generateCity } from "./cityGen";
import { isLttSurveyTailAsphalt } from "./cityLttSouthSeam";

describe("generated connection beside the protected Lý Thái Tổ Bus 06 tail",()=>{
  it("uses the native carriageways up to Pasteur without moving the bus route or its stops",()=>{
    const parking = [{x0:3.845,x1:5.375,z0:66.26,z1:71.06}];
    const shopFront = Array.from({length:7},(_,i)=>({x0:5.55,x1:14.53,z0:66+i*4.6,z1:70.6+i*4.6}));
    const city=generateCity(undefined,{realWorld:true,urbanStandardization:true,protectedSolidRects:shopFront});
    const surface=buildCitySurface(city,{coreAttached:true,protectedSolids:shopFront});
    const manager=new SaigonTrafficManager(),graph=manager.graph;
    const native = graph.turns.get("LTT_S_SB__LTT_S_NB");
    const ext=extendTrafficGraph(graph,city,{near:{x:0,z:-60},hasAsphalt:surface.onSurface,
      hasSidewalk:(x,z)=>surface.onSurface(x,z,"sidewalk")});
    const seam=ext.bus06Connector!;
    expect(seam.surveyTailAligned).toBe(true);
    expect(graph.turns.get("LTT_S_SB__LTT_S_NB")).toBe(native);
    expect(graph.turns.has(`${seam.cityEdgeIds[1]}__${seam.cityEdgeIds[0]}`)).toBe(false);
    const rebuilt=new BusCircuit(graph);
    expect(rebuilt.segments.filter(s=>s.kind==="edge").map(s=>s.id)).toEqual([...BUS06_ROUTE_EDGES]);
    expect(rebuilt.segments.map(s=>s.id)).toEqual(manager.busCircuit.segments.map(s=>s.id));
    expect(rebuilt.busStops).toEqual(manager.busCircuit.busStops);

    const ids=[...seam.edgeIds,...seam.cityEdgeIds];
    const paved=(x:number,z:number)=>isLttSurveyTailAsphalt(x,z)||surface.onSurface(x,z);
    const checkBody=(p:ReturnType<typeof sampleEdge>)=>{
      for(const side of [-.98,.98])for(const s of [-2.2,2.2]){
        const x=p.x+p.rx*side+p.tx*s,z=p.z+p.rz*side+p.tz*s;
        if(z>=46){
          expect(paved(x,z),`No asphalt at ${x}, ${z}`).toBe(true);
          if(z<97)expect(Math.abs(x+6.4)).toBeGreaterThan(.4);
          expect([...parking,...shopFront].some(r=>x>=r.x0&&x<=r.x1&&z>=r.z0&&z<=r.z1)).toBe(false);
        }
      }
    };
    for(const id of ids){
      const edge=graph.edges.get(id)!;
      expect(edge.carLaneOffsets).toEqual([0]);
      for(let i=0;i<=40;i++)checkBody(sampleEdge(edge,edge.length*i/40));
    }
    for(const turn of graph.turns.values())if(ids.includes(turn.fromEdgeId)||ids.includes(turn.toEdgeId)){
      for(let i=0;i<=40;i++)checkBody(sampleTurn(turn,turn.length*i/40));
    }
  },15000);
});
