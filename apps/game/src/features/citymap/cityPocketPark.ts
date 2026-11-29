import type { City, CityRect } from "./cityGen";
import type { Part } from "./cityMesh";
import type { CitySurface } from "./citySurface";

export const Q10_POCKET_PARK: CityRect = { x0: 182.5, x1: 244.5, z0: -111.2, z1: -86.4 };
const overlap = (a: CityRect, b: CityRect) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
const footprint = (x: number, z: number, rx: number, rz = rx): CityRect =>
  ({ x0: x - rx, x1: x + rx, z0: z - rz, z1: z + rz });

/** Landscape the vacant frontage opposite the shops using the existing walkable park lots. */
export function buildQ10PocketPark(city: City, surface: CitySurface) {
  const lawn: Part[] = [], paths: Part[] = [];
  const trees: Array<{ x: number; z: number; scale: number }> = [];
  const seats: Array<{ x: number; z: number; yaw: number }> = [];
  const solids: CityRect[] = [];
  const zone = Q10_POCKET_PARK;
  const blocked = [...city.buildings.filter((b) => !b.walkable), ...city.water];
  const clear = (r: CityRect) => !blocked.some((b) => overlap(r, b)) && !surface.intersectsReservation(r);
  // Reuse the approved lots instead of deleting buildings or overriding a road in other city configurations.
  if (!city.buildings.some((b) => b.kind === "park" && b.walkable && overlap(b, zone)) ||
    blocked.some((b) => overlap(b, zone))) return { lawn, paths, trees, seats, solids };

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
  for (const [x, z, yaw] of [[206.5, -99, 0.3], [220.5, -99, -0.4]]) {
    if (clear(footprint(x, z, 0.8))) seats.push({ x, z, yaw });
  }
  return { lawn, paths, trees, seats, solids };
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
