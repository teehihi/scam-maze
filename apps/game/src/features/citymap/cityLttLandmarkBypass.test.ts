import { expect,it } from "vitest";
import { SaigonRoadGraph } from "../testbus/openworld/traffic/roadGraph";
import { buildSaigonLayout } from "./cityLayoutData";
import { buildCitySurface } from "./citySurface";
import { extendTrafficGraph } from "./cityTraffic";
import { LTT_NORTH_LINK,LTT_NORTH_STUB,LTT_SOUTH_LINK } from "./cityLttLandmarkBypass";
import { BUS06_ROUTE_EDGES } from "../testbus/openworld/traffic/busCircuit";

it("goes around the protected Landmark plaza and connects both Lý Thái Tổ networks",()=>{
  const city=buildSaigonLayout([]);
  const {onSurface}=buildCitySurface(city,{coreAttached:true});
  const graph=new SaigonRoadGraph();
  const original=new Map([...graph.edges]);
  const ext=extendTrafficGraph(graph,city,{hasAsphalt:onSurface,hasSidewalk:(x,z)=>onSurface(x,z,"sidewalk")});
  expect(ext.corridorStreetIds).toEqual(expect.arrayContaining([LTT_NORTH_LINK,LTT_NORTH_STUB,LTT_SOUTH_LINK]));
  const paved=(x:number,z:number)=>onSurface(x,z) ||
    (x>=-12.801&&x<=0&&z>=-312&&z<=-195) ||
    (x>=0&&x<=96&&z>=-312&&z<=-300);
  for(const x of [-98,-82,-60,-45,-19,-17,-13]){
    for(const z of [-311.85,-306,-300.15])expect(paved(x,z),`west pavement ${x}/${z}`).toBe(true);
  }
  expect(onSurface(26,-350)).toBe(false);
  const next=(edgeId:string)=>[...graph.turns.values()].filter(t=>t.fromEdgeId===edgeId).map(t=>t.toEdgeId);
  const visit=(start:string)=>{const queue=[start], seen=new Set(queue);for(let i=0;i<queue.length;i++)for(const id of next(queue[i])){
    if(!seen.has(id)){seen.add(id);queue.push(id);}
  }return seen;};
  const north=[...graph.edges.values()].filter(e=>e.streetName==="Lý Thái Tổ" && Math.min(e.start.z,e.end.z)<-420);
  expect(north.length).toBeGreaterThan(0);
  expect(north.some(e=>visit("LTT_N_NB").has(e.id))).toBe(true);
  expect(north.some(e=>visit(e.id).has("LTT_N_SB"))).toBe(true);
  for(const id of BUS06_ROUTE_EDGES)expect(graph.edges.get(id)).toEqual(original.get(id));
  const turns=[...graph.turns.values()].filter(t=>t.intersectionId==="J_LTT_VH" &&
    (t.fromEdgeId.startsWith("CTY")||t.toEdgeId.startsWith("CTY")));
  expect(turns).toHaveLength(4);
  for(const t of turns)for(const p of t.lut)for(const r of [-.90,0,.90])for(const a of [-2.17,0,2.17]){
    const x=p.x+r*p.rx+a*p.tx,z=p.z+r*p.rz+a*p.tz;
    expect(paved(x,z),`${t.id} swept tire at ${x}/${z}`).toBe(true);
  }
},35000);
