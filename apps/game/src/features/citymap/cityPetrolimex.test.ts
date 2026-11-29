import { describe, expect, it } from "vitest";
import { generateCity } from "./cityGen";
import { buildCitySurface } from "./citySurface";
import { PETROLIMEX_LOT, petrolimexLotClear } from "./cityPetrolimex";

describe("D32 Petrolimex forecourt", () => {
  it("uses a vacant generated parcel adjoining, not covering, the D32 sidewalk", () => {
    const city = generateCity(undefined, { realWorld: true });
    const surface = buildCitySurface(city);
    expect(petrolimexLotClear(city, surface)).toBe(true);
    expect(surface.onSurface(141, PETROLIMEX_LOT.z1 + .12, "sidewalk")).toBe(true);
    expect(petrolimexLotClear(city, surface, [{ x0:135,x1:140,z0:-101,z1:-98 }])).toBe(false);
  });
});
