import type { CityRect } from "./cityGen";

type Vec2 = { x: number; z: number };
export interface JunctionLegGeometry {
  tx: number; tz: number; widthM: number; sidewalkM: number;
}
export type SurfaceQuery = (x: number, z: number) => boolean;

const cross = (a: Vec2, b: Vec2) => a.x * b.z - a.z * b.x;
const dot = (a: Vec2, b: Vec2) => a.x * b.x + a.z * b.z;
const sub = (a: Vec2, b: Vec2) => ({ x: a.x - b.x, z: a.z - b.z });
const asVec = ({ tx, tz }: JunctionLegGeometry): Vec2 => ({ x: tx, z: tz });

export function intersectRoadCenterlines(a: Vec2, b: Vec2, c: Vec2, d: Vec2): Vec2 | null {
  const ab = sub(b, a), cd = sub(d, c), ac = sub(c, a);
  const den = cross(ab, cd);
  if (Math.abs(den) < 1e-9) return null;
  const t = cross(ac, cd) / den, u = cross(ac, ab) / den;
  if (t < -1e-7 || t > 1 + 1e-7 || u < -1e-7 || u > 1 + 1e-7) return null;
  return { x: a.x + ab.x * Math.max(0, Math.min(1, t)), z: a.z + ab.z * Math.max(0, Math.min(1, t)) };
}

const pointSegmentDistance = (p: Vec2, a: Vec2, b: Vec2) => {
  const ab = sub(b, a), ap = sub(p, a);
  const t = Math.max(0, Math.min(1, dot(ab, ap) / Math.max(1e-9, dot(ab, ab))));
  return Math.hypot(ap.x - ab.x * t, ap.z - ab.z * t);
};

/** True Euclidean distance, including diagonal crossings through a protected site. */
export function roadSegmentGapFromRect(a: Vec2, b: Vec2, r: CityRect): number {
  const corners = [{ x:r.x0,z:r.z0 }, { x:r.x1,z:r.z0 }, { x:r.x1,z:r.z1 }, { x:r.x0,z:r.z1 }];
  if ([a,b].some(p => p.x >= r.x0 && p.x <= r.x1 && p.z >= r.z0 && p.z <= r.z1)) return 0;
  let gap = Infinity;
  for (let i = 0; i < corners.length; i++) {
    const c = corners[i], d = corners[(i + 1) % corners.length];
    if (intersectRoadCenterlines(a,b,c,d)) return 0;
    gap = Math.min(gap, pointSegmentDistance(c,a,b), pointSegmentDistance(a,c,d), pointSegmentDistance(b,c,d));
  }
  return gap;
}

/** Describe the asphalt envelope by angle, not by selecting a nominal "perpendicular road". */
export function planJunctionApproach(leg: JunctionLegGeometry, others: readonly JunctionLegGeometry[]) {
  const v = asVec(leg);
  let crosswalkOffset = 0;
  let mouthExtent = 0;
  for (const other of others) {
    const o = asVec(other);
    const sin = Math.abs(cross(v,o));
    if (sin < 0.24) continue; // Near-parallel seams have no meaningful zebra or junction mouth.
    const ownProjectedHalfWidth = leg.widthM / 2 * Math.abs(dot(v,o));
    const mouth = (other.widthM / 2 + ownProjectedHalfWidth) / sin;
    mouthExtent = Math.max(mouthExtent, mouth);
    crosswalkOffset = Math.max(crosswalkOffset, mouth + Math.min(.8,other.sidewalkM / 2));
  }
  const halfWidth = 1.6;
  return { crosswalkOffset, halfWidth, stopOffset: mouthExtent + 2.5 };
}

/** Validate actual curb landings and continuous paint across both vehicle lanes. */
export function buildApproachZebra(
  center: Vec2,
  leg: JunctionLegGeometry,
  side: -1 | 1,
  offset: number,
  targetHalfWidth: number,
  hasAsphalt?: SurfaceQuery,
  hasSidewalk?: SurfaceQuery,
  stopOffset = Infinity,
) {
  const nx = -leg.tz, nz = leg.tx;
  const edge = leg.widthM / 2;
  const landing = edge + leg.sidewalkM / 2;
  // Full-width first; allow a modest shift out of a rounded corner without
  // crossing the stop line. Check both landings and three transects across the carriageway.
  const inside = edge - .20;
  const steps = Math.max(2, Math.ceil(inside * 2));
  for (const halfWidth of new Set([targetHalfWidth, 1.25, .95].filter(w => w <= targetHalfWidth))) {
    for (const advance of [0,.2,.4,.6,.8,1]) {
      const depth = offset + advance;
      if (depth + halfWidth + .32 > stopOffset) continue;
      const cx = center.x + leg.tx * side * depth, cz = center.z + leg.tz * side * depth;
      const point = (across: number, along = 0) =>
        ({ x: cx + nx * across + leg.tx * along, z: cz + nz * across + leg.tz * along });
      const check = (query: SurfaceQuery | undefined, across: number, along: number) => {
        if (!query) return true;
        const p = point(across, along);
        return query(p.x,p.z);
      };
      if (![-halfWidth + .12, 0, halfWidth - .12].every(along =>
        check(hasSidewalk,-landing,along) && check(hasSidewalk,landing,along) &&
        Array.from({ length:steps+1 }, (_,i) => -inside + i*2*inside/steps).every(across => check(hasAsphalt,across,along)),
      )) continue;
      return { a: point(-landing), b: point(landing), halfWidth };
    }
  }
  return null;
}

/** Classify actual remaining approaches. A skewed 3-leg fork with no opposed pair is a Y. */
export function junctionKind(directions: readonly Vec2[]): "X" | "T" | "Y" | "bend" | "terminal" {
  if (directions.length >= 4) return "X";
  if (directions.length === 3) {
    return directions.some((a,i) => directions.slice(i+1).some(b => dot(a,b) < -.93)) ? "T" : "Y";
  }
  return directions.length === 2 ? "bend" : "terminal";
}

/** A skew fork is yield-controlled: the legacy two cardinal signal groups cannot safely phase it. */
export function canUseCardinalSignalPhases(directions: readonly Vec2[]): boolean {
  return directions.every(d => Math.max(Math.abs(d.x), Math.abs(d.z)) > .965);
}

export function roadHeadingSin(a: JunctionLegGeometry, b: JunctionLegGeometry): number {
  return Math.abs(cross(asVec(a), asVec(b)));
}
