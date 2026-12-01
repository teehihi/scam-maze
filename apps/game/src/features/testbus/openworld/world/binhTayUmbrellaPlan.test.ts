import { describe, expect, it } from "vitest";
import { BINH_TAY } from "./binhTayMarket";
import { BINH_TAY_UMBRELLAS, BINH_TAY_UMBRELLA_FOOTPRINT } from "./binhTayUmbrellaPlan";

describe("Bình Tây outdoor umbrellas", () => {
  it("places both canopies within the open court without obstructing doors or the memorial", () => {
    const { court, entry } = BINH_TAY;
    const radius = 1.17;
    const memorialNear = -132 - 1.63;
    const memorialFar = -132 + 1.63;
    expect(BINH_TAY_UMBRELLA_FOOTPRINT).toBeLessThan(.55);
    for (const { x, z } of BINH_TAY_UMBRELLAS) {
      expect(x - radius).toBeGreaterThan(court.x0);
      expect(x + radius).toBeLessThan(court.x1);
      expect(z - radius).toBeGreaterThan(court.z0);
      expect(z + radius).toBeLessThan(court.z1);
      expect(Math.abs(z - entry)).toBeGreaterThan(BINH_TAY_UMBRELLA_FOOTPRINT / 2 + .4);
      expect(z + radius < memorialNear || z - radius > memorialFar).toBe(true);
      // Existing 0.92 m-wide planters align at these X coordinates; fabric must clear both.
      expect(Math.abs(x + 33.12)).toBeGreaterThan(radius + .46);
      expect(Math.abs(x + 28.55)).toBeGreaterThan(radius + .46);
    }
  });
});
