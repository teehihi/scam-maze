import type { Solid } from "../simulation/boarding";

type Point = { x: number; z: number };
export type StaticSolidResolver = (x: number, z: number, radius: number) => Point;
const CELL = 16;
const INDEX_RADIUS = 0.26;
const cell = (value: number) => Math.floor(value / CELL);
const key = (x: number, z: number) => `${x}:${z}`;
const empty: readonly number[] = [];

function pushOut(point: Point, radius: number, s: Solid): boolean {
  const { x: px, z: pz } = point;
  const cx = Math.max(s.x0, Math.min(s.x1, px));
  const cz = Math.max(s.z0, Math.min(s.z1, pz));
  const dx = px - cx, dz = pz - cz;
  const distSq = dx * dx + dz * dz;
  if (!(distSq < radius * radius)) return false;
  if (distSq > 1e-8) {
    const d = Math.sqrt(distSq);
    const push = radius - d;
    point.x += (dx / d) * push;
    point.z += (dz / d) * push;
  } else {
    const dl = Math.abs(px - s.x0), dr = Math.abs(s.x1 - px);
    const dt = Math.abs(pz - s.z0), db = Math.abs(s.z1 - pz);
    const m = Math.min(dl, dr, dt, db);
    if (m === dl) point.x = s.x0 - radius;
    else if (m === dr) point.x = s.x1 + radius;
    else if (m === dt) point.z = s.z0 - radius;
    else point.z = s.z1 + radius;
  }
  return true;
}

export function resolveSolids(x: number, z: number, radius: number, solids: readonly Solid[]): Point {
  const point = { x, z };
  for (let pass = 0; pass < 2; pass++) for (const solid of solids) pushOut(point, radius, solid);
  return point;
}

/** Index only the immutable generated building prefix; late fixtures stay ordered in the
 * original live tail. A push across cells re-queries from the next original building index,
 * preserving the old two-pass collision order even for overlapping or adjacent buildings. */
export function createStaticSolidResolver(solids: readonly Solid[], staticCount: number): StaticSolidResolver {
  const grid = new Map<string, number[]>();
  for (let i = 0; i < staticCount; i++) {
    const r = solids[i];
    for (let x = cell(r.x0 - INDEX_RADIUS); x <= cell(r.x1 + INDEX_RADIUS); x++) {
      for (let z = cell(r.z0 - INDEX_RADIUS); z <= cell(r.z1 + INDEX_RADIUS); z++) {
        const k = key(x, z);
        let bucket = grid.get(k);
        if (!bucket) grid.set(k, bucket = []);
        bucket.push(i);
      }
    }
  }

  return (x, z, radius) => {
    if (radius > INDEX_RADIUS || !staticCount || staticCount > solids.length ||
      !Number.isFinite(x) || !Number.isFinite(z)) return resolveSolids(x, z, radius, solids);
    const point = { x, z };
    for (let pass = 0; pass < 2; pass++) {
      let cx = cell(point.x), cz = cell(point.z);
      let bucket: readonly number[] = grid.get(key(cx, cz)) ?? empty;
      for (let at = 0; at < bucket.length;) {
        const index = bucket[at++];
        if (!pushOut(point, radius, solids[index])) continue;
        const nextX = cell(point.x), nextZ = cell(point.z);
        if (nextX === cx && nextZ === cz) continue;
        cx = nextX; cz = nextZ;
        bucket = grid.get(key(cx, cz)) ?? empty;
        at = 0;
        while (at < bucket.length && bucket[at] <= index) at++;
      }
      for (let i = staticCount; i < solids.length; i++) pushOut(point, radius, solids[i]);
    }
    return point;
  };
}
