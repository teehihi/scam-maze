import { describe, expect, it } from "vitest";
import { SAIGON_GROVE_PLAZA, SAIGON_WORK_SITE, canPlaceCityExtraLot } from "./cityExtraLots";
import { generateCity, type CityBuilding } from "./cityGen";
import { Q10_POCKET_PARK } from "./cityPocketPark";
import { buildCitySurface } from "./citySurface";

describe("Saigon park and works expansion lots", () => {
  it("uses verified open frontage, preserves existing parks and rejects later encroachment", () => {
    const city = generateCity(undefined, { realWorld: true });
    const surface = buildCitySurface(city, { coreAttached: true });
    expect(canPlaceCityExtraLot(SAIGON_GROVE_PLAZA, city, surface, true)).toBe(true);
    expect(canPlaceCityExtraLot(SAIGON_WORK_SITE, city, surface, false)).toBe(true);
    expect(canPlaceCityExtraLot(Q10_POCKET_PARK, city, surface, true)).toBe(false);
    expect(canPlaceCityExtraLot(SAIGON_GROVE_PLAZA, city, surface, false)).toBe(false);

    for (const z of [-80,-77,-74,-71]) {
      expect([271.5,271,270.5].some(x => surface.onSurface(x,z,"sidewalk"))).toBe(true);
    }
    for (const x of [356,361,366,371]) {
      expect([-52.5,-53,-53.5].some(z => surface.onSurface(x,z,"sidewalk"))).toBe(true);
    }
    const blockage: CityBuilding = { ...SAIGON_WORK_SITE, district: "test", id: "obstacle", floors: 1,
      heightM: 4, kind: "house", facing: "n", on: "street" };
    expect(canPlaceCityExtraLot(SAIGON_WORK_SITE, { ...city, buildings: [...city.buildings, blockage] }, surface, false)).toBe(false);
    const adjacent = { ...blockage, x0:341.24, x1:354.05, z0:-45.14, z1:-38.42 };
    expect(canPlaceCityExtraLot(SAIGON_WORK_SITE, { ...city, buildings: [...city.buildings, adjacent] }, surface, false)).toBe(true);
    expect(canPlaceCityExtraLot(SAIGON_WORK_SITE, city, {
      ...surface, clipGroundOverlay: () => [],
    }, false)).toBe(false);
  }, 15000);
});
