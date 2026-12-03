import { afterEach, describe, expect, it, vi } from "vitest";
import * as T from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { buildSaigonLayout } from "./cityLayoutData";
import { buildCitySurface } from "./citySurface";
import { extendTrafficGraph, spawnCityVehicles } from "./cityTraffic";
import { CITY_PICKUP_SIZE, CITY_TRAFFIC_BUDGET, CITY_TRAFFIC_DISTRICTS, cityTrafficSlot, spawnSpotClear, trafficCityCategory } from "./cityTrafficSupply";
import { SaigonTrafficManager } from "../testbus/openworld/traffic";
import { testOBBvsOBB,vehicleToOBB } from "../testbus/openworld/traffic/collisionSystem";
import { BUS06_ROUTE_EDGES } from "../testbus/openworld/traffic/busCircuit";

vi.mock("../testbus/openworld/simulation/vehicleLights",()=>({
  addHeadlightBeam:()=>{}, markLampParts:()=>({head:false}), mountRoundLamp:()=>({geometry:new T.BufferGeometry()}),
  attachDynamicLamps:()=>({setBrake:()=>{},setBlinker:()=>{}}),
}));
vi.mock("./cityScooters",()=>({
  loadCityScooters:vi.fn(async()=>[{name:"vision",chassis:new T.Group()}]),
  cloneCityScooter:()=> {
    const chassis = new T.Group();
    const crew = new T.Mesh(new T.BufferGeometry());
    crew.name = "VehicleCrew";
    chassis.add(crew);
    return {chassis,wheels:[new T.Group(),new T.Group()]};
  },
}));
vi.mock("../testbus/openworld/simulation/vehicleCrew",()=>({
  findSeat:()=>({}),
  addCrew:async()=>{ const root = new T.Group(); root.name="VehicleCrew"; return {root}; },
  wheelRadius:()=>.27,
  wheelSpinSigns:()=>[],
}));

