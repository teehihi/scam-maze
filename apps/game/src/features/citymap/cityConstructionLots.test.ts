import { beforeAll, describe, expect, it } from "vitest";
import { buildSaigonLayout } from "./cityLayoutData";
import { buildCitySurface } from "./citySurface";
import { CONSTRUCTION_KIND, CONSTRUCTION_LOTS, planNeighborhoodConstruction } from "./cityConstructionLots";
import { isWalkable, rectIntersectsStreetAsphalt, type City, type CityRect } from "./cityGen";
import { constructionOrientation, metroConstructionParts } from "./cityMetroConstructionPlan";
import { AUTHORED_LOT_RESERVATIONS } from "./cityAuthoredSiteBounds";

const overlap = (a: CityRect, b: CityRect) =>
  a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
describe("finished construction kit on the surveyed Saigon parcels", () => {
  let city: City;
  beforeAll(() => { city = buildSaigonLayout([]); }, 30000);
  it("fills the lot directly opposite Hòa Hưng and adds nearby worksites without occupying pavement, parks or entrances", () => {
    const sites = city.buildings.filter(b => b.kind === CONSTRUCTION_KIND);
    const opposite = sites.find(b => b.id === "construction-hoa-hung-opposite")!;
    expect(opposite).toMatchObject({facing:"s",street:"Hẻm 434"});
    expect(sites.some(b => b.id === "construction-hoa-hung-corner")).toBe(true);
    expect(sites.map(b => b.id)).toEqual(CONSTRUCTION_LOTS.map(b => b.id));
    const surface = buildCitySurface(city,{coreAttached:true});
    for (const b of sites) {
      expect(surface.intersectsReservation(b), b.id).toBe(false);
      expect([...AUTHORED_LOT_RESERVATIONS,...city.buildings.filter(other => other !== b)].some(r => overlap(r,b)), b.id).toBe(false);
      expect(isWalkable(city,(b.x0+b.x1)/2,(b.z0+b.z1)/2),b.id).toBe(false);
      expect(city.pois.some(p => p.x > b.x0 && p.x < b.x1 && p.z > b.z0 && p.z < b.z1),b.id).toBe(false);
      const {point,d} = constructionOrientation(b);
      const approach = point(0,-d/2-.8);
      expect(isWalkable(city,approach.x,approach.z),b.id).toBe(true);
      expect(metroConstructionParts(b).some(p => p.y >= 6.38*Math.min(1,b.heightM/7))).toBe(true);
      for (const p of metroConstructionParts(b)) {
        expect(p.x-p.w/2).toBeGreaterThan(b.x0);
        expect(p.x+p.w/2).toBeLessThan(b.x1);
        expect(p.z-p.d/2).toBeGreaterThan(b.z0);
        expect(p.z+p.d/2).toBeLessThan(b.z1);
      }
    }
  });
  it("leaves a site empty if a future road, landmark, or mission entrance claims it", () => {
    const [lot] = CONSTRUCTION_LOTS;
    const downtown = city.streets.find(st => st.id === lot.streetId)!;
    const get = (solids: readonly CityRect[], streets = [downtown], pois: City["pois"] = []) =>
      planNeighborhoodConstruction(solids, streets, pois, rectIntersectsStreetAsphalt).some(b => b.id === lot.id);
    expect(get([])).toBe(true);
    expect(get([lot])).toBe(false);
    expect(get([], [])).toBe(false);
    expect(get([], [downtown, {...downtown,widthM:6,points:[[lot.x0,(lot.z0+lot.z1)/2],[lot.x1,(lot.z0+lot.z1)/2]]}])).toBe(false);
    expect(get([], [downtown], [{id:"protected",name:"Entrance",kind:"venue",district:"",tier:"venue",x:lot.x0,z:lot.z0}])).toBe(false);
  });
});
