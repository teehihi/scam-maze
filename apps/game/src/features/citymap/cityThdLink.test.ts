import { planVinfastCurbHoarding } from "./cityDeadEndHoarding";
import { findSaigonRoute } from "../chapter1/hud/saigonRoutePlanner";
import { planLongQ9Backfill, selectMissionHouseSlots } from "./cityBuildingAssetPlan";
import { writeFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { THD_LINK_ID, THD_LINK_Z, THD_LINK_HALF, THD_OLD_STREET_ID, THD_WEST_END_X, THD_LINK_WALK, THD_FORECOURTS, THD_PLANT_BEDS, THD_FORECOURT_LIGHTS } from "../testbus/openworld/world/tranHungDaoLink";
import { buildStreet } from "../testbus/openworld/simulation/street";
import { buildSaigonDistricts } from "../testbus/openworld/world/saigonDistricts";
import { WorldStreamer } from "../testbus/openworld/world/WorldStreamer";
import { CURB_HEIGHT } from "../testbus/openworld/simulation/boarding";
import { SaigonTrafficManager } from "../testbus/openworld/traffic";
import { BUS06_ROUTE_EDGES } from "../testbus/openworld/traffic/busCircuit";
import { buildSaigonLayout } from "./cityLayoutData";
import { buildCitySurface } from "./citySurface";
import { auditCityUrbanNetwork } from "./cityUrbanAudit";
import { extendTrafficGraph } from "./cityTraffic";
import type { CityRect } from "./cityGen";

const noop = () => {};
const makeCanvasContext = () => ({
  canvas: { width: 1, height: 1 },
  createRadialGradient: () => ({ addColorStop: noop }),
  createLinearGradient: () => ({ addColorStop: noop }),
  createPattern: () => null,
  fillRect: noop, strokeRect: noop, clearRect: noop, beginPath: noop, closePath: noop,
  moveTo: noop, lineTo: noop, arc: noop, rect: noop, roundRect: noop, ellipse: noop,
  quadraticCurveTo: noop, bezierCurveTo: noop, setLineDash: noop, clip: noop, arcTo: noop,
  transform: noop, setTransform: noop, fill: noop, stroke: noop, save: noop, restore: noop,
  translate: noop, rotate: noop, scale: noop, drawImage: noop, putImageData: noop,
  fillText: noop, strokeText: noop, measureText: () => ({ width: 0 }),
  getImageData: (_x: number, _y: number, width: number, height: number) => ({
    data: new Uint8ClampedArray(Math.max(1, width * height * 4)), width, height,
  }),
  createImageData: (width: number, height: number) => ({
    data: new Uint8ClampedArray(Math.max(1, width * height * 4)), width, height,
  }),
}) as unknown as CanvasRenderingContext2D;


describe("Trần Hưng Đạo surveyed connector",()=>{
  const native=new THREE.Scene(), districtScene=new THREE.Scene();
  let street:ReturnType<typeof buildStreet>, original:ReturnType<typeof buildStreet>, decorated:ReturnType<typeof buildStreet>;
  let district:ReturnType<typeof buildSaigonDistricts>, city:ReturnType<typeof buildSaigonLayout>;
  let surface:ReturnType<typeof buildCitySurface>;
  const hits=(r:CityRect,x:number,z:number)=>r.x0<x&&x<r.x1&&r.z0<z&&z<r.z1;
  const width=(r:CityRect)=>r.x1-r.x0>=3.5&&r.z1-r.z0>=3.5;

  beforeAll(()=>{
    vi.spyOn(THREE.FileLoader.prototype,"load").mockImplementation(function(this:THREE.FileLoader){ return this; });
    vi.spyOn(HTMLCanvasElement.prototype,"getContext").mockImplementation(((kind:string)=>kind==="2d"?makeCanvasContext():null) as typeof HTMLCanvasElement.prototype.getContext);
    original=buildStreet(new THREE.Scene(),true,undefined,undefined,undefined,{lttSouthSetback:true});
    street=buildStreet(native,true,undefined,undefined,undefined,{lttSouthSetback:true,thdLink:true});
    decorated=buildStreet(new THREE.Scene(),true,undefined,undefined,undefined,{lttSouthSetback:true,thdLink:true,missionHouses:true});
    district=buildSaigonDistricts(districtScene,new WorldStreamer(),true,noop,undefined,undefined,{horizon:false,cityExpansion:true});
    city=buildSaigonLayout([...street.layoutSolids,...district.solids].filter(width));
    surface=buildCitySurface(city,{protectedSolids:[...street.solids,...district.solids].filter(width),coreAttached:true});
  },35000);

  afterAll(()=>{original?.dispose();street?.dispose();decorated?.dispose();district?.dispose();vi.restoreAllMocks();});

  it("reserves no new physical space for the mission frontages",()=>{
    expect(decorated.solids).toEqual(street.solids);
    expect(decorated.layoutSolids).toEqual(street.layoutSolids);
    expect(decorated.nativeMissionLots.map(({slot})=>[slot.building.id,slot.width,slot.depth,slot.maxHeight])).toHaveLength(1);
    const slot = decorated.nativeMissionLots[0].slot;
    expect(slot.building.z1).toBeLessThan(-95);
    expect(slot.building.x0).toBeGreaterThan(5);
    expect(slot.depth / 12.8).toBeGreaterThan(.63);
    expect(slot.maxHeight / 16.25).toBeGreaterThan(.63);
    const generated = selectMissionHouseSlots(city.buildings,surface,[...street.solids,...district.solids]);
    expect(generated.map(({asset,building})=>[asset,building.street])).toEqual([
      ["modern-villa","Đường 3/2 · nối dài về phía đông"],
      ["modern-villa","Đường 3/2 · nối dài về phía đông"],
      ["saigon-limestone-office","Calmette"],
    ]);
  });

  it("puts the rescue backdrop behind the working bikes without covering the actual street or buildings",()=>{
    const lot=planLongQ9Backfill(surface,[...city.buildings,...street.solids,...district.solids]);
    expect(lot?.addition).toBe(true);
    expect(lot!.building.z0).toBeGreaterThan(-68.2+8);
    expect(lot!.building.x0).toBeGreaterThan(86.55);
    expect(lot!.building.x1).toBeLessThan(95.95);
    expect(planLongQ9Backfill(surface,[lot!.building])).toBeUndefined();
    expect(planLongQ9Backfill({onSurface:()=>true},[])).toBeUndefined();
  });

  it("removes only anonymous east-side shells from the new mouth; west and Chapter 1 stay identical",()=>{
    const solids=street.solids.filter(width);
    const removed=original.solids.filter(width).filter(r=>!solids.some(s=>JSON.stringify(r)===JSON.stringify(s)));
    const added=solids.filter(r=>!original.solids.filter(width).some(s=>JSON.stringify(r)===JSON.stringify(s)));
    expect(removed,JSON.stringify(removed)).toHaveLength(3);
    expect(added).toEqual([]);
    expect(removed.every(p=>p.x0>5 && p.x1<16 && p.z0<-180 && p.z1>-197)).toBe(true);
    expect(district.solids.some(r=>hits(r,34,-172))).toBe(true);
    expect(district.solids.some(r=>hits(r,34,-204))).toBe(true);
  });

  it("replaces the phantom through-road with a capped west branch and a clear east connector",()=>{
    const old=city.streets.find(s=>s.id===THD_OLD_STREET_ID)!;
    const link=city.streets.find(s=>s.id===THD_LINK_ID)!;
    expect(old.points[1][0]).toBe(THD_WEST_END_X);
    expect(city.urbanRoadPlan?.ends.find(p=>p.streetId===THD_OLD_STREET_ID && p.end==="end")?.kind).toBe("planned-terminus");
    expect(link.points.every(p=>p[1]===THD_LINK_Z)).toBe(true);
    const oldZ=old.points[1][1];
    expect(surface.onSurface(-29,oldZ)).toBe(true);
    expect(surface.onSurface(-27.5,oldZ,"sidewalk")).toBe(true);
    expect(surface.onSurface(21,oldZ)).toBe(false);
    const opening = {x0:0,x1:50,z0:THD_LINK_Z-THD_LINK_HALF+.01,z1:THD_LINK_Z+THD_LINK_HALF-.01};
    const solids = [...street.solids,...district.solids,...city.buildings.filter(p=>!p.walkable)];
    expect(solids.filter(r=>r.x0<opening.x1 && r.x1>opening.x0 && r.z0<opening.z1 && r.z1>opening.z0)).toEqual([]);
    for(let x=.1;x<50;x+=.25)for(const offset of [-2.9,0,2.9]){
      const z=THD_LINK_Z+offset;
      expect(surface.onSurface(x,z),`asphalt at ${x},${z}`).toBe(true);
    }
  });

  it("audits the generated city against the native footprint and playable traffic graph", () => {
    const graph = new SaigonTrafficManager().graph;
    const network = extendTrafficGraph(graph, city, {
      near: { x: 0, z: -60 },
      hasAsphalt: surface.onSurface,
      hasSidewalk: (x, z) => surface.onSurface(x, z, "sidewalk"),
    });
    const curb=planVinfastCurbHoarding(city,surface,graph.edges.values());
    expect(curb).not.toBeNull();
    expect(curb!.z0).toBeGreaterThan(-65.4);
    expect(curb!.z1).toBeLessThan(-64.4);
    const approach={...graph.edges.values().next().value!,start:{x:120,z:-69},end:{x:120,z:-59}};
    expect(planVinfastCurbHoarding(city,surface,[approach])).toBeNull();
    const destination = {x:120,z:-73}; // Free pin at the 3/2 frontage near Long’s repair spot.
    const route = findSaigonRoute(graph,{x:-5,z:-60},destination);
    expect(route?.destination.x).toBeGreaterThan(115);
    expect(route?.destination.x).toBeLessThan(125);
    expect(route?.destination.z).toBeLessThan(-65); // stop on the connected 3/2 frontage, not across the continuous curb
    expect(route?.meters).toBeGreaterThan(100);
    expect(findSaigonRoute(graph,{x:-5,z:-60},{x:790,z:0})).toBeNull();
    const blockers = [...street.solids,...district.solids].filter(width);
    const result = auditCityUrbanNetwork({
      city, surface, graph, network,
      footprints: blockers.map((rect, i) => ({ ...rect, id: `native:${i}`, kind: "protected" })),
    });
    const sampled = surface.audit();
    if (process.env.SCAMMAZE_CITY_AUDIT_JSON) writeFileSync(process.env.SCAMMAZE_CITY_AUDIT_JSON, JSON.stringify({
      frame: city.frame, streets: city.streets, buildings: city.buildings, water: city.water,
      nativeSolidFootprints: blockers, asphaltTiles: [...surface.tiles.values()].flatMap(tile => tile.asphalt),
      stats: result.stats, issues: result.issues, sampled, retired: city.retiredRoadSpans,
    }));
    expect(sampled.blocked).toEqual([]);
    expect(sampled.missing).toEqual([]);
    // The original Bùi Thị Xuân obstruction paths now have clear asphalt.
    for (const z of [-124, -26]) for (const x of [114, 120, 126]) {
      expect(surface.onSurface(x, z), `Bùi Thị Xuân at ${x}, ${z}`).toBe(true);
      expect(blockers.some(rect => hits(rect, x, z))).toBe(false);
    }
    expect(result.stats.edges).toBeGreaterThan(150);
    expect(result.stats.components).toBe(1);
    expect(result.issues.filter(issue => issue.code === "road-building-overlap")).toEqual([]);
    expect(result.issues.filter(issue => issue.severity === "error")).toEqual([]);
  }, 35_000);

  it("opens a continuous southeast sidewalk behind the Pasteur crossing without moving the street",()=>{
    const corner=city.buildings.filter(b=>b.street==="Lý Thái Tổ"&&b.facing==="w"&&b.x0>0&&b.z0>=118&&b.z1<=127);
    expect(corner).toHaveLength(2);
    expect(corner.every(b=>b.x0>=15.6)).toBe(true);
    for(const z of [118,119,122,126]) {
      expect(surface.onSurface(14.7,z,"sidewalk")).toBe(true);
      expect(surface.onSurface(14.7,z)).toBe(false);
    }
    expect(surface.onSurface(10,120)).toBe(true);
    expect(surface.onSurface(17,113)).toBe(true);
  });

  it("keeps the forecourt outside the public sidewalk and records only its fixture solids", () => {
    const publicHalf = THD_LINK_HALF + THD_LINK_WALK;
    for (const apron of THD_FORECOURTS) {
      expect(Math.abs(apron.z - THD_LINK_Z) - apron.width / 2).toBeCloseTo(publicHalf);
      expect(district.isWalkableSidewalk((apron.x0 + apron.x1) / 2, apron.z)).toBe(true);
      for (const x of [apron.x0 + .1, (apron.x0 + apron.x1) / 2, apron.x1 - .1]) {
        expect(surface.onSurface(x, THD_LINK_Z + apron.side * (THD_LINK_HALF + .6), "sidewalk")).toBe(true);
      }
    }
    for (const { x, z } of [...THD_PLANT_BEDS, ...THD_FORECOURT_LIGHTS]) {
      expect(district.solids.some(rect => hits(rect, x, z))).toBe(true);
      expect(surface.onSurface(x, z, "sidewalk")).toBe(false);
      expect(surface.onSurface(x, z)).toBe(false);
    }
  });

  it("opens the raised pavements at both ends while preserving their adjoining stretches and the bus itinerary",()=>{
    native.updateMatrixWorld(true);
    districtScene.updateMatrixWorld(true);
    const ray=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0));
    const raised=(scene:THREE.Scene,x:number,z:number)=>{
      ray.ray.origin.set(x,.24,z);
      return ray.intersectObject(scene,true).some(hit=>hit.point.y>0.10);
    };
    expect(raised(native,2.6,THD_LINK_Z)).toBe(false);
    expect(raised(native,2.6,THD_LINK_Z+THD_LINK_HALF+3)).toBe(true);
    expect(raised(districtScene,48,THD_LINK_Z)).toBe(false);
    expect(raised(districtScene,48,THD_LINK_Z-8)).toBe(true);
    expect(district.isWalkableSidewalk(48,THD_LINK_Z)).toBe(false);
    expect(district.isWalkableSidewalk(48,THD_LINK_Z-8)).toBe(true);
    const base=new SaigonTrafficManager().graph;
    const existing=BUS06_ROUTE_EDGES.map(id=>base.edges.get(id));
    extendTrafficGraph(base,city,{near:{x:0,z:-60},hasAsphalt:surface.onSurface});
    expect(BUS06_ROUTE_EDGES.map(id=>base.edges.get(id))).toEqual(existing);
    expect(existing.every(Boolean)).toBe(true);
    expect(CURB_HEIGHT).toBeGreaterThan(0.1);
  });
});