afterEach(()=>vi.restoreAllMocks());
describe("budgeted Saigon route traffic",()=>{
  it("interleaves the same 72/20/8 vehicle mix for eligible modeled vehicles",()=>{
    const seq=Array.from({length:25},(_,i)=>trafficCityCategory(i));
    expect(seq.filter(c=>c==="moto")).toHaveLength(18);
    expect(seq.filter(c=>c==="car")).toHaveLength(5);
    expect(seq.filter(c=>c==="van")).toHaveLength(2);

  });

  it("rejects stops, junctions, nearby players, standing vehicles and authored solids before placing a new rig",()=>{
    const traffic=new SaigonTrafficManager(),edge=traffic.graph.edges.get("LTT_S_SB")!;
    expect(cityTrafficSlot(edge,1,"car",0)).toBeUndefined();
    const s=edge.length*.46;
    const slot=cityTrafficSlot({...edge,busStopS:undefined},s,"moto",0)!;
    expect(slot).toBeDefined();
    expect(spawnSpotClear(slot,[],()=>false,slot.bounds)).toBe(false);
    expect(cityTrafficSlot({...edge,busStopS:s},s,"moto",0)).toBeUndefined();
    traffic.spawnVehicle({id:"standing",edgeId:edge.id,s,latOffset:slot.latOffset,category:"moto",halfWidth:.42,halfLength:1.02});
    expect(spawnSpotClear(slot,traffic.vehicles,()=>false)).toBe(false);
    const {x,z}=slot.bounds;
    traffic.setStaticObstacles([{id:"barrier",x0:x-.2,x1:x+.2,z0:z-.2,z1:z+.2}]);
    expect(spawnSpotClear(slot,[],b=>traffic.collisions.ambientSpawnHitsStatic(b))).toBe(false);
  });

  it("checks the larger pickup bumper before admitting it into a sedan-sized gap",()=>{
    const traffic=new SaigonTrafficManager(),edge=traffic.graph.edges.get("LTT_S_SB")!;
    const clean={...edge,busStopS:undefined,curbObstructions:[]};
    const origin=clean.length*.46;
    const sedan=cityTrafficSlot(clean,origin,"car",0)!;
    const pickup=cityTrafficSlot(clean,origin,"car",0,undefined,undefined,CITY_PICKUP_SIZE)!;
    const b=sedan.bounds;
    const ahead=origin+2.43;
    traffic.spawnVehicle({id:"tiny-queue-gap",edgeId:edge.id,s:ahead+2.95,latOffset:sedan.latOffset,category:"moto",halfWidth:.15,halfLength:.15});
    expect(pickup.halfLength).toBeGreaterThan(sedan.halfLength);
    expect(pickup.halfWidth).toBeGreaterThan(sedan.halfWidth);
    expect(spawnSpotClear(sedan,traffic.vehicles,()=>false)).toBe(true);
    expect(spawnSpotClear(pickup,traffic.vehicles,()=>false)).toBe(false);
    expect(pickup.bounds.x).toBe(b.x);
  });

  it.each([false,true])("gives actual gameplay districts a safe share without changing the Bus 06 graph (compatibility=%s)",async compatibility=>{
    const city=buildSaigonLayout([]);
    const surface=buildCitySurface(city,{coreAttached:true});
    const traffic=new SaigonTrafficManager();
    const extension=extendTrafficGraph(traffic.graph,city,{near:{x:0,z:-60},hasAsphalt:surface.onSurface,
      hasSidewalk:(x,z)=>surface.onSurface(x,z,"sidewalk")});
    traffic.registerCityIntersections(extension.intersectionIds);
    traffic.setStaticObstacles(city.buildings.filter(b=>!b.walkable));
    const busEdges=BUS06_ROUTE_EDGES.map(id=>traffic.graph.edges.get(id));
    traffic.registerBus06(-6,-146,0);
    vi.spyOn(GLTFLoader.prototype,"loadAsync").mockImplementation(async ()=>({scene:new T.Group()}) as GLTF);
    const run=await spawnCityVehicles(traffic,extension,new T.Group(),{compatibility});
    const cap=CITY_TRAFFIC_BUDGET[compatibility?"compatibility":"standard"];
    expect(run.spawned).toBe(cap.total);
    expect(run.spawned).toBeGreaterThan(compatibility ? 160 : 272);
    expect(Object.values(run.priority).reduce((sum,count)=>sum+count,0)).toBeGreaterThan(compatibility ? 12 : 24);
    expect(run.motorcycles).toBeGreaterThan(run.cars);
    expect(CITY_TRAFFIC_DISTRICTS.every(d=>(run.priority[d.id]??0)>0),JSON.stringify(run.priority)).toBe(true);
    expect(Object.values(run.priority).every(n=>n<=cap.priorityPerDistrict)).toBe(true);
    expect(BUS06_ROUTE_EDGES.map(id=>traffic.graph.edges.get(id))).toEqual(busEdges);
    const fleet=traffic.vehicles.filter(v=>v.id.startsWith("CITY_VEH_"));
    expect(fleet.every(v=>v.rig?.chassis.getObjectByName("VehicleCrew"))).toBe(true);
    expect(fleet.some(v=>v.halfLength===CITY_PICKUP_SIZE.halfLength && v.wheelBase===3.2)).toBe(true);
    for(let i=0;i<fleet.length;i++)for(let j=0;j<i;j++){
      const a=fleet[i],b=fleet[j];
      if((a.x-b.x)**2+(a.z-b.z)**2<=60)expect(testOBBvsOBB(vehicleToOBB(a),vehicleToOBB(b)).hit).toBe(false);
    }
    const initial=new Map(fleet.map(v=>[v.id,{x:v.x,z:v.z}]));
    for(let i=0;i<210;i++)
      traffic.step({dt:1/30,playerX:5,playerY:1.65,playerZ:-136,playerYaw:0,wetness:.1});
    expect(fleet.every(v=>Number.isFinite(v.x)&&Number.isFinite(v.z)&&Number.isFinite(v.speed))).toBe(true);
    const moving=fleet.filter(v=>Math.hypot(v.x-initial.get(v.id)!.x,v.z-initial.get(v.id)!.z)>2);
    expect(moving.length).toBeGreaterThan(fleet.length*.65);
    console.info("city traffic priority",compatibility,run, "moved",moving.length);
  },35000);
});
