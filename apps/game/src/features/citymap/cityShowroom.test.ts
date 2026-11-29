import { describe, expect, it } from "vitest";
import { generateCity } from "./cityGen";
import { buildCitySurface } from "./citySurface";
import { SHOWROOM_LOT, SHOWROOM_ROWS, SHOWROOM_SCREENS, SHOWROOM_YAW, VEHICLES, showroomCarFootprint, showroomLotClear } from "./cityShowroom";
import { PETROLIMEX_LOT } from "./cityPetrolimex";

describe("D32 EV showroom", () => {
  it("keeps the street side open and fits seven forward-facing cars in each of four rows", () => {
    expect(SHOWROOM_SCREENS).toHaveLength(3);
    expect(SHOWROOM_SCREENS.every(screen => screen.z > SHOWROOM_LOT.z0)).toBe(true);
    expect(SHOWROOM_LOT.x0).toBeLessThan(PETROLIMEX_LOT.x0);
    expect(SHOWROOM_LOT.x1).toBeGreaterThan(PETROLIMEX_LOT.x1);
    expect(SHOWROOM_ROWS.map(row => row.model)).toEqual(["vf3-red", "vf3-white", "vf5", "vf5"]);
    expect(Math.cos(SHOWROOM_YAW)).toBe(-1);
    for (const row of SHOWROOM_ROWS) {
      expect(row.xs).toHaveLength(7);
      const width = VEHICLES[row.model].width;
      row.xs.slice(1).forEach((x, i) => expect(x - row.xs[i] - width).toBeCloseTo(.45));
    }
    const cars = SHOWROOM_ROWS.flatMap(row => row.xs.map(x => showroomCarFootprint(row.model, x, row.z)));
    expect(cars).toHaveLength(28);
    expect(cars.every(car => car.x0 > SHOWROOM_LOT.x0 + .15 && car.x1 < SHOWROOM_LOT.x1 - .15 &&
      car.z0 > SHOWROOM_LOT.z0 + 1 && car.z1 < SHOWROOM_LOT.z1 - .15)).toBe(true);
    cars.forEach((a, i) => cars.slice(i + 1).forEach(b => {
      expect(a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0).toBe(false);
    }));
  });

  it("uses the supplied dimensions for all three display models", () => {
    for (const variant of [VEHICLES["vf3-red"], VEHICLES["vf3-white"]]) {
      expect([variant.length, variant.width, variant.height]).toEqual([3.190, 1.679, 1.622]);
    }
    const vf5 = VEHICLES.vf5;
    expect([vf5.length, vf5.width, vf5.height]).toEqual([3.965, 1.720, 1.580]);
  });

  it("uses empty expansion frontage and rejects a protected obstruction", () => {
    const city = generateCity(undefined, { realWorld: true });
    const surface = buildCitySurface(city, { coreAttached: true });
    expect(showroomLotClear(city, surface, [])).toBe(true);
    expect(surface.onSurface(140, SHOWROOM_LOT.z0 - .5, "sidewalk")).toBe(true);
    expect(showroomLotClear(city, surface, [{ x0: 140, x1: 142, z0: -60, z1: -58 }])).toBe(false);
  }, 15000);
});
