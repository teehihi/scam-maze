import {beforeAll,describe,expect,it} from "vitest";
import {generateCity,type City} from "./cityGen";
import {restoreCityLayout} from "./cityLayoutData";
import {buildCitySurface} from "./citySurface";
import {extendTrafficGraph} from "./cityTraffic";
import {auditCityUrbanNetwork} from "./cityUrbanAudit";
import {SaigonRoadGraph} from "../testbus/openworld/traffic/roadGraph";
import {BUS06_ROUTE_EDGES} from "../testbus/openworld/traffic/busCircuit";
import {THI_NGHE_BRIDGE_ID} from "./cityThiNgheBridge";
import {planThiNgheNorthCollector,THI_NGHE_NORTH_ALLEY,THI_NGHE_NORTH_ID,THI_NGHE_NORTH_NAME,THI_NGHE_NORTH_TRUNK} from "./cityThiNgheNorthCollector";

const state=(city:City)=>{
  const surface=buildCitySurface(city,{coreAttached:true});
  const graph=new SaigonRoadGraph();
  const network=extendTrafficGraph(graph,city,{hasAsphalt:surface.onSurface,hasSidewalk:(x,z)=>surface.onSurface(x,z,"sidewalk")});
  return {surface,graph,network};
};
describe("Thị Nghè dry north-bank connection",()=>{
  let before:City,city:City;
  let old:ReturnType<typeof state>,next:ReturnType<typeof state>;
  beforeAll(()=>{
    const options={realWorld:true,apartmentClearance:true,reserveVinfastShowroom:true,urbanStandardization:true,
      lttSouthSetback:true,waterfrontPilot:true,lttPerimeterLink:true,thiNgheBridgeCleanup:true,thiNgheSouthCollector:true};
    // Only toggle the north collector; independently test new walking links using the production layout.
    before=generateCity(undefined,options);
    city=generateCity(undefined,{...options,thiNgheNorthCollector:true});old=state(before);next=state(city);
  },45000);
  it("links the mainland truck road and local alley to the existing bridge without rerolling lots",()=>{
    const changed=new Set([THI_NGHE_NORTH_TRUNK,THI_NGHE_NORTH_ALLEY,THI_NGHE_NORTH_ID]);
    const past=new Map(before.buildings.map(b=>[b.id,b]));
    const ends=(c:City)=>c.urbanRoadPlan!.ends.filter(e=>changed.has(e.streetId)&&e.streetId!==THI_NGHE_NORTH_ID&&e.end==="end").map(e=>e.kind);
    expect(ends(before)).toEqual(["unresolved","unresolved"]);
    expect(ends(restoreCityLayout(city))).toEqual(["junction","junction"]);
    expect(city.streets.filter(s=>!changed.has(s.id))).toEqual(before.streets.filter(s=>!changed.has(s.id)));
    expect(city.streets.find(s=>s.id===THI_NGHE_BRIDGE_ID)).toEqual(before.streets.find(s=>s.id===THI_NGHE_BRIDGE_ID));
    expect(city.buildings.every(b=>JSON.stringify(b)===JSON.stringify(past.get(b.id)))).toBe(true);
    expect(before.buildings.length-city.buildings.length).toBeLessThanOrEqual(16);
    expect(city.pois.filter(p=>p.tier==="venue")).toEqual(before.pois.filter(p=>p.tier==="venue"));
    expect(city.anchors).toEqual(before.anchors);
    expect(city.water).toEqual(before.water);
    expect(city.decks).toEqual(before.decks);
    expect(city.apartmentClearance).toEqual(before.apartmentClearance);
  });
  it("keeps actual tires and pedestrians on dry geometry; turns connect from both directions",()=>{
    const road=city.streets.find(s=>s.id===THI_NGHE_NORTH_ID)!;
    const [[west,z],[east]]=road.points;
    expect(east-west).toBeCloseTo(238.348,2);
    for(let x=west+.25;x<east-.25;x+=.5)for(const f of [-3.6,0,3.6])
      expect(next.surface.onSurface(x,z+f),`${x},${z+f}`).toBe(true);
    for(const x of [353,391,469,502])for(const f of [-4.8,4.8])
      expect(next.surface.onSurface(x,z+f,"sidewalk")).toBe(true);
    for(let x=west;x<547;x+=.5){
      expect(next.surface.onSurface(x,-310)).toBe(false);
      expect(next.surface.onSurface(x,-310,"sidewalk")).toBe(false);
    }
    const ids=new Set(next.network.edgeIds.filter(id=>next.graph.edges.get(id)?.streetName===THI_NGHE_NORTH_NAME));
    expect(ids.size).toBe(2);
    const turns=[...next.graph.turns.values()].filter(t=>ids.has(t.fromEdgeId)||ids.has(t.toEdgeId));
    for(const name of ["Nguyễn Văn Linh","Cầu Thị Nghè"]){
      const other=(id:string)=>next.graph.edges.get(id)?.streetName===name;
      expect(turns.some(t=>ids.has(t.fromEdgeId)&&other(t.toEdgeId))).toBe(true);
      expect(turns.some(t=>ids.has(t.toEdgeId)&&other(t.fromEdgeId))).toBe(true);
    }
    const a=auditCityUrbanNetwork({city,surface:next.surface,graph:next.graph,network:next.network});
    expect(a.issues.filter(i=>i.severity==="error"&&i.z>=-336&&i.z<=-308&&i.x>=west-12&&i.x<=east+12)).toEqual([]);
    for(const id of BUS06_ROUTE_EDGES)expect(next.graph.edges.get(id)).toEqual(old.graph.edges.get(id));
  },25000);
  it("declines any layout where a protected building or landmark touches the new reserve",()=>{
    expect(planThiNgheNorthCollector({...before,protectedBounds:[{x0:440,x1:445,z0:-324,z1:-320}],
      propBounds:p=>({x0:p.x-.3,x1:p.x+.3,z0:p.z-.3,z1:p.z+.3})})).toBeUndefined();
  });
});
