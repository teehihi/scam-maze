import { writeFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { createSaigonMinimapMap } from "../chapter1/hud/saigonMinimapMap";
import { SaigonRoadGraph } from "../testbus/openworld/traffic/roadGraph";
import { BUS06_ROUTE_EDGES } from "../testbus/openworld/traffic/busCircuit";
import { generateCity, type City } from "./cityGen";
import { buildCitySurface } from "./citySurface";
import { extendTrafficGraph } from "./cityTraffic";
import { NGUYEN_HUE_NORTH_WALK, NGUYEN_HUE_SOUTH_WALK, planShortPedestrianLinks, THI_NGHE_WEST_WALK } from "./cityShortPedestrianLinks";

const options={
  realWorld:true,apartmentClearance:true,reserveVinfastShowroom:true,urbanStandardization:true,lttSouthSetback:true,
  waterfrontPilot:true,lttPerimeterLink:true,thiNgheBridgeCleanup:true,thiNgheSouthCollector:true,thiNgheNorthCollector:true,
} as const;
const ids=[NGUYEN_HUE_NORTH_WALK,NGUYEN_HUE_SOUTH_WALK,THI_NGHE_WEST_WALK] as const;
const samplePoints={ [NGUYEN_HUE_NORTH_WALK]:[468,-139.5], [NGUYEN_HUE_SOUTH_WALK]:[454,60.65], [THI_NGHE_WEST_WALK]:[236,-279] } as const;
const probes=[[452,-140],[452,60],[209.97328854826216,-275]] as const;
const isInside=(r:{x0:number;x1:number;z0:number;z1:number},x:number,z:number,d=0)=>
  x>=r.x0-d && x<=r.x1+d && z>=r.z0-d && z<=r.z1+d;
const contains=(poly:readonly(readonly[number,number])[],x:number,z:number)=>
  poly.reduce((inside,[a,b],i)=>{
    const [u,v]=poly[(i+1)%poly.length];
    return (b>z)!==(v>z)&&x<(u-a)*(z-b)/(v-b)+a?!inside:inside;
  },false);

describe("measured local public footways",()=>{
  let before:City, live:City, oldSurface:ReturnType<typeof buildCitySurface>, surface:ReturnType<typeof buildCitySurface>;
  beforeAll(()=>{
    before=generateCity(undefined,options);
    live=generateCity(undefined,{...options,shortPedestrianLinks:true});
    oldSurface=buildCitySurface(before);surface=buildCitySurface(live);
  },50_000);

  it("joins the actual surveyed endpoints by default and preserves all lots, POIs, water and deck",()=>{
    expect(live.buildings).toEqual(before.buildings);
    expect(live.pois).toEqual(before.pois);
    expect(live.water).toEqual(before.water);
    expect(live.decks).toEqual(before.decks);
    const links=live.streets.filter(s=>s.pedestrianOnly);
    expect(links.map(s=>s.id)).toEqual(ids);
    expect(live.streets.filter(s=>!s.pedestrianOnly)).toEqual(before.streets);
    for(const id of ids){
      expect(live.urbanRoadPlan?.ends.filter(e=>e.streetId===id).map(e=>e.kind)).toEqual(["pedestrian-handoff","pedestrian-handoff"]);
    }
    const status=(city:City,id:string)=>city.urbanRoadPlan!.ends.filter(e=>e.streetId===id).map(e=>e.kind);
    expect(status(before,"st-x-452")).toEqual(["unresolved","unresolved"]);
    expect(status(live,"st-x-452")).toEqual(["pedestrian-handoff","pedestrian-handoff"]);
    expect(status(live,"hem-v-210--210-35")).toEqual(["pedestrian-handoff","junction"]);
    for(const id of ["hem-v-691--210-49","hem-h-433--394-53","hem-h-634--363-54"]){
      expect(status(live,id)).toEqual(status(before,id)); // no false crossing at the canal or through lots
    }
  });

  it("gives Map M the exact same game footways without adding asphalt or changing the car or Bus 06 network",()=>{
    const beforeMap=createSaigonMinimapMap(before,oldSurface,[]);
    const afterMap=createSaigonMinimapMap(live,surface,[]);
    const solids=live.buildings.filter(b=>!b.walkable);
    const snapshots:{route:string;x:number;z:number}[]=[];
    for(const id of ids){
      const [x,z]=samplePoints[id];
      expect(oldSurface.onSurface(x,z,"sidewalk")).toBe(false);
      expect(surface.onSurface(x,z,"sidewalk")).toBe(true);
      expect(surface.onSurface(x,z)).toBe(false);
      expect([...beforeMap.neighborhood(x,z,5).sidewalk].some(poly=>contains(poly,x,z))).toBe(false);
      expect([...afterMap.neighborhood(x,z,5).sidewalk].some(poly=>contains(poly,x,z))).toBe(true);
      const s=live.streets.find(r=>r.id===id)!;
      expect(afterMap.findRenderedStreet?.({x,z})).toBe(s.name);
      for(const [[ax,az],[bx,bz]] of s.points.slice(1).map((b,i)=>[s.points[i],b] as const)){
        const dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz),n=Math.ceil(len/.15);
        for(let i=0;i<=n;i++)for(const off of [-.55,0,.55]){
          const x=ax+dx*i/n-dz/len*off,z=az+dz*i/n+dx/len*off;
          expect(surface.onSurface(x,z) || surface.onSurface(x,z,"sidewalk"),`actual walk ${id} (${x},${z})`).toBe(true);
          expect([...solids,...live.water].some(r=>isInside(r,x,z,.26))).toBe(false);
        }
      }
      snapshots.push({route:id,x,z});
    }
    const pavement=(s:typeof surface)=>[...s.tiles].filter(([,t])=>t.asphalt.length).map(([k,t])=>[k,t.asphalt]);
    expect(new Map(pavement(surface) as [string,unknown][])).toEqual(new Map(pavement(oldSurface) as [string,unknown][]));
    const graphFor=(c:City,s:typeof surface)=>{
      const graph=new SaigonRoadGraph();
      const extension=extendTrafficGraph(graph,c,{hasAsphalt:s.onSurface,hasSidewalk:(x,z)=>s.onSurface(x,z,"sidewalk")});
      return {graph,extension};
    };
    const a=graphFor(before,oldSurface),b=graphFor(live,surface);
    expect(b.extension.edgeIds).toEqual(a.extension.edgeIds);
    expect([...b.graph.edges.values()]).toEqual([...a.graph.edges.values()]);
    expect([...b.graph.turns.values()]).toEqual([...a.graph.turns.values()]);
    expect([...b.graph.crosswalks.values()]).toEqual([...a.graph.crosswalks.values()]);
    expect([...b.graph.intersections.values()]).toEqual([...a.graph.intersections.values()]);
    for(const id of BUS06_ROUTE_EDGES)expect(b.graph.edges.get(id)).toEqual(a.graph.edges.get(id));
    expect(surface.audit().missing.filter(s=>ids.some(id=>id===s.streetId))).toEqual([]);
    if(process.env.SCAMMAZE_WALK_LINKS_EXPORT){
      const boxes=probes.map(([x,z],i)=>({x,z,r:i===2?67:25}));
      const exportMap=(m:typeof afterMap)=>boxes.map(({x,z,r})=>{
        const d=m.neighborhood(x,z,r);
        return {road:[...d.road],sidewalk:[...d.sidewalk],water:[...d.water],building:[...d.building]};
      });
      writeFileSync(process.env.SCAMMAZE_WALK_LINKS_EXPORT,JSON.stringify({
        snapshots,boxes,before:exportMap(beforeMap),after:exportMap(afterMap),
        links:live.streets.filter(s=>s.pedestrianOnly),propsRemoved:before.props.length-live.props.length,
      }));
    }
  },45_000);

  it("fails closed per passage when a protected future footprint appears",()=>{
    const base={ ...before,propBounds:({x,z}: { x:number; z:number })=>({x0:x-.2,x1:x+.2,z0:z-.2,z1:z+.2}) };
    const blocker={x0:466,x1:468,z0:-140.4,z1:-139.6};
    const next=planShortPedestrianLinks({ ...base, protectedBounds:[blocker] })!;
    expect(next.streets.filter(s=>s.pedestrianOnly).map(s=>s.id)).toEqual(ids.slice(1));
  });
});
