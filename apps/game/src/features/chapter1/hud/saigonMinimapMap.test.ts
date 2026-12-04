import { describe, expect, it } from "vitest";
import { D32_EAST_CENTER_Z, D32_EAST_LINK_ID, D32_EAST_ROAD_END_X, D32_EAST_WIDTH_M } from "../../citymap/roadSpec";
import { buildCitySurface } from "../../citymap/citySurface";
import type { City, CityRect, CityStreet } from "../../citymap/cityGen";
import { RESIDENCE_POOL, RESIDENCE_POOL_ISLANDS } from "../../citymap/cityResidenceAmenitiesPlan";
import { VINFAST_BUILDING } from "../../citymap/vinfastShowroomSite";
import { RESIDENCE_TOWERS } from "../../citymap/cityResidencePlan";
import { createSaigonMinimapMap } from "./saigonMinimapMap";

const rect = (x0:number,x1:number,z0:number,z1:number):CityRect => ({x0,x1,z0,z1});
const core: City["core"] = { ...rect(100,124,10,24), x:112,z:17,streetName:"Authored" };
const base = { buildings:[], water:[], core };
const arterial: CityStreet = {
  id:"extension",name:"Calmette",klass:"street",widthM:8,points:[[100,160],[300,160]],
};
const inside = (poly: readonly (readonly [number, number])[], x: number, z: number) =>
  poly.reduce((hit, [a,b],i) => {
    const [c,d]=poly[(i+1)%poly.length];
    return ((b>z)!==(d>z) && x<(c-a)*(z-b)/(d-b)+a) ? !hit : hit;
  },false);

describe("Saigon minimap", () => {
  it("only paints the authored showroom when its lot passed the live site checks", () => {
    const {x0,x1,z0,z1}=VINFAST_BUILDING;
    const x=(x0+x1)/2,z=(z0+z1)/2;
    expect([...createSaigonMinimapMap(base,null,[]).neighborhood(x,z,6).building].some(poly=>inside(poly,x,z))).toBe(false);
    expect([...createSaigonMinimapMap(base,null,[],true).neighborhood(x,z,6).building].some(poly=>inside(poly,x,z))).toBe(true);
  });

  it("uses the current clipped road/sidewalk geometry and does not paint through an authored solid", () => {
    const blocker=rect(180,190,154,166);
    const surface=buildCitySurface({...base,streets:[arterial]}, {authoredBounds:[],protectedSolids:[blocker]});
    const map=createSaigonMinimapMap(base,surface,[blocker]);
    const view=map.neighborhood(183,160,30);
    expect([...view.road].some(poly=>inside(poly,170,160))).toBe(true);
    expect([...view.road].some(poly=>inside(poly,184,160))).toBe(false);
    expect([...view.building].some(poly=>inside(poly,184,159))).toBe(true);
    expect(view.sidewalk.size).toBeGreaterThan(0);
    expect(view.road.size).toBeLessThan(surface.segments[0].length);
  });

  it("reuses the current neighborhood and draws a cross-cell building only once", () => {
    const map=createSaigonMinimapMap(undefined,null,[rect(189,194,144,185), rect(800,810,800,810)]);
    const view=map.neighborhood(182,167,15);
    expect(view.building.size).toBe(1);
    expect(map.neighborhood(181,167,15)).toBe(view);
    expect(map.neighborhood(800,800,15).building.size).toBe(1);
  });

  it("joins the surveyed 3/2 asphalt without drawing over the blocked side mouth",()=>{
    const z=D32_EAST_CENTER_Z,x=D32_EAST_ROAD_END_X,half=D32_EAST_WIDTH_M/2;
    const link:CityStreet={id:D32_EAST_LINK_ID,name:"Đường 3/2",klass:"street",widthM:half*2,points:[[x,z],[x+30,z]]};
    const surface=buildCitySurface({...base,streets:[link]},{coreAttached:true});
    const map=createSaigonMinimapMap(base,surface,[]);
    const view=map.neighborhood(x,z,20);
    for(const dx of [-2.1,-1,.1,1.9,3]) for(const dz of [-half+.15,0,half-.15]) {
      expect([...view.road].some(poly=>inside(poly,x+dx,z+dz)),`asphalt at ${x+dx},${z+dz}`).toBe(true);
    }
    expect([...view.road].some(poly=>inside(poly,120,-66))).toBe(false);
  });

  it("uses the authored road fallback even before the procedural city is mounted", () => {
    const view=createSaigonMinimapMap(undefined,null,[]).neighborhood(-6,30,22);
    expect([...view.road].some(poly=>inside(poly,-6,30))).toBe(true);
  });

  it("shows the original park entrance without claiming a road through Landmark or across the canal",()=>{
    const view=createSaigonMinimapMap(undefined,null,[]).neighborhood(45,-308,85);
    const road=(x:number,z:number)=>[...view.road].some(poly=>inside(poly,x,z));
    const walk=(x:number,z:number)=>[...view.sidewalk].some(poly=>inside(poly,x,z));
    for(const x of [-6,.2,25,60,95.8])for(const z of [-311.8,-306,-300.2])expect(road(x,z)).toBe(true);
    for(const x of [5.4,25,60,95.8])expect(walk(x,-297.8)&&walk(x,-314.2)).toBe(true);
    expect(walk(26,-322)).toBe(true);
    expect(road(26,-322)).toBe(false);
    expect(road(104,-306)).toBe(false);
    expect(road(26,-345)).toBe(false);
    expect(road(60,-297.8)).toBe(false);
  });

  it("includes the actual Sông Xanh towers, internal driveways, curved pool and two islands", () => {
    const parcel = rect(128.95,260.54,15.1708,153.6852);
    const map=createSaigonMinimapMap({...base,apartmentClearance:{parcel} as City["apartmentClearance"]},null,[]);
    const view=map.neighborhood(196,79,90);
    expect(map.areaLabels?.find(({key})=>key==="residence")).toEqual({key:"residence",x:(parcel.x0+parcel.x1)/2,z:(parcel.z0+parcel.z1)/2});
    for (const {x,z} of RESIDENCE_TOWERS) {
      expect([...view.building].some(poly=>inside(poly,x,z))).toBe(true);
    }
    expect([...view.road].some(poly=>inside(poly,194,23))).toBe(true);
    expect(view.water.has(RESIDENCE_POOL.main.points!)).toBe(true);
    for (const {x,z} of RESIDENCE_POOL_ISLANDS) {
      expect([...view.island].some(poly=>inside(poly,x,z))).toBe(true);
    }
  });
});
