import { beforeAll, describe, expect, it } from "vitest";
import { generateCity, isWalkable, rectIntersectsStreetAsphalt, type City } from "./cityGen";
import { APARTMENT_RELOCATION_BLOCK, planApartmentClearance, clearanceOverlaps } from "./cityApartmentClearance";

describe("Saigon redevelopment parcel", () => {
  let baseline: City;
  let city: City;
  beforeAll(() => {
    baseline = generateCity();
    city = generateCity(undefined, { apartmentClearance: true });
  }, 30000);

  it("reserves the full parcel without removing public streets, venues or changing spawn", () => {
    const plot = city.apartmentClearance;
    expect(plot).toBeDefined();
    const { parcel, removedCount } = plot!;
    expect((parcel.x1 - parcel.x0) * (parcel.z1 - parcel.z0)).toBeGreaterThan(18000);
    expect(removedCount).toBeGreaterThan(140);
    expect(city.buildings.some(b => clearanceOverlaps(parcel,b))).toBe(false);
    expect(city.streets.some(s => rectIntersectsStreetAsphalt(parcel,s))).toBe(false);
    expect(city.streets).toEqual(baseline.streets.filter(s => !["hem-v-205-58-37","hem-h-205-58-37"].includes(s.id)));
    expect(city.pois.filter(p => p.tier === "venue")).toEqual(baseline.pois.filter(p => p.tier === "venue"));
    expect(city.start).toEqual(baseline.start);
  });

  it("relocates original houses only to the marked south block without blocking neighbouring lanes", () => {
    const { homes, parcel } = city.apartmentClearance!;
    expect(homes.length).toBeGreaterThanOrEqual(18);
    for (const home of homes) {
      const original = baseline.buildings.find(b => b.id === home.id)!;
      expect(clearanceOverlaps(original,parcel)).toBe(true);
      expect(clearanceOverlaps(home,APARTMENT_RELOCATION_BLOCK)).toBe(true);
      expect(home.floors).toBe(original.floors);
      expect(home.kind).toBe(original.kind);
      expect(home.poi).toBeUndefined();
      expect(home.shuttered).toBe(true);
      expect(city.streets.some(s => rectIntersectsStreetAsphalt(home,s))).toBe(false);
      expect(city.buildings.some(b => b !== home && clearanceOverlaps(b,home))).toBe(false);
      expect(isWalkable(city,(home.x0+home.x1)/2,(home.z0+home.z1)/2)).toBe(false);
    }
    const westOfBuiThiXuan = (b: typeof homes[number]) => b.x1 < 120 && b.x1 > 108 && b.z1 < 155 && b.z0 > 15;
    expect(city.buildings.filter(westOfBuiThiXuan)).toEqual(baseline.buildings.filter(westOfBuiThiXuan));
    expect(city.streets.filter(s => s.name === "Hẻm 89")).toEqual(baseline.streets.filter(s => s.name === "Hẻm 89"));
    expect(new Set(city.buildings.map(b => b.id)).size).toBe(city.buildings.length);
  });

  it("backs out safely when a future authored map overlaps this parcel", () => {
    const model = { buildings: baseline.buildings, streets: baseline.streets,
      props: baseline.props, pois: baseline.pois, blocks: baseline.blocks };
    expect(planApartmentClearance(model,[{x0:180,x1:181,z0:40,z1:45}],rectIntersectsStreetAsphalt)).toBeUndefined();
    expect(model.buildings).toBe(baseline.buildings);
    expect(model.streets).toBe(baseline.streets);
  });
});
