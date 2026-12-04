import { beforeAll, describe, expect, it } from "vitest";
import { restoreCityLayout } from "./cityLayoutData";
import { generateCity, type City } from "./cityGen";
import { buildCitySurface } from "./citySurface";
import { extendTrafficGraph } from "./cityTraffic";
import { auditCityUrbanNetwork } from "./cityUrbanAudit";
import { SaigonTrafficManager } from "../testbus/openworld/traffic";
import { BUS06_ROUTE_EDGES } from "../testbus/openworld/traffic/busCircuit";
import { planThiNgheSouthCollector, THI_NGHE_COLLECTOR_ID, THI_NGHE_COLLECTOR_NAME, THI_NGHE_COLLECTOR_Z, THI_NGHE_SOUTH_ALLEYS, THI_NGHE_SOUTH_SPURS } from "./cityThiNgheSouthCollector";

const z=THI_NGHE_COLLECTOR_Z;
const build=(city:City)=>{
  const surface=buildCitySurface(city,{coreAttached:true});
  const traffic=new SaigonTrafficManager();
  const graph=traffic.graph;
  const network=extendTrafficGraph(graph,city,{hasAsphalt:surface.onSurface,hasSidewalk:(x,z)=>surface.onSurface(x,z,"sidewalk")});
  return {surface,traffic,graph,network};
};

