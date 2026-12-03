import type { CityRect, CityStreet } from "./cityGen";
import { boundsAt, makeClearanceIndex } from "./cityRoadFurnitureClearance";
import { sidewalkWidthOf } from "./roadSpec";

const overlapsRect = (a: CityRect, b: CityRect): boolean =>
  Math.min(a.x1, b.x1) > Math.max(a.x0, b.x0) && Math.min(a.z1, b.z1) > Math.max(a.z0, b.z0);

const pointSegmentDistance = (x: number, z: number, ax: number, az: number, bx: number, bz: number): number => {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  const t = lenSq > 0 ? Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / lenSq)) : 0;
  return Math.hypot(x - ax - vx * t, z - az - vz * t);
};

// Broad-phase slack covers exact edge hits (and the furniture index's 1mm overlap tolerance).
// Padded bounds only select candidates. Exact footprints/distances still decide occupancy.
const BROAD_PHASE_PAD_M = .01;
const expand = (rect: CityRect, padding: number): CityRect => ({
  x0: rect.x0 - padding, x1: rect.x1 + padding, z0: rect.z0 - padding, z1: rect.z1 + padding,
});

export function makeTransitionClearance(
  city: { buildings: readonly CityRect[]; water: readonly CityRect[]; streets: readonly CityStreet[] },
  props: readonly { x: number; z: number }[],
) {
  // Even walkable buildings (e.g. the market) block transition tiles.
  const solids = makeClearanceIndex([...city.buildings, ...city.water].map(rect =>
    ({ ...expand(rect, BROAD_PHASE_PAD_M), rect })));
  const segments = makeClearanceIndex(city.streets.flatMap(street => {
    const asphaltHalfWidth = street.widthM / 2;
    const walk = sidewalkWidthOf(street);
    return street.points.slice(1).map(([bx, bz], i) => {
      const [ax, az] = street.points[i];
      return {
        ...expand({
          x0: Math.min(ax, bx), x1: Math.max(ax, bx),
          z0: Math.min(az, bz), z1: Math.max(az, bz),
        }, asphaltHalfWidth + walk + BROAD_PHASE_PAD_M),
        ax, az, bx, bz, asphaltHalfWidth, walk,
      };
    });
  }));
  const furnitureClearanceM = 2.2;
  const furniture = makeClearanceIndex(props.map(({ x, z }) =>
    ({ ...boundsAt(x, z, furnitureClearanceM + BROAD_PHASE_PAD_M), x, z })));
  return {
    blockedBySolid(x: number, z: number, radius: number): boolean {
      const footprint = boundsAt(x, z, radius);
      return solids.hits(expand(footprint, BROAD_PHASE_PAD_M), ({ rect }) => overlapsRect(footprint, rect));
    },
    blockedByStreet(x: number, z: number, radius: number, includeSidewalk: boolean): boolean {
      return segments.hits(boundsAt(x, z, radius + BROAD_PHASE_PAD_M), segment =>
        pointSegmentDistance(x, z, segment.ax, segment.az, segment.bx, segment.bz) <=
          (includeSidewalk ? segment.asphaltHalfWidth + segment.walk : segment.asphaltHalfWidth) + radius);
    },
    blockedByProp(x: number, z: number, radius: number): boolean {
      return furniture.hits(boundsAt(x, z, radius + BROAD_PHASE_PAD_M),
        p => Math.hypot(p.x - x, p.z - z) < radius + furnitureClearanceM);
    },
  };
}
