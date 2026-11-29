import { describe, expect, it } from "vitest";
import { generateCity } from "./cityGen";
import { buildCitySurface } from "./citySurface";
import { SHOWROOM_LOT, SHOWROOM_ROWS, SHOWROOM_SCREENS, showroomCarFootprint, showroomLotClear } from "./cityShowroom";
import { PETROLIMEX_LOT } from "./cityPetrolimex";

describe("D32 EV showroom", () => {
  it("keeps the street side open and staggers twelve cars in four non-overlapping rows", () => {
    expect(SHOWROOM_SCREENS).toHaveLength(3);
    expect(SHOWROOM_SCREENS.every(screen => screen.z > SHOWROOM_LOT.z0)).toBe(true);
    expect(SHOWROOM_LOT.x0).toBeLessThan(PETROLIMEX_LOT.x0);
    expect(SHOWROOM_LOT.x1).toBeGreaterThan(PETROLIMEX_LOT.x1);
    expect(SHOWROOM_ROWS.map(row => row.model)).toEqual(["vf3-red", "vf3-white", "vf5", "vf5"]);
    const cars = SHOWROOM_ROWS.flatMap(row => row.xs.map(x => showroomCarFootprint(row.model, x, row.z)));
    expect(cars).toHaveLength(12);
    expect(cars.every(car => car.x0 > SHOWROOM_LOT.x0 + .15 && car.x1 < SHOWROOM_LOT.x1 - .15 &&
      car.z0 > SHOWROOM_LOT.z0 + 1 && car.z1 < SHOWROOM_LOT.z1 - .15)).toBe(true);
    cars.forEach((a, i) => cars.slice(i + 1).forEach(b => {
      expect(a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0).toBe(false);
    }));
  });

  it("uses empty expansion frontage and rejects a protected obstruction", () => {
    const city = generateCity(undefined, { realWorld: true });
    const surface = buildCitySurface(city, { coreAttached: true });
    expect(showroomLotClear(city, surface, [])).toBe(true);
    expect(surface.onSurface(140, SHOWROOM_LOT.z0 - .5, "sidewalk")).toBe(true);
    expect(showroomLotClear(city, surface, [{ x0: 140, x1: 142, z0: -60, z1: -58 }])).toBe(false);
  }, 15000);
});