describe("Thị Nghè south canal bank",()=>{
  let baseline:City, live:City, old:ReturnType<typeof build>, after:ReturnType<typeof build>;
  beforeAll(()=>{
    const options={realWorld:true,apartmentClearance:true,reserveVinfastShowroom:true,urbanStandardization:true,
      lttSouthSetback:true,waterfrontPilot:true,lttPerimeterLink:true,thiNgheBridgeCleanup:true,thiNgheNorthCollector:true};
    // Compare only the collector toggle. The west walking link depends on this collector
    // and its separate production-layout coverage belongs to cityShortPedestrianLinks.test.
    baseline=generateCity(undefined,options);
    live=generateCity(undefined,{...options,thiNgheSouthCollector:true});
    old=build(baseline);after=build(live);
  },45_000);

  it("converts the three road ends and three alley ends into real junctions without moving any remaining house",()=>{
    const changed=new Set<string>([...THI_NGHE_SOUTH_SPURS,...THI_NGHE_SOUTH_ALLEYS,THI_NGHE_COLLECTOR_ID]);
    expect(live.streets.filter(s=>!changed.has(s.id))).toEqual(baseline.streets.filter(s=>!changed.has(s.id)));
    const status=(c:City)=>c.urbanRoadPlan?.ends.filter(e=>changed.has(e.streetId)&&e.end==="start"&&e.streetId!==THI_NGHE_COLLECTOR_ID).map(e=>e.kind);
    expect(status(baseline)).toEqual(Array(6).fill("unresolved"));
    expect(status(live)).toEqual(Array(6).fill("junction"));
    expect(status(restoreCityLayout(live))).toEqual(status(live));
    const prior=new Map(baseline.buildings.map(b=>[b.id,b]));
    const still=new Set(live.buildings.map(b=>b.id));
    const removed=baseline.buildings.filter(b=>!still.has(b.id));
    expect(removed.length).toBeGreaterThan(0);
    expect(removed.length).toBeLessThanOrEqual(22);
    expect(removed.every(b=>/^bd-\d+$/.test(b.id)&&!b.anchor&&!b.walkable&&b.on!=="court")).toBe(true);
    expect(live.buildings.every(b=>JSON.stringify(b)===JSON.stringify(prior.get(b.id)))).toBe(true);
    expect(live.pois.filter(p=>p.tier==="venue")).toEqual(baseline.pois.filter(p=>p.tier==="venue"));
    expect(live.apartmentClearance).toEqual(baseline.apartmentClearance);
    expect(live.anchors).toEqual(baseline.anchors);
    expect(live.water).toEqual(baseline.water);
    expect(live.decks).toEqual(baseline.decks);
  },20000);

  it("lays continuous dry asphalt, both sidewalks and real lane turns, without opening a road onto the canal",()=>{
    const street=live.streets.find(s=>s.id===THI_NGHE_COLLECTOR_ID)!;
    const [[west],[east]]=street.points;
    expect(east-west).toBeCloseTo(393.31,2);
    const {surface,graph,network}=after;
    for(let x=west+.25;x<east-.25;x+=.25)for(const offset of [-3.7,0,3.7]){
      expect(surface.onSurface(x,z+offset),`${x},${z+offset}`).toBe(true);
    }
    for(const x of [302,368,445,502,585,641])for(const offset of [-4.7,4.7])
      expect(surface.onSurface(x,z+offset,"sidewalk")).toBe(true);
    for(let x=west;x<=east;x+=.5){
      if(x>=547.8&&x<=572.2)continue; // actual bridge, not new road
      expect(surface.onSurface(x,-291)).toBe(false);
      expect(surface.onSurface(x,-291,"sidewalk")).toBe(false);
    }
    const ids=new Set(network.edgeIds.filter(id=>graph.edges.get(id)?.streetName===THI_NGHE_COLLECTOR_NAME));
    expect(ids.size).toBeGreaterThanOrEqual(6);
    const actualTurns=[...graph.turns.values()].filter(t=>ids.has(t.fromEdgeId)||ids.has(t.toEdgeId));
    expect(actualTurns.filter(t=>ids.has(t.fromEdgeId)!==ids.has(t.toEdgeId)).length).toBeGreaterThanOrEqual(8);
    expect(actualTurns.every(t=>t.lut.every(p=>surface.onSurface(p.x,p.z)))).toBe(true);
    const audited=auditCityUrbanNetwork({city:live,surface,graph,network});
    expect(audited.issues.filter(i=>i.severity==="error"&&i.z>=-291&&i.z<=-265&&i.x>=west-12&&i.x<=east+12)).toEqual([]);
  },30000);

  it("keeps every native Bus 06 segment, stop line and seam route unchanged",()=>{
    for(const id of BUS06_ROUTE_EDGES)expect(after.graph.edges.get(id)).toEqual(old.graph.edges.get(id));
    expect(after.traffic.busCircuit.segments).toEqual(old.traffic.busCircuit.segments);
    expect(after.traffic.busCircuit.stopLines).toEqual(old.traffic.busCircuit.stopLines);
    expect(after.traffic.busCircuit.busStops).toEqual(old.traffic.busCircuit.busStops);
    // Generated IDs are positional, so an added remote corridor can renumber
    // the IDs without moving the seam. Compare the full physical route instead.
    const seam=({network,graph}:typeof after)=>{
      const {approachNodeId,edgeIds,cityEdgeIds,...behavior}=network.bus06Connector!;
      const shape=([...edgeIds,...cityEdgeIds]).map(id=>{
        const e=graph.edges.get(id)!;
        return {street:e.streetName,start:e.start,end:e.end,width:e.width,lanes:e.carLaneOffsets};
      });
      const junction=graph.intersections.get(approachNodeId)!;
      const joins=junction.turnIds.flatMap(id=>{
        const turn=graph.turns.get(id)!;
        if(!edgeIds.includes(turn.fromEdgeId)&&!edgeIds.includes(turn.toEdgeId))return [];
        return [{kind:turn.kind,path:turn.lut}];
      });
      expect(joins.length).toBeGreaterThan(0);
      return {behavior,shape,center:junction.center,joins};
    };
    expect(seam(after)).toEqual(seam(old));
  });

  it("fails closed for a protected lot or a venue tied to a would-be displaced building",()=>{
    const props=(p:{x:number;z:number})=>({x0:p.x-.1,x1:p.x+.1,z0:p.z-.1,z1:p.z+.1});
    expect(planThiNgheSouthCollector({...baseline,protectedBounds:[{x0:365,x1:367,z0:-280,z1:-278}],propBounds:props})).toBeUndefined();
    const b=baseline.buildings.find(b=>b.x0>265&&b.x1<660&&b.z0<z+2&&b.z1>z-2)!;
    expect(b).toBeDefined();
    const syntheticVenue={...(baseline.pois.find(p=>p.tier==="venue")!),id:"new-authored-venue",x:0,z:0};
    expect(planThiNgheSouthCollector({...baseline,buildings:baseline.buildings.map(p=>p===b?{...p,poi:syntheticVenue.id}:p),
      pois:[...baseline.pois,syntheticVenue],protectedBounds:[],propBounds:props})).toBeUndefined();
  });
});
