import { beforeAll, describe, expect, it } from "vitest";
import { AUTHORED_LOT_RESERVATIONS, SAIGON_GROVE_PLAZA } from "./cityAuthoredSiteBounds";
import { clearanceOverlaps, surveyApartmentParcel } from "./cityApartmentClearance";
import { generateCity, rectIntersectsStreetAsphalt, type City, type CityRect } from "./cityGen";
import { buildCitySurface, type CitySurface, type SurfacePoint } from "./citySurface";
import { REAL_WORLD_RECTS, REAL_WORLD_TOWERS } from "./realWorldFootprint";
import { D32_EAST_LINK_ID } from "./roadSpec";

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
    city = generateCity(undefined, {
      realWorld: true, apartmentClearance: true, reserveVinfastShowroom: true,
      urbanStandardization: true, lttSouthSetback: true,
    });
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
    expect(city.urbanRoadPlan!.ends.some(end => end.kind === "planned-terminus")).toBe(false);
  }, 30000);
});
