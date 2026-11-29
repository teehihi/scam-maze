import { describe, expect, it } from "vitest";
import { PARK_TURF_FOOTPRINT, parkTurfGeometry, parkTurfProfile, planParkTurf } from "./cityParkTurf";
import type { CityRect } from "./cityGen";
import type { CitySurface, SurfacePoint } from "./citySurface";

const zone: CityRect = { x0: 0, x1: 12, z0: 0, z1: 9 };
const rect = ({x0, z0, x1, z1}: CityRect): SurfacePoint[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const path = { x0: 4, x1: 5.5, z0: 0, z1: 9 };
const paved = { x0: 0, x1: 12, z0: 7, z1: 9 };
const surface: Pick<CitySurface, "tiles"> = { tiles: new Map([["0:0", { x: 0, z: 0, sidewalk: [rect(paved)], asphalt: [] }]]) };

describe("Q10 pocket park turf", () => {
  it("deterministically covers the lawn without any blade overhanging a path or city sidewalk", () => {
    const plan = planParkTurf(zone, [rect(path)], surface, false);
    expect(plan).toEqual(planParkTurf(zone, [rect(path)], surface, false));
    const tufts = [...plan.base, ...plan.detail];
    const distanceTo = (r: CityRect, x: number, z: number) => Math.hypot(
      Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1),
    );
    expect(tufts.length).toBeGreaterThan(900);
    expect(tufts.every(({ x, z, sx }) => (
      Math.min(distanceTo(path, x, z), distanceTo(paved, x, z), x - zone.x0, zone.x1 - x, z - zone.z0, zone.z1 - z)
      >= sx * PARK_TURF_FOOTPRINT
    ))).toBe(true);
    expect(tufts.some(({ x, z }) => distanceTo(path, x, z) < .32)).toBe(true);
    expect(new Set(tufts.map(p => p.color)).size).toBeGreaterThan(3);
    expect(tufts.some(({ sy }) => sy < .8)).toBe(true);
    expect(tufts.some(({ sy }) => sy > 1.3)).toBe(true);
  });

  it("keeps culling bounds correct and gives software and mid-distance cheaper profiles", () => {
    const hardware = parkTurfProfile(false), software = parkTurfProfile(true);
    expect(software.detailFade[1]).toBeLessThan(hardware.detailFade[1]);
    expect(software.baseFade[1]).toBeLessThan(hardware.baseFade[1]);
    const near = parkTurfGeometry(hardware.blades, true);
    const far = parkTurfGeometry(3, false);
    for (const geometry of [near, far, parkTurfGeometry(software.blades, true)]) {
      const positions = geometry.getAttribute("position");
      expect(Array.from({ length: positions.count }, (_, i) =>
        Math.hypot(positions.getX(i), positions.getZ(i))).every(r => r < PARK_TURF_FOOTPRINT)).toBe(true);
      expect(geometry.getAttribute("color").count).toBe(positions.count);
    }
    expect(far.index!.count / 3).toBeLessThan(near.index!.count / 3);
    const plan = planParkTurf(zone, [rect(path)], surface, true);
    expect(plan.detail.length).toBeLessThan(planParkTurf(zone, [rect(path)], surface, false).detail.length);
  });
});
