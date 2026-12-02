import { beforeAll, describe, expect, it } from "vitest";
import { AUTHORED_LOT_RESERVATIONS, Q10_POCKET_PARK, SAIGON_GROVE_PLAZA } from "./cityAuthoredSiteBounds";
import { clearanceOverlaps, surveyApartmentParcel } from "./cityApartmentClearance";
import { generateCity, rectIntersectsStreetAsphalt, type City, type CityRect } from "./cityGen";
import { buildCitySurface, type CitySurface, type SurfacePoint } from "./citySurface";
import { buildSaigonLayout } from "./cityLayoutData";
import { buildQ10PocketPark } from "./cityPocketPark";
import { REAL_WORLD_RECTS, REAL_WORLD_TOWERS } from "./realWorldFootprint";
import { D32_EAST_LINK_ID } from "./roadSpec";
import { THD_OLD_STREET_ID, THD_WEST_END_X } from "../testbus/openworld/world/tranHungDaoLink";

function polygonArea(points: SurfacePoint[]) {
  const [x, z] = points[0];
  return Math.abs(points.slice(1).reduce((sum, [bx, bz], i) => {
    const [ax, az] = points[i];
    return sum + (ax - x) * (bz - z) - (az - z) * (bx - x);
  }, 0)) / 2;
}

describe("map planning respects actual rendered street surfaces and authored parcels", () => {
  let city: City;
  let surface: CitySurface;
  beforeAll(() => {
    city = buildSaigonLayout([]);
    surface = buildCitySurface(city);
  }, 30000);

  const pavedArea = (lot: CityRect) =>
    (lot.x1 - lot.x0) * (lot.z1 - lot.z0) -
    surface.clipGroundOverlay(lot).reduce((sum, polygon) => sum + polygonArea(polygon), 0);

  it("keeps every solid footprint, including the Hòa Hưng construction anchor, off paved areas", () => {
    expect(city.buildings.some(b => b.anchor === "metro-hoa-hung")).toBe(true);
    expect(city.buildings.filter(b => !b.walkable && pavedArea(b) > .001).map(b => b.anchor ?? b.id)).toEqual([]);
  });

  it("keeps secondary park turf out of the established Grove Plaza and other authored sites", () => {
    expect(city.buildings.some(b => b.anchor === "tao-dan" && b.walkable)).toBe(true);
    expect(city.buildings.filter(b => b.walkable && clearanceOverlaps(b, SAIGON_GROVE_PLAZA))).toEqual([]);
    for (const site of AUTHORED_LOT_RESERVATIONS) {
      expect(city.buildings.some(b => clearanceOverlaps(site, b))).toBe(false);
      expect(pavedArea(site)).toBeLessThan(.001);
    }
  });

  it("keeps the original Q10 park across from the showroom in the live layout", () => {
    expect(city.buildings.filter(b => !b.walkable && clearanceOverlaps(b, Q10_POCKET_PARK))).toEqual([]);
    expect(city.buildings.some(b => b.walkable && b.anchor === "tao-dan" && clearanceOverlaps(b, Q10_POCKET_PARK))).toBe(true);
    expect(pavedArea(Q10_POCKET_PARK)).toBeLessThan(.001);

    const parkSurface = buildCitySurface(city, { coreAttached: true });
    const park = buildQ10PocketPark(city, parkSurface);
    expect(park.lawn).toHaveLength(1);
    expect(park.paths.flat().some(([x,z]) => x < 192 && z > -86.4)).toBe(true);
    expect(park.paths.flat().some(([x,z]) => x > 236 && z > -86.4)).toBe(true);
    expect(park.trees.length).toBeGreaterThanOrEqual(7);
    expect(park.models.filter(m => m.kind === "park-bench")).toHaveLength(4);
    expect(park.models.filter(m => m.kind === "street-lamp")).toHaveLength(5);
    expect(park.models.some(m => m.kind === "playground-slide-tower")).toBe(true);
    expect(park.models.some(m => m.kind === "playground-two-seat-swing")).toBe(true);
    expect(park.solids.every(r => !parkSurface.intersectsReservation(r))).toBe(true);
  });

  it("keeps Bình Tây, landmarks, chapter venues, and Sông Xanh independent of generated lots", () => {
    const market = REAL_WORLD_RECTS.find(r => r.id === "market-pocket")!;
    expect(city.buildings.some(b => clearanceOverlaps(market, b))).toBe(false);
    expect(pavedArea(market)).toBeLessThan(.001);
    expect(city.metrics.anchorsMissing).toEqual([]);
    expect(city.pois.some(p => p.id === "venue-cho-binh-tay" && p.beat === "cash-out")).toBe(true);
    for (const [anchor, spot] of Object.entries(REAL_WORLD_TOWERS)) {
      expect(city.buildings.some(b => b.anchor === anchor)).toBe(false);
      expect(city.pois.find(p => p.anchor === anchor)).toMatchObject(spot);
    }
    const site = city.apartmentClearance!;
    expect(site.parcel).toMatchObject({
      x0: expect.closeTo(128.95, 2), x1: expect.closeTo(260.54, 2),
      z0: expect.closeTo(15.17, 2), z1: expect.closeTo(153.69, 2),
    });
    expect(site.homes.length).toBeGreaterThanOrEqual(8);
    expect(city.buildings.some(b => clearanceOverlaps(site.parcel, b))).toBe(false);
    expect(pavedArea(site.parcel)).toBeLessThan(.001);
  });

  it("conservatively refuses a contested apartment parcel without changing named streets", () => {
    // A bare city still has the two service alleys and provides the inputs to the site's first survey.
    const bare = generateCity(undefined, { urbanStandardization: true });
    const survey = surveyApartmentParcel(bare.streets, [], rectIntersectsStreetAsphalt)!;
    expect(survey.parcel).toEqual(city.apartmentClearance?.parcel);
    expect(surveyApartmentParcel(bare.streets, [survey.parcel], rectIntersectsStreetAsphalt)).toBeUndefined();
    expect(city.streets.find(s => s.id === D32_EAST_LINK_ID)).toEqual(bare.streets.find(s => s.id === D32_EAST_LINK_ID));
    const unresolved = city.urbanRoadPlan!.ends.filter(end => end.kind === "unresolved");
    expect(unresolved.length).toBeGreaterThan(0);
    // The contested parcel adds no terminals. This integrated map does have
    // explicit caps from the surveyed Trần Hưng Đạo and blocked-span fixes.
    const capped = city.urbanRoadPlan!.ends.filter(end => end.kind === "planned-terminus");
    expect(capped.length).toBeGreaterThan(0);
    for (const end of capped) {
      const street = city.streets.find(s => s.id === end.streetId)!;
      expect(street.id).not.toBe(D32_EAST_LINK_ID);
      if (street.id === THD_OLD_STREET_ID) {
        expect(end.end).toBe("end");
        expect(end.at[0]).toBeCloseTo(THD_WEST_END_X);
      } else expect(street.pavedTermini).toContain(end.end);
    }
  }, 30000);
});
