import { describe, expect, it } from "vitest";
import { BINH_TAY, BINH_TAY_KEEP_CLEAR, overlapsBinhTayParcel, planWestSkyline } from "./binhTaySite";

describe("Bình Tây's authored hall has first claim on its parcel", () => {
  it("reproduces the legacy towers visibly cutting into the market, then moves their entire façade clear", () => {
    const oldInside = { x0: -33, x1: -24.95, z0: -121.5, z1: -111.5 };
    const oldSliver = { x0: -47.5, x1: -34.45, z0: -141, z1: -131 };
    expect(overlapsBinhTayParcel(oldInside)).toBe(true);
    expect(overlapsBinhTayParcel(oldSliver)).toBe(true);
    const parcels = planWestSkyline();
    expect(parcels).toHaveLength(12);
    expect(parcels.filter(p => overlapsBinhTayParcel(p.bounds))).toEqual([]);
    expect(parcels[3].bounds.x1).toBeLessThan(BINH_TAY_KEEP_CLEAR.x0);
    expect(parcels[2].bounds.x1).toBeLessThan(BINH_TAY_KEEP_CLEAR.x0);
    expect(BINH_TAY_KEEP_CLEAR.x1).toBeGreaterThan(BINH_TAY.x1);
  });

  it("does not move unaffected street art or change the appearance or count of the skyline blocks", () => {
    const layout = planWestSkyline();
    expect(layout.filter((p, i) => p.x !== -29 - (i % 3) * 6).map(p => p.z)).toEqual([-155.5, -136, -116.5]);
    for (const [i, p] of layout.entries()) {
      expect([p.width, p.height, p.depth, p.z]).toEqual([8 + (i % 3) * 2.5, 11 + (i % 4) * 3.5, 10, -175 + i * 19.5]);
    }
  });
});
