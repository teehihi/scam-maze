import { describe, expect, it } from "vitest";
import { generateCity } from "./cityGen";
import { buildCitySurface } from "./citySurface";
import { PETROLIMEX_ISLAND_X, PETROLIMEX_LOT, PETROLIMEX_PUMP_ROWS, petrolimexLotClear } from "./cityPetrolimex";

describe("D32 Petrolimex forecourt", () => {
  it("fits two dispensers per island and leaves the drive lane between them open", () => {
    expect(PETROLIMEX_ISLAND_X.length * PETROLIMEX_PUMP_ROWS.length).toBe(4);
    expect(PETROLIMEX_ISLAND_X[1] - PETROLIMEX_ISLAND_X[0] - 2.08).toBeGreaterThan(5);
    const cabinetHalfDepth = .315, centerColumnHalfDepth = .245, islandHalfDepth = 2.29;
    for (const row of PETROLIMEX_PUMP_ROWS) {
      expect(Math.abs(row) - cabinetHalfDepth).toBeGreaterThan(centerColumnHalfDepth);
      expect(Math.abs(row) + cabinetHalfDepth).toBeLessThan(islandHalfDepth);
    }
  });

  it("uses a vacant generated parcel adjoining, not covering, the D32 sidewalk", () => {
    const city = generateCity(undefined, { realWorld: true });
    const surface = buildCitySurface(city);
    expect(petrolimexLotClear(city, surface)).toBe(true);
    expect(surface.onSurface(141, PETROLIMEX_LOT.z1 + .12, "sidewalk")).toBe(true);
    expect(petrolimexLotClear(city, surface, [{ x0:135,x1:140,z0:-101,z1:-98 }])).toBe(false);
  });
});
