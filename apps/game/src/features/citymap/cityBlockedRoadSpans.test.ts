import { describe,expect,it } from "vitest";
import { retireBlockedRoadSpans } from "./cityBlockedRoadSpans";
import { buildUrbanStreetPlan } from "./cityUrbanNetwork";
import { buildCitySurface } from "./citySurface";
import type { CityStreet } from "./cityGen";

const st=(id:string,a:[number,number],b:[number,number],kind:CityStreet["klass"]="street"):CityStreet=>
  ({id,name:id,klass:kind,widthM:8,points:[a,b]});
const broad=(x0:number,x1:number,z0:number,z1:number)=>({x0,x1,z0,z1});
describe("road-first cleanup for existing generated spans",()=>{
  const branch=st("st-z-5",[0,5],[115,5]);
  it("drops only blocked portions and only keeps connected, navigable ends",()=>{
    const options={physicalSolids:[broad(40,70,1,3)],authoredBounds:[],protectedIds:new Set<string>()};
    const cross=st("st-x-0",[0,-40],[0,45]);
    const input=[branch,cross];
    const plan=retireBlockedRoadSpans(input,options);
    expect(input[0]).toEqual(branch);
    expect(plan.streets.map(s=>s.id)).toEqual(["st-z-5","st-x-0"]);
    expect(plan.streets[0].points[1][0]).toBeLessThan(39);
    expect(plan.streets[0].pavedTermini).toEqual(["end"]);
    expect(plan.report[0].removedM).toBeGreaterThan(75);
    expect(plan.remapProp(branch.id,105,8)).toBeUndefined();
    expect(plan.remapProp(branch.id,20,8)).toBe(branch.id);
    const p=buildUrbanStreetPlan(plan.streets);
    expect(p.ends.find(e=>e.streetId===branch.id&&e.end==="end")?.kind).toBe("planned-terminus");
    const surface=buildCitySurface({streets:plan.streets,water:[],core:{x:1000,z:1000,x0:999,x1:1001,z0:999,z1:1001,streetName:"none"}},
      {authoredBounds:[],protectedSolids:options.physicalSolids});
    expect(surface.onSurface(37,5)).toBe(true);
    expect(surface.onSurface(39,5,"sidewalk")).toBe(true);
    expect(surface.onSurface(48,5)).toBe(false);
    expect(surface.intersectsReservation(broad(43,51,4,6))).toBe(false);
  });

  it("keeps both serviced ends from a split, with unique IDs and a preserved orientation",()=>{
    const reversed=st(branch.id,[115,5],[0,5]);
    const neighbors=[st("st-x-0",[0,-25],[0,35]),st("st-x-115",[115,-25],[115,35])];
    const plan=retireBlockedRoadSpans([reversed,...neighbors],{
      physicalSolids:[broad(45,70,2,4)],authoredBounds:[broad(42,73,0,10)],protectedIds:new Set(),
    });
    const [right,left]=plan.streets;
    expect(right.points[0]).toEqual([115,5]);
    expect(right.pavedTermini).toEqual(["end"]);
    expect(left.points[1]).toEqual([0,5]);
    expect(left.pavedTermini).toEqual(["start"]);
    expect(left.id).toBe(branch.id+"-clear-2");
    expect(plan.remapProp(branch.id,20,8)).toBe(left.id);
    expect(plan.remapProp(branch.id,101,8)).toBe(right.id);
  });

  it("caps generated alleys against buildings but leaves authored alleys alone", () => {
    const alley = { ...st("hem-h-local", [0, 5], [75, 5], "alley"), widthM: 3, insideBlock: "block" };
    const authored = { ...alley, id: "surveyed-alley" };
    const feeder = st("st-x-0", [0, -25], [0, 35]);
    const plan = retireBlockedRoadSpans([alley, authored, feeder], {
      physicalSolids: [broad(34, 45, 4, 6)], authoredBounds: [], protectedIds: new Set(),
    });
    expect(plan.streets[0].pavedTermini).toEqual(["end"]);
    expect(plan.streets[0].points[1][0]).toBeLessThan(34);
    expect(plan.remapProp(alley.id, 55, 5)).toBeUndefined();
    expect(plan.streets[1]).toEqual(authored);
  });

  it("retires a blocked branch with no viable junction, but ignores false geometry and known authored links",()=>{
    const reserved=broad(32,84,0,10);
    const trueWall=broad(40,70,1,3);
    const pinned=st("st-z-70",[0,70],[115,70]);
    const bridge=st("st-z-10",[0,10],[115,10],"bridge");
    const plan=retireBlockedRoadSpans([branch,pinned,bridge],{
      physicalSolids:[trueWall,broad(40,70,8,11),broad(40,70,67,71)],authoredBounds:[reserved],protectedIds:new Set([pinned.id]),
    });
    expect(plan.streets).toEqual([pinned,bridge]);
    expect(plan.report).toEqual([{streetId:branch.id,name:branch.name,removedM:115,kept:0}]);
    expect(retireBlockedRoadSpans([branch],{
      physicalSolids:[broad(40,70,9.4,12)],authoredBounds:[reserved],protectedIds:new Set(),
    }).streets).toEqual([branch]);
  });
});
