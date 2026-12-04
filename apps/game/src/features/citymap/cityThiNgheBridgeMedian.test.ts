import { expect, it } from "vitest";
import { SaigonRoadGraph } from "../testbus/openworld/traffic/roadGraph";
import { buildSaigonLayout } from "./cityLayoutData";
import { buildCityMesh } from "./cityMesh";
import { buildCitySurface } from "./citySurface";
import { planThiNgheBridgeMedian, THI_NGHE_DECK, THI_NGHE_MEDIAN } from "./cityThiNgheBridge";
import { extendTrafficGraph } from "./cityTraffic";

it("uses the bridge's center reserve without clipping vehicles, turns or sidewalks",()=>{
  const city=buildSaigonLayout([]);
  const land=buildCitySurface(city,{coreAttached:true});
  const {x0,x1,z0,z1}=THI_NGHE_MEDIAN;
  expect(planThiNgheBridgeMedian(city)).toEqual(THI_NGHE_MEDIAN);
  expect([z0,z1]).toEqual([THI_NGHE_DECK.z0,THI_NGHE_DECK.z1]);
  expect(planThiNgheBridgeMedian({...city,decks:[]})).toBeUndefined();
  const imaginary={id:"test-bridge-crossing",name:"Test",klass:"street" as const,widthM:12,
    points:[[544,-300],[575,-300]] as [number,number][]};
  expect(planThiNgheBridgeMedian({...city,streets:[...city.streets,imaginary]})).toBeUndefined();
  const mesh=buildCityMesh(city,{surface:land,generatedProps:[]});
  expect(mesh.medianSolids).toContainEqual(THI_NGHE_MEDIAN);
  expect(mesh.kerbs.filter(p=>p.x===560 && p.z>=z0 && p.z<=z1)).toHaveLength(7);
  const graph=new SaigonRoadGraph();
  extendTrafficGraph(graph,city,{hasAsphalt:land.onSurface,hasSidewalk:(x,z)=>land.onSurface(x,z,"sidewalk")});
  const hits=(x:number,z:number,r:number)=>x+r>x0 && x-r<x1 && z+r>z0 && z-r<z1;
  const bridgeEdges=[...graph.edges.values()].filter(edge=>edge.streetName==="Cầu Thị Nghè");
  expect(bridgeEdges.length).toBeGreaterThan(0);
  let drivesAcross=false;
  for(const edge of bridgeEdges) {
    const from=Math.min(edge.start.z,edge.end.z),to=Math.max(edge.start.z,edge.end.z);
    if(to<=z0 || from>=z1)continue;
    drivesAcross=true;
    expect(edge.start.x).toBeCloseTo(edge.end.x,3);
    const lateralX=-Math.sign(edge.end.z-edge.start.z);
    for(const offset of [...edge.carLaneOffsets,0])expect(hits(edge.start.x+offset*lateralX,-300,.98)).toBe(false);
    for(const offset of edge.motoLatRange)expect(hits(edge.start.x+offset*lateralX,-300,.45)).toBe(false);
  }
  expect(drivesAcross).toBe(true);
  for(const turn of graph.turns.values())for(const p of turn.lut){
    // Conservative disc enclosing a 4.4m passenger car, including its orientation.
    if(hits(p.x,p.z,2.42)) throw Error("Divider reaches vehicle turn: "+turn.id);
  }
  for(let z=z0;z<=z1;z+=.25)for(const x of [548.6,571.4])expect(land.onSurface(x,z,"sidewalk")).toBe(true);
},35000);
