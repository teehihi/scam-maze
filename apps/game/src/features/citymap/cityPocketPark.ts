import type { City, CityRect } from "./cityGen";
import type { Part } from "./cityMesh";
import type { CitySurface } from "./citySurface";

export const Q10_POCKET_PARK: CityRect = { x0: 182.5, x1: 244.5, z0: -111.2, z1: -86.4 };
const overlap = (a: CityRect, b: CityRect) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
const footprint = (x: number, z: number, rx: number, rz = rx): CityRect =>
  ({ x0: x - rx, x1: x + rx, z0: z - rz, z1: z + rz });

export interface ParkModel {
  kind: "park-bench" | "concrete-planter" | "heliconia-clump" | "street-lamp";
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale?: number;
}

/** Landscape the vacant frontage opposite the shops using the existing walkable park lots. */
export function buildQ10PocketPark(city: City, surface: CitySurface) {
  const lawn: Part[] = [], paths: Part[] = [];
  const trees: Array<{ x: number; z: number; scale: number }> = [];
  const models: ParkModel[] = [];
  const solids: CityRect[] = [];
  const zone = Q10_POCKET_PARK;
  const blocked = [...city.buildings.filter((b) => !b.walkable), ...city.water];
  const clear = (r: CityRect) => !blocked.some((b) => overlap(r, b)) && !surface.intersectsReservation(r);
  // Reuse the approved lots instead of deleting buildings or overriding a road in other city configurations.
  if (!city.buildings.some((b) => b.kind === "park" && b.walkable && overlap(b, zone)) ||
    blocked.some((b) => overlap(b, zone))) return { lawn, paths, trees, models, solids };

  const ground = (r: CityRect, y: number, color: string): Part => ({
    x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2,
    sx: r.x1 - r.x0, sz: r.z1 - r.z0, sy: 0.002, y, color,
  });
  lawn.push(ground(zone, 0.052, "#ffffff"));
  // A loop with two entrances on 3/2, and wider paved pockets for the existing model furniture.
  const walks = [
    { x0: 188, x1: 239, z0: -93.5, z1: -91 },
    { x0: 188, x1: 239, z0: -107.7, z1: -105.2 },
    { x0: 188, x1: 190.6, z0: -105.2, z1: -93.5 },
    { x0: 188, x1: 190.6, z0: -91, z1: -86.34 },
    { x0: 236.4, x1: 239, z0: -105.2, z1: -93.5 },
    { x0: 236.4, x1: 239, z0: -91, z1: -86.34 },
    { x0: 209, x1: 218, z0: -104.4, z1: -93.5 },
    { x0: 204, x1: 209, z0: -101.8, z1: -96.1 },
    { x0: 218, x1: 223, z0: -101.8, z1: -96.1 },
  ];
  paths.push(...walks.map((r) => ground(r, 0.088, "#ffffff")));
  const treeSites = [
    [184.8, -96.8, 1.00], [196, -98.5, 1.31], [201, -102.3, 1.11],
    [201.5, -88.6, 0.91], [212.5, -109.5, 1.12], [221, -88.4, 1.05],
    [226.2, -101.7, 1.25], [231.7, -97.7, 1.20], [241, -102.2, 1.04],
  ];
  for (const [x, z, scale] of treeSites) {
    const trunk = footprint(x, z, 0.28 * scale);
    if (!clear(trunk) || walks.some((r) => overlap(r, trunk))) continue;
    trees.push({ x, z, scale });
    solids.push(trunk);
  }
  const put = (model: ParkModel, rx: number, rz = rx, solid = true) => {
    const r = footprint(model.x, model.z, rx, rz);
    if (!clear(r) || solids.some((p) => overlap(p, r))) return;
    models.push(model);
    if (solid) solids.push(r);
  };
  // Keep the opening of each seating recess clear and face benches into its paved pocket.
  for (const [x, z, yaw] of [[206.5, -100.9, 0], [206.5, -97, Math.PI], [220.5, -100.9, 0], [220.5, -97, Math.PI]]) {
    put({ kind: "park-bench", x, y: 0.09, z, yaw }, 0.94, 0.43);
  }
  for (const x of [186.5, 192.2, 234.8, 240.5]) {
    put({ kind: "concrete-planter", x, y: 0.054, z: -88.1, yaw: Math.PI / 2 }, 0.41, 0.77);
  }
  for (const [x, z, yaw] of [[191.6, -90.3, -Math.PI / 2], [235.3, -90.3, Math.PI / 2],
    [195.7, -104.55, Math.PI], [226.9, -104.55, Math.PI], [214, -93.95, 0]]) {
    put({ kind: "street-lamp", x, y: 0.054, z, yaw }, 0.16);
  }
  for (const [x, z] of [[187, -104.2], [191.6, -108.9], [195, -109.65], [198, -108.7],
    [204.5, -109.4], [208, -109.75], [219, -109.35], [222, -109.7], [225, -108.9],
    [230, -109.55], [233, -109], [242, -104.45], [243, -98.6], [227.5, -94.6], [199, -94.65]]) {
    put({ kind: "heliconia-clump", x, y: 0.054, z, yaw: x * 2.1, scale: 0.86 + (x % 3) * 0.17 }, 0.37, 0.37, false);
  }
  return { lawn, paths, trees, models, solids };
}

/** Low planting stays inside the median kerbs and starts well behind the noses. */
export function medianPlantings(islands: readonly Part[], software: boolean) {
  const plants: Array<{ x: number; z: number; y: number; scale: number }> = [];
  const spacing = software ? 7.5 : 4.2;
  for (const island of islands) {
    const yaw = island.ry ?? 0;
    for (let d = -island.sx / 2 + 3.1; d <= island.sx / 2 - 3.1; d += spacing) {
      plants.push({
        x: island.x + Math.cos(yaw) * d,
        z: island.z - Math.sin(yaw) * d,
        y: island.y + island.sy,
        scale: 0.115 + (0.5 + Math.sin(d * 0.89 + island.x) * 0.5) * 0.025,
      });
    }
  }
  return plants;
}
