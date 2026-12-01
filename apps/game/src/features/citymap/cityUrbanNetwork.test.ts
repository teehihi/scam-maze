import { describe,it,expect } from "vitest";
import { buildUrbanStreetPlan } from "./cityUrbanNetwork";
import { connectRoadNetwork } from "./cityRoadNetwork";
import { buildCitySurface } from "./citySurface";
import { generateCity, type CityStreet } from "./cityGen";
import { urbanRoadProfile,D32_EAST_LINK_ID } from "./roadSpec";
const road=(id:string,points:CityStreet["points"],widthM=7.2,klass:CityStreet["klass"]="street"):CityStreet=>({id,name:id,points,widthM,klass});
describe("road-first generation",()=>{
  it("classifies real T/X/Y approaches from the geometry, not point labels",()=>{
    const e=road("e",[[-40,0],[40,0]]);
    expect(buildUrbanStreetPlan([e,road("n",[[0,0],[0,38]])]).junctions[0].kind).toBe("T");
    expect(buildUrbanStreetPlan([e,road("v",[[0,-40],[0,40]])]).junctions[0].kind).toBe("X");
    const y=buildUrbanStreetPlan([road("s",[[0,0],[0,-30]]),road("nw",[[0,0],[-30,29]]),road("ne",[[0,0],[30,26]])]);
    expect(y.junctions[0]).toMatchObject({kind:"Y",arms:expect.arrayContaining([expect.objectContaining({streetId:"ne"})])});
  });
  it("stitches the outside shoulder of a two-leg bend into the road mesh",()=>{
    const streets=[road("e",[[0,0],[38,0]]),road("s",[[0,0],[0,34]])];
    const city={streets,water:[],core:{x:0,z:0,x0:0,x1:0,z0:0,z1:0,streetName:""}};
    const roads=buildUrbanStreetPlan(streets);
    expect(roads.junctions.find(j=>j.at[0]===0&&j.at[1]===0)?.kind).toBe("bend");
    expect(buildCitySurface(city,{authoredBounds:[]}).onSurface(-1.4,-1.4)).toBe(false);
    expect(buildCitySurface({...city,urbanRoadPlan:roads},{authoredBounds:[]}).onSurface(-1.4,-1.4)).toBe(true);
    expect(buildCitySurface({...city,urbanRoadPlan:roads},{authoredBounds:[{x0:-4,x1:4,z0:-4,z1:4}]}).onSurface(-1.4,-1.4)).toBe(false);
  });
  it("tests the complete rotated strip, including the outside of the sidewalk, not a center point",()=>{
    const plan=buildUrbanStreetPlan([road("d",[[-20,-20],[20,20]])]);
    expect(plan.clearance({x0:5,x1:6,z0:-.3,z1:0})).toBe("asphalt");
    expect(plan.clearance({x0:6.3,x1:7,z0:-.5,z1:0})).toBe("sidewalk");
    expect(plan.clearance({x0:9,x1:10,z0:-.4,z1:0})).toBeNull();
    expect(plan.clearance({x0:15,x1:16,z0:-11,z1:-10})).toBeNull();
  });
  it("reserves protected endpoints without disguising unresolved targets as authored cul-de-sacs",()=>{
    const street=road("p",[[0,0],[12,0]]);
    const cross=road("c",[[25,-30],[25,30]]);
    expect(connectRoadNetwork([street,cross],[{x0:18.73,x1:18.78,z0:4.11,z1:4.91}],{strictClearance:true,maxConnections:1})).toEqual([]);
    expect(connectRoadNetwork([street,cross],[],{strictClearance:true,maxConnections:1,pinnedStreets:new Set(["p"])})).toEqual([]);
    const plan=buildUrbanStreetPlan([street],{authored:[{x0:-1,x1:1,z0:-4,z1:4}]});
    expect(plan.ends.map(e=>e.kind)).toEqual(["authored-handoff","unresolved"]);
  });
  it("does not remove protected authored connectors, venues or Sông Xanh from the expanded seed",()=>{
    const plain=generateCity(undefined,{apartmentClearance:true,reserveVinfastShowroom:true});
    const city=generateCity(undefined,{apartmentClearance:true,reserveVinfastShowroom:true,urbanStandardization:true});
    expect(city.apartmentClearance?.parcel).toEqual(plain.apartmentClearance?.parcel);
    expect(city.apartmentClearance?.parcel).toBeDefined();
    for(const id of [D32_EAST_LINK_ID,"st-x-0","st-x-120","st-x-267","st-z-9","st-z-163"])
      expect(city.streets.find(s=>s.id===id)).toEqual(plain.streets.find(s=>s.id===id));
    expect(city.start).toEqual(plain.start);
    expect(city.pois.filter(p=>p.tier==="venue").map(p=>p.name)).toEqual(plain.pois.filter(p=>p.tier==="venue").map(p=>p.name));
    expect(city.buildings.length).toBeGreaterThan(plain.buildings.length*.85);
    expect(city.urbanRoadPlan?.junctions.length).toBeGreaterThan(100);
  },30000);
  it("assigns lane, median-scale marking and motor permissions to different road tiers",()=>{
    expect(urbanRoadProfile(road("a",[[0,0],[20,0]],21.2,"avenue"))).toMatchObject({tier:"boulevard",lanesPerDirection:2,marking:"four-lane"});
    expect(urbanRoadProfile(road("h",[[0,0],[20,0]],3.2,"alley"))).toMatchObject({tier:"alley",motorAccess:"motos-and-pedestrians",signals:"none"});
  });
});
