import { writeFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { createSaigonMinimapMap } from "../chapter1/hud/saigonMinimapMap";
import { findSaigonRoute } from "../chapter1/hud/saigonRoutePlanner";
import { BUS06_ROUTE_EDGES } from "../testbus/openworld/traffic/busCircuit";
import { SaigonRoadGraph } from "../testbus/openworld/traffic/roadGraph";
import { generateCity, cellAt, isWalkable, type City, type CityRect } from "./cityGen";
import { restoreCityLayout } from "./cityLayoutData";
import { buildCitySurface, type CitySurface } from "./citySurface";
import { planThiNgheBridgeCleanup, THI_NGHE_BRIDGE_ID } from "./cityThiNgheBridge";
import { extendTrafficGraph } from "./cityTraffic";

const intersect=(a:CityRect,b:CityRect)=>
  a.x0<b.x1&&a.x1>b.x0&&a.z0<b.z1&&a.z1>b.z0;
const contains=(r:CityRect,x:number,z:number)=>x>r.x0&&x<r.x1&&z>r.z0&&z<r.z1;

describe("Cầu Thị Nghè surveyed canal bridge",()=>{
  let baseline:City, city:City, before:CitySurface, surface:CitySurface;
  beforeAll(()=>{
    const options={
      realWorld:true,apartmentClearance:true,reserveVinfastShowroom:true,urbanStandardization:true,
      lttSouthSetback:true,waterfrontPilot:true,lttPerimeterLink:true,thiNgheSouthCollector:true,
    };
    baseline=generateCity(undefined,options);
    city=generateCity(undefined,{...options,thiNgheBridgeCleanup:true});
    before=buildCitySurface(baseline,{coreAttached:true});
    surface=buildCitySurface(city,{coreAttached:true});
  },30_000);

  it("uses the true canal support and no longer paints warehouse footprints walkable",()=>{
    expect(baseline.decks).toHaveLength(city.decks.length);
    expect(baseline.decks[0].z0).toBe(-340.6);
    expect(city.decks[0]).toEqual({x0:547.8,x1:572.2,z0:-313.6,z1:-286.4});
    const footprint=city.buildings.find(p=>contains(p,560,-338));
    expect(footprint).toBeDefined();
    expect(baseline.decks.some(d=>intersect(d,footprint!))).toBe(true);
    expect(city.decks.some(d=>city.buildings.some(b=>!b.walkable&&intersect(d,b)))).toBe(false);
    expect(cellAt(baseline,560,-338)).toBe(0);
    expect(isWalkable(baseline,560,-338)).toBe(true);
    expect(cellAt(city,560,-338)).toBe(1);
    expect(isWalkable(city,560,-338)).toBe(false);
    expect(city.buildings).toEqual(baseline.buildings);
    expect(city.props).toEqual(baseline.props);
    expect(city.pois).toEqual(baseline.pois);
    expect(city.anchors).toEqual(baseline.anchors);
    expect(city.apartmentClearance).toEqual(baseline.apartmentClearance);
    expect(city.water).toEqual(baseline.water);
  });

  it("supports both already-rendered sidewalks across the complete canal without opening adjacent water",()=>{
    for(const x of [548.6,571.4]) {
      expect(before.onSurface(x,-300,"sidewalk")).toBe(true);
      expect(cellAt(baseline,x,-300)).toBe(2);
      for(let z=-313;z<=-287;z+=.25) {
        expect(surface.onSurface(x,z,"sidewalk")).toBe(true);
        expect(cellAt(city,x,z)).toBe(0);
        expect(isWalkable(city,x,z)).toBe(true);
      }
    }
    for(const x of [547.2,572.8,575]) {
      expect(surface.onSurface(x,-300)).toBe(false);
      expect(surface.onSurface(x,-300,"sidewalk")).toBe(false);
      expect(cellAt(city,x,-300)).toBe(2);
      expect(isWalkable(city,x,-300)).toBe(false);
    }
  });

  it("closes only the existing north terminus with walkable curb pavement, not a road through lots",()=>{
    const end=(layout:City)=>layout.urbanRoadPlan?.ends.find(e=>e.streetId===THI_NGHE_BRIDGE_ID&&e.end==="start");
    expect(end(baseline)).toMatchObject({kind:"unresolved",at:[560,-330]});
    expect(end(city)).toMatchObject({kind:"planned-terminus",at:[560,-330]});
    expect(end(restoreCityLayout(city))).toEqual(end(city));
    expect(city.streets.filter(s=>s.id!==THI_NGHE_BRIDGE_ID))
      .toEqual(baseline.streets.filter(s=>s.id!==THI_NGHE_BRIDGE_ID));
    for(const x of [548.6,550,560,570,571.4]) {
      expect(before.onSurface(x,-330.8,"sidewalk")).toBe(false);
      expect(surface.onSurface(x,-330.8,"sidewalk")).toBe(true);
      expect(surface.onSurface(x,-330.8)).toBe(false);
    }
    for(const z of [-332,-334,-338])expect(surface.onSurface(560,z)).toBe(false);
    const dryObstruction={x0:558,x1:562,z0:-331.5,z1:-330.4};
    expect(planThiNgheBridgeCleanup(baseline,[dryObstruction])?.streets.find(s=>s.id===THI_NGHE_BRIDGE_ID)?.pavedTermini)
      .toBeUndefined();
    expect(planThiNgheBridgeCleanup(baseline,[{...dryObstruction,z0:-306,z1:-304}])).toBeUndefined();
  });

  it("keeps bridge traffic, street guide routes, Bus 06 and crossing placements unchanged",()=>{
    const connect=(layout:City,pavement:CitySurface)=>{
      const graph=new SaigonRoadGraph();
      const network=extendTrafficGraph(graph,layout,{near:{x:0,z:-60},hasAsphalt:pavement.onSurface,
        hasSidewalk:(x,z)=>pavement.onSurface(x,z,"sidewalk")});
      return {graph,network};
    };
    const prior=connect(baseline,before), after=connect(city,surface);
    expect(after.network.bus06Connector).toEqual(prior.network.bus06Connector);
    expect(BUS06_ROUTE_EDGES.map(id=>after.graph.edges.get(id))).toEqual(BUS06_ROUTE_EDGES.map(id=>prior.graph.edges.get(id)));
    expect(after.graph.edges).toEqual(prior.graph.edges);
    expect(after.graph.turns).toEqual(prior.graph.turns);
    expect(after.graph.crosswalks).toEqual(prior.graph.crosswalks);
    for(const [a,b] of [[{x:554.7,z:-319},{x:554.7,z:-271}],[{x:565.3,z:-271},{x:565.3,z:-319}]]) {
      for(const mode of ["walk","vehicle"] as const) {
        const path=findSaigonRoute(after.graph,a,b,mode);
        expect(path?.meters).toBeCloseTo(48,2);
        expect(path).toEqual(findSaigonRoute(prior.graph,a,b,mode));
      }
    }
    if(process.env.SCAMMAZE_THI_NGHE_JSON) {
      const snapshot=(layout:City,pavement:CitySurface)=>{
        const map=createSaigonMinimapMap(layout,pavement,[]);
        const view=map.neighborhood(560,-312,100);
        return {road:[...view.road],sidewalk:[...view.sidewalk],water:[...view.water],decks:layout.decks,
          buildings:layout.buildings.filter(b=>!b.walkable&&b.x0<600&&b.x1>520&&b.z0< -279&&b.z1> -358)};
      };
      writeFileSync(process.env.SCAMMAZE_THI_NGHE_JSON,JSON.stringify({
        before:snapshot(baseline,before),after:snapshot(city,surface),
        nativeRoadGraphUnchanged:true, bridgeDirectionCount:2,
      }));
    }
  },30_000);
});
