import { BufferGeometry, Float32BufferAttribute } from "three";
import type { CityRect } from "./cityGen";
import type { Part } from "./cityMesh";
import { CITY_SURFACE_CELL_METERS, type CitySurface, type SurfacePoint } from "./citySurface";

export const PARK_TURF_CELL_METERS = 7;
/** Maximum horizontal reach of a tuft's geometry before instance scaling, in meters. */
export const PARK_TURF_FOOTPRINT = 0.146;
const EDGE_BUCKET = 2;
const dryColors = ["#74754c", "#837d53", "#8c8656"];
const greenColors = ["#697748", "#79834e", "#747e4a", "#818656"];

export function parkTurfProfile(software: boolean) {
  return software
    ? { spacing: 0.224, detailFade: [6, 11] as const, baseFade: [15, 22] as const, blades: 4 }
    : { spacing: 0.168, detailFade: [9, 16] as const, baseFade: [21, 30] as const, blades: 6 };
}

// Shares the same coordinates and shape as the tint on the phototextured ground.
export const parkTurfPatch = (x: number, z: number): number =>
  0.5 + 0.5 * Math.sin(x * .58 + z * .29 + Math.sin(z * .82) * 1.3) *
  Math.sin(z * .97 - x * .24 + Math.sin(x * .61));

const bucketKey = (x: number, z: number) => `${x}:${z}`;

function grassExclusions(zone: CityRect, paths: readonly SurfacePoint[][], surface: Pick<CitySurface, "tiles">) {
  const polygons = [...paths];
  const m = CITY_SURFACE_CELL_METERS;
  for (let x = Math.floor((zone.x0 - 1) / m); x <= Math.floor((zone.x1 + 1) / m); x++) {
    for (let z = Math.floor((zone.z0 - 1) / m); z <= Math.floor((zone.z1 + 1) / m); z++) {
      const tile = surface.tiles.get(bucketKey(x, z));
      if (tile) polygons.push(...tile.asphalt, ...tile.sidewalk);
    }
  }
  const buckets = new Map<string, SurfacePoint[][]>();
  for (const p of polygons) {
    const loX = Math.max(zone.x0, Math.min(...p.map(v => v[0])) - PARK_TURF_FOOTPRINT * 1.5);
    const hiX = Math.min(zone.x1, Math.max(...p.map(v => v[0])) + PARK_TURF_FOOTPRINT * 1.5);
    const loZ = Math.max(zone.z0, Math.min(...p.map(v => v[1])) - PARK_TURF_FOOTPRINT * 1.5);
    const hiZ = Math.min(zone.z1, Math.max(...p.map(v => v[1])) + PARK_TURF_FOOTPRINT * 1.5);
    for (let x = Math.floor(loX / EDGE_BUCKET); x <= Math.floor(hiX / EDGE_BUCKET); x++) {
      for (let z = Math.floor(loZ / EDGE_BUCKET); z <= Math.floor(hiZ / EDGE_BUCKET); z++) {
        const id = bucketKey(x, z), list = buckets.get(id);
        if (list) list.push(p);
        else buckets.set(id, [p]);
      }
    }
  }
  return (x: number, z: number, clearance: number) => {
    const candidates = buckets.get(bucketKey(Math.floor(x / EDGE_BUCKET), Math.floor(z / EDGE_BUCKET)));
    const radiusSquared = clearance * clearance;
    return candidates?.some((p) => {
      let inside = false;
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        const [a, b] = p[j], [c, d] = p[i];
        if ((b > z) !== (d > z) && x < (c - a) * (z - b) / (d - b) + a) inside = !inside;
        const dx = c - a, dz = d - b;
        const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1)));
        if ((a + dx * t - x) ** 2 + (b + dz * t - z) ** 2 < radiusSquared) return true;
      }
      return inside;
    }) ?? false;
  };
}

export function planParkTurf(zone: CityRect, paths: readonly SurfacePoint[][], surface: Pick<CitySurface, "tiles">, software: boolean) {
  const { spacing } = parkTurfProfile(software);
  const excluded = grassExclusions(zone, paths, surface);
  const base: Part[] = [], detail: Part[] = [];
  let seed = 29750941;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let iz = 0; (iz + 0.5) * spacing < zone.z1 - zone.z0; iz++) {
    for (let ix = 0; (ix + 0.5) * spacing < zone.x1 - zone.x0; ix++) {
      const x = zone.x0 + (ix + .1 + random() * .8) * spacing;
      const z = zone.z0 + (iz + .1 + random() * .8) * spacing;
      const patch = parkTurfPatch(x, z);
      if (random() > 0.38 + patch * 0.56) continue;
      const width = .73 + random() * .63;
      const edge = PARK_TURF_FOOTPRINT * width;
      if (Math.min(x - zone.x0, zone.x1 - x, z - zone.z0, zone.z1 - z) <= edge || excluded(x, z, edge)) continue;
      const dry = random() > .40 + patch * .56;
      const colors = dry ? dryColors : greenColors;
      const tuft = { x, y: .054, z, sx: width, sz: width, sy: .59 + patch * .64 + random() * .34,
        ry: random() * Math.PI * 2, color: colors[Math.floor(random() * colors.length)] };
      ((ix + 2 * iz) % 5 === 0 ? base : detail).push(tuft);
    }
  }
  return { base, detail };
}

/** Narrow curved ribbons instead of single triangles. Sparse mid-LOD uses one bend. */
export function parkTurfGeometry(blades: number, detail: boolean): BufferGeometry {
  const pos: number[] = [], colors: number[] = [], indices: number[] = [];
  for (let i = 0; i < blades; i++) {
    const a = i * 2.39996 + .27, dx = Math.cos(a), dz = Math.sin(a);
    const spread = .016 + (i % 4) * .013;
    const h = .060 + ((i * 3) % 7) * .012;
    const bend = .035 + ((i * 3) % 5) * .011;
    const w = .0041 + (i % 4) * .00125;
    const start = pos.length / 3;
    function point(t: number, across: number, shade: number) {
      const pull = spread + bend * t * t, bow = t * t * t * .013;
      pos.push(dx * pull - dz * across, h * t - bow, dz * pull + dx * across);
      colors.push(shade, shade, shade);
    }
    function row(t: number, width: number, shade: number) {
      point(t, -width, shade);
      point(t, width, shade);
    }
    row(0, w * .58, .39);
    if (detail) row(.35, w, .83);
    row(.73, w * .54, 1.08);
    point(1, 0, 1.39);
    const leafQuads = detail ? 2 : 1;
    for (let j = 0; j < leafQuads; j++) {
      const k = start + j * 2;
      indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
    const last = start + leafQuads * 2;
    indices.push(last, last + 2, last + 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
