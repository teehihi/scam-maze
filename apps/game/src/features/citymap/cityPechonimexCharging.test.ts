import { describe, expect, it } from "vitest";
import { generateCity } from "./cityGen";
import { buildCitySurface } from "./citySurface";
import { CHARGING_BAYS, PECHONIMEX_CHARGING_STRIP, pechonimexChargerCollider, pechonimexChargingStripClear } from "./cityPechonimexCharging";
import { PETROLIMEX_LOT } from "./cityPetrolimex";

describe("Pechonimex west-side charging", () => {
  it("gives both chargers a 5.2 m bay and keeps the entrance clear", () => {
    const strip = PECHONIMEX_CHARGING_STRIP;
    expect(CHARGING_BAYS).toHaveLength(2);
    expect(strip.x1).toBeLessThan(PETROLIMEX_LOT.x0);
    expect(strip.z1 - CHARGING_BAYS[0].z1).toBeGreaterThan(4.5);
    for (const bay of CHARGING_BAYS) {
      const post = pechonimexChargerCollider(bay.chargerZ);
      expect(bay.z1 - bay.z0).toBeCloseTo(5.2);
      expect(bay.x1 - bay.x0).toBeGreaterThan(2.7);
      expect(post.x0).toBeGreaterThan(bay.x1);
      expect(post.x1).toBeLessThan(strip.x1);
      expect(post.z0).toBeGreaterThan(bay.z0);
      expect(post.z1).toBeLessThan(bay.z1);
    }
  });

  it("uses vacant land without covering the public sidewalk or a protected obstacle", () => {
    const city = generateCity(undefined, { realWorld: true });
    const surface = buildCitySurface(city, { coreAttached: true });
    expect(pechonimexChargingStripClear(city, surface, [])).toBe(true);
    expect(surface.onSurface(131, -85.8, "sidewalk")).toBe(true);
    expect(pechonimexChargingStripClear(city, surface, [{ x0: 130,x1: 131,z0: -98,z1: -96 }])).toBe(false);
  }, 15000);
});
