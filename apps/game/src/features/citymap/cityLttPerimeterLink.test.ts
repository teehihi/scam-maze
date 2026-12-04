import { writeFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { createSaigonMinimapMap } from "../chapter1/hud/saigonMinimapMap";
import { validateStreetFeet } from "../chapter1/room/chapterStreetCheckpoint";
import { BUS06_ROUTE_EDGES } from "../testbus/openworld/traffic/busCircuit";
import { SaigonRoadGraph } from "../testbus/openworld/traffic/roadGraph";
import type { TurnArc } from "../testbus/openworld/traffic/types";
import type { OpenWorldEngine } from "../testbus/openworld/world/OpenWorldEngine";
import { generateCity, isWalkable, type City } from "./cityGen";
import { restoreCityLayout } from "./cityLayoutData";
import { LTT_PERIMETER_STREET_ID, SOUTH_PERIMETER_STREET_ID, lttPerimeterPavementBounds,
  makeLttPerimeterBoundary, planLttPerimeterLink } from "./cityLttPerimeterLink";
import { buildCitySurface, type CitySurface } from "./citySurface";
import { extendTrafficGraph } from "./cityTraffic";
import { auditCityUrbanNetwork } from "./cityUrbanAudit";

const ends=(city:City)=>city.urbanRoadPlan!.ends;
const atMouth=(p:readonly [number,number])=>p[0]===0 && p[1]===320;

describe("Lý Thái Tổ south perimeter junction",()=>{
  let baseline:City, city:City, before:CitySurface, surface:CitySurface;
  beforeAll(()=>{
    const options={
      realWorld:true,apartmentClearance:true,reserveVinfastShowroom:true,urbanStandardization:true,
      lttSouthSetback:true,waterfrontPilot:true, thiNgheBridgeCleanup:true,thiNgheSouthCollector:true,thiNgheNorthCollector:true,
    };
    baseline=generateCity(undefined,options);
    city=generateCity(undefined,{...options,lttPerimeterLink:true});
    before=buildCitySurface(baseline,{coreAttached:true});
    surface=buildCitySurface(city,{coreAttached:true});
  },30_000);

  it("joins the real street centerlines without rerolling any houses, mission data, or nearby canal ends",()=>{
    expect(city.buildings).toEqual(baseline.buildings);
    expect(city.pois).toEqual(baseline.pois);
    expect(city.water).toEqual(baseline.water);
    expect(city.anchors).toEqual(baseline.anchors);
    expect(city.apartmentClearance).toEqual(baseline.apartmentClearance);
    expect(city.core).toEqual(baseline.core);
    expect(city.frame).toEqual(baseline.frame);
    const kept=new Set(city.props.map(p=>JSON.stringify(p)));
    const removed=baseline.props.filter(p=>!kept.has(JSON.stringify(p)));
    expect(removed.length).toBeGreaterThan(0);
    expect(city.props.length).toBe(baseline.props.length-removed.length);
    expect(removed.every(p=>Math.abs(p.x)<15.2&&p.z>298&&p.z<322)).toBe(true);
    expect(city.streets.filter(s=>s.id!==LTT_PERIMETER_STREET_ID))
      .toEqual(baseline.streets.filter(s=>s.id!==LTT_PERIMETER_STREET_ID));
    expect(ends(city).filter(e=>e.streetId!==LTT_PERIMETER_STREET_ID))
      .toEqual(ends(baseline).filter(e=>e.streetId!==LTT_PERIMETER_STREET_ID));
    const junctions=(c:City)=>c.urbanRoadPlan!.junctions.filter(j=>atMouth(j.at));
    expect(junctions(city)).toHaveLength(1);
    expect(junctions(city)[0].kind).toBe("T");
    expect([...new Set(junctions(city)[0].arms.map(a=>a.streetId))].sort())
      .toEqual([LTT_PERIMETER_STREET_ID,SOUTH_PERIMETER_STREET_ID].sort());
    expect(junctions(restoreCityLayout(city))).toEqual(junctions(city));
    expect(ends(city).find(e=>e.streetId===LTT_PERIMETER_STREET_ID&&e.end==="end"))
      .toMatchObject({at:[0,320],kind:"junction"});
  });

  it("paves both carriageways and sidewalk landings and opens only the existing dry boundary surface",()=>{
    expect(before.onSurface(0,306)).toBe(false);
    for(let z=299;z<=320;z+=.35) for(const x of [-10.4,-5,0,5,10.4]){
      expect(surface.onSurface(x,z),`asphalt ${x},${z}`).toBe(true);
    }
    for(const x of [-12,12])for(const z of [301,305,307]){
      expect(surface.onSurface(x,z,"sidewalk")).toBe(true);
      expect(isWalkable(city,x,z)).toBe(true);
    }
    const edgeAccess=makeLttPerimeterBoundary(city,surface)!;
    expect(makeLttPerimeterBoundary(baseline,before)).toBeUndefined();
    expect(lttPerimeterPavementBounds(city)?.z0).toBe(320);
    expect(lttPerimeterPavementBounds(city)?.z1).toBeCloseTo(333.4,5);
    expect(edgeAccess(24,325.3)).toBe(true);
    expect(edgeAccess(24,332)).toBe(true);
    expect(edgeAccess(24,334)).toBe(false);
    expect(edgeAccess(780,327)).toBe(false);
    expect(edgeAccess(780,-100)).toBe(false);
    expect(makeLttPerimeterBoundary({...city,water:[...city.water,{x0:20,x1:30,z0:324,z1:327,id:"test",name:"test"}]},surface)!(24,325.3)).toBe(false);
    const checkpointWorld={cityBounds:city.frame,cityEdgePavement:edgeAccess,citySolids:[],
      solidsGround:[],solidsUpper:[],getFloorHeight:()=>0,districts:{isWithinOpenWorld:()=>false}} as unknown as OpenWorldEngine;
    expect(validateStreetFeet(checkpointWorld,{x:24,y:0,z:325.3})).toBe(true);
    expect(validateStreetFeet(checkpointWorld,{x:24,y:0,z:334})).toBe(false);
    expect(createSaigonMinimapMap(city,surface,[]).frame?.z1).toBeCloseTo(333.4,5);
    expect(createSaigonMinimapMap(baseline,before,[]).frame?.z1).toBe(320);
  });

  it("connects all four real vehicle turns without touching the native Bus 06 connector",()=>{
    const connect=(layout:City,pavement:CitySurface)=>{
      const graph=new SaigonRoadGraph();
      const fixedBus=BUS06_ROUTE_EDGES.map(id=>graph.edges.get(id));
      const network=extendTrafficGraph(graph,layout,{near:{x:0,z:-60},hasAsphalt:pavement.onSurface,
        hasSidewalk:(x,z)=>pavement.onSurface(x,z,"sidewalk")});
      expect(BUS06_ROUTE_EDGES.map(id=>graph.edges.get(id))).toEqual(fixedBus);
      return {graph,network};
    };
    const old=connect(baseline,before);
    const {graph,network}=connect(city,surface);
    expect(network.bus06Connector).toEqual(old.network.bus06Connector);
    const node=[...graph.intersections.values()].find(n=>n.center.x===0&&n.center.z===320);
    expect(node).toBeDefined();
    const turnNames=(t:TurnArc)=>
      [graph.edges.get(t.fromEdgeId)?.streetName,graph.edges.get(t.toEdgeId)?.streetName];
    const turns=node!.turnIds.map(id=>graph.turns.get(id)!).filter(t=>{
      const [from,to]=turnNames(t);
      return from!==to && [from,to].includes("Lý Thái Tổ") && [from,to].includes("Triệu Quang Phục");
    });
    expect(turns).toHaveLength(4);
    expect(turns.map(t=>t.kind).sort()).toEqual(["left","left","right","right"]);
    const edgeAccess=makeLttPerimeterBoundary(city,surface)!;
    for(const t of turns) for(const p of t.lut) {
      expect(surface.onSurface(p.x,p.z)).toBe(true);
      if(p.z>city.frame.z1)expect(edgeAccess(p.x,p.z)).toBe(true);
    }
    const audit=auditCityUrbanNetwork({city,surface,graph,network});
    expect(audit.issues.filter(p=>Math.abs(p.x)<30&&p.z>288&&p.severity==="error")).toEqual([]);
    if(process.env.SCAMMAZE_LTT_PERIMETER_JSON) {
      const map=(layout:City,surf:CitySurface)=>{
        const view=createSaigonMinimapMap(layout,surf,[]).neighborhood(0,310,90);
        return {road:[...view.road],sidewalk:[...view.sidewalk],water:[...view.water]};
      };
      writeFileSync(process.env.SCAMMAZE_LTT_PERIMETER_JSON,JSON.stringify({
        beforeMap:map(baseline,before),afterMap:map(city,surface),turnCount:turns.length,
      }));
    }
  },30_000);

  it("fails closed for a newly protected structure or water reservation at the surveyed mouth",()=>{
    for(const blocker of [{x0:-2,x1:2,z0:304,z1:306},{x0:12,x1:14,z0:322,z1:324}]) {
      expect(planLttPerimeterLink({...baseline,blockers:[blocker],
        propBounds:p=>({x0:p.x-.5,x1:p.x+.5,z0:p.z-.5,z1:p.z+.5})})).toBeUndefined();
    }
  });
});
