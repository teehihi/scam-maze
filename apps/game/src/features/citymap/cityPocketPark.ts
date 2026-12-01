import { SplineCurve, Vector2 } from "three";
import type { City, CityRect } from "./cityGen";
import type { Part } from "./cityMesh";
import type { CitySurface, SurfacePoint } from "./citySurface";

import { Q10_POCKET_PARK } from "./cityAuthoredSiteBounds";
export { Q10_POCKET_PARK } from "./cityAuthoredSiteBounds";
const overlap = (a: CityRect, b: CityRect) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
const footprint = (x: number, z: number, rx: number, rz = rx): CityRect =>
  ({ x0: x - rx, x1: x + rx, z0: z - rz, z1: z + rz });

function ribbon(points: SurfacePoint[], halfWidth: number): SurfacePoint[][] {
  const curve = new SplineCurve(points.map(([x, z]) => new Vector2(x, z)));
  const divisions = Math.ceil(curve.getLength() / 0.72);
  const rows = curve.getSpacedPoints(divisions).map(({ x, y: z }, i): [SurfacePoint, SurfacePoint] => {
    const n = curve.getTangentAt(i / divisions);
    return [[x - n.y * halfWidth, z + n.x * halfWidth], [x + n.y * halfWidth, z - n.x * halfWidth]];
  });
  return rows.slice(1).map((r, i) => [rows[i][0], rows[i][1], r[1], r[0]]);
}

function oval(x: number, z: number, rx: number, rz: number): SurfacePoint[] {
  return Array.from({ length: 32 }, (_, i) => {
    const a = i * Math.PI / 16;
    return [x + Math.cos(a) * rx, z + Math.sin(a) * rz];
  });
}

export interface ParkModel {
  kind: "park-bench" | "concrete-planter" | "heliconia-clump" | "street-lamp" | "playground-slide-tower" | "playground-two-seat-swing" | "tree-fern" | "bamboo-clump" | "tee-bamboo" | "tee-banana" | "marigold-edging-row" | "red-rose-bush";
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale?: number;
  collider?: CityRect;
}

/** Landscape the vacant frontage opposite the shops using the existing walkable park lots. */
export function buildQ10PocketPark(city: City, surface: CitySurface) {
  const lawn: Part[] = [], paths: SurfacePoint[][] = [], edging: SurfacePoint[][] = [], beds: SurfacePoint[][] = [], playSurface: SurfacePoint[][] = [];
  const trees: Array<{ x: number; z: number; scale: number }> = [];
  const models: ParkModel[] = [];
  const solids: CityRect[] = [];
  const zone = Q10_POCKET_PARK;
  const blocked = [...city.buildings.filter((b) => !b.walkable), ...city.water];
  const clear = (r: CityRect) => !blocked.some((b) => overlap(r, b)) && !surface.intersectsReservation(r);
  // Reuse the approved lots instead of deleting buildings or overriding a road in other city configurations.
  if (!city.buildings.some((b) => b.kind === "park" && b.walkable && overlap(b, zone)) ||
    blocked.some((b) => overlap(b, zone))) return { lawn, paths, edging, beds, playSurface, trees, models, solids };

  const ground = (r: CityRect, y: number, color: string): Part => ({
    x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2,
    sx: r.x1 - r.x0, sz: r.z1 - r.z0, sy: 0.002, y, color,
  });
  lawn.push(ground(zone, 0.052, "#ffffff"));
  // One continuous, gently bending route links both street entries. A quieter
  // rear loop leaves two protected planting islands between the routes.
  const main: SurfacePoint[] = [[189,-86.18],[190.3,-91.3],[197.2,-94.9],[205,-97.4],[212.5,-96.8],
    [220.6,-94],[228,-92.8],[234.9,-91.6],[238.3,-86.18]];
  const loop: SurfacePoint[] = [[194.7,-94],[193.8,-100.7],[198.3,-105],[207,-106.7],
    [215.7,-105.6],[225.2,-103.7],[231.8,-99.1],[232.7,-92.2]];
  paths.push(...ribbon(main, 1.18), ...ribbon(loop, 1.0), oval(207,-98.5,3.6,2.4), oval(224.8,-101.7,3.0,2.3));
  edging.push(...ribbon(main, 1.32), ...ribbon(loop, 1.14), oval(207,-98.5,3.73,2.53), oval(224.8,-101.7,3.13,2.43));
  beds.push(oval(186.8,-98,3.1,5.2), oval(202.5,-101.9,3.0,1.35),
    oval(212.6,-101.1,3.45,1.7), oval(234.9,-103.8,3.2,3.0), oval(221.5,-109.1,15.2,1.45));
  // Keep the trunk outside the walking surface with enough room for its collar.
  const pathBounds = (q: SurfacePoint[]) => ({
    x0: Math.min(...q.map(p => p[0])), x1: Math.max(...q.map(p => p[0])),
    z0: Math.min(...q.map(p => p[1])), z1: Math.max(...q.map(p => p[1])),
  });
  const walks = paths.map(pathBounds);
  const treeSites = [
    [185.9,-97.4,1.44],[188,-101,1.26],[197.8,-108.4,1.6],[203.8,-109.2,1.33],
    [202.6,-102,1.12],[210.8,-109.1,1.72],[215.5,-101.0,1.12],[219,-109.4,1.36],
    [225.4,-108.4,1.46],[231.3,-108.9,1.52],[237.3,-105.4,1.26],[242,-97.8,1.3],[224.5,-87.8,1.11],
  ];
  for (const [x, z, scale] of treeSites) {
    const trunk = footprint(x, z, 0.28 * scale);
    if (!clear(trunk) || walks.some((r) => overlap(r, trunk))) continue;
    trees.push({ x, z, scale });
    solids.push(trunk);
  }
  const propFootprints: CityRect[] = [];
  const put = (model: ParkModel, rx: number, rz = rx, solid = true, keepOffPath = false) => {
    const r = footprint(model.x, model.z, rx, rz);
    if (!clear(r) || solids.some((p) => overlap(p, r)) || propFootprints.some((p) => overlap(p, r)) ||
      (keepOffPath && walks.some((p) => overlap(p, r)))) return;
    models.push(solid ? { ...model, collider: r } : model);
    if (solid) propFootprints.push(r);
  };
  // Keep the opening of each seating recess clear and face benches into its paved pocket.
  for (const [x, z, yaw] of [[206.4,-100.05,0.15],[208.9,-98.85,-Math.PI/2],[223.8,-103.2,0.1],[226.6,-102.3,-Math.PI/2]]) {
    put({ kind: "park-bench", x, y: 0.09, z, yaw }, 0.94, 0.43);
  }
  for (const x of [186.5, 192.2, 235, 241.2]) {
    put({ kind: "concrete-planter", x, y: 0.054, z: -88.1, yaw: Math.PI / 2 }, 0.41, 0.77);
  }
  for (const [x, z, yaw] of [[188.1,-90.2,Math.PI/2],[240.1,-90.5,-Math.PI/2],[198.9,-96.9,0], [227.5,-105.1,-Math.PI/2], [214.6,-98.75,Math.PI]]) {
    put({ kind: "street-lamp", x, y: 0.054, z, yaw }, 0.16);
  }
  // Compact play pocket on the street-side lawn. Main and rear paths stay in place.
  put({ kind:"playground-slide-tower",x:213.8,y:0.071,z:-90.7,yaw:0 },1.39,1.91,true,true);
  put({ kind:"playground-two-seat-swing",x:220.45,y:0.071,z:-89.8,yaw:0 },1.84,1.02,true,true);
  playSurface.push(oval(217.05,-90.15,7.15,2.9));
  for (const [x,z,scale] of [[187,-98.8,0.91],[201.8,-101.8,0.89],[233.9,-104.9,1.04],[242,-97,0.8]]) {
    put({kind:"tree-fern",x,y:0.064,z,yaw:x*.83,scale},0.24,0.24,true,true);
  }
  // Dense, staggered banks behind the rear path. Keep the two detailed owner
  // models as anchors and fill each bank with the lighter clump model.
  for (const [x,z,scale,hero] of [
    [207.1,-109.38,0.78,0],[208.22,-109.8,1.02,1],[209.3,-109.2,0.89,0],
    [208.16,-108.83,0.80,0],[211.92,-109.03,0.91,0],[213.13,-109.64,0.94,0],
    [214.21,-109.1,1.08,1],[215.42,-109.77,0.93,0],[216.54,-109.18,0.80,0],
    [229.5,-109.62,0.88,0],[230.57,-109.9,1.05,0],[232.24,-109.38,1.05,0],
    [233.45,-109.76,0.98,0],[234.62,-109.12,0.86,0],
  ]) {
    put({kind:hero ? "tee-bamboo" : "bamboo-clump",x,y:0.064,z,yaw:x*.76,scale},0.34,0.34,true,true);
  }
  // Full-height bananas tower over visitors; collision remains at the stems.
  for (const [x,z,scale] of [[185.1,-98.5,1.54],[212.6,-101.3,1.67],[234.5,-102.8,1.61]]) {
    put({kind:"tee-banana",x,y:0.064,z,yaw:x*.68,scale},0.31,0.31,true,true);
  }
  // Color is concentrated at both gates and the seating islands, not scattered on the lawn.
  beds.push(oval(186.65,-92.65,1.94,1.62), oval(240.6,-93.7,1.99,1.53));
  for (const [x,z,yaw,scale] of [
    [185.82,-91.65,.46,1.12],[186.92,-91.57,-.04,1.19],[187.96,-92,-.5,1.13],
    [188.03,-92.93,-1.3,1.04],[187.62,-93.75,.58,1.14],
    [186.54,-93.82,-.17,.97],[185.46,-93.4,-.47,1.06],[185.19,-92.49,-1.3,.91],[185.8,-94.8,-.61,1.05],
    [200.7,-101.35,.54,.92],[201.69,-100.95,.24,1.06],[202.78,-100.88,-.1,1.19],
    [203.87,-101.07,-.24,1.02],[204.73,-101.61,-.55,.94],[202.6,-102.96,.05,1.06],
    [210.25,-100.68,.58,.99],[211.33,-100.35,.35,1.02],[212.47,-100.01,-.18,1.18],
    [213.58,-100.15,-.18,1.13],[214.67,-100.39,-.44,1.02],[213.66,-102.48,.45,.94],
    [235.4,-101.86,.2,1.08],[236.38,-102.19,-.48,1.15],[237.05,-102.94,-.9,1.0],
    [239.37,-93.05,.54,1.04],[240.45,-92.57,-.08,1.14],[241.57,-92.79,-.44,1.14],
    [242.15,-93.68,-1.4,.97],[241.46,-94.58,.55,.97],[240.3,-94.66,-.14,1.12],[239.28,-94.22,-.64,1.03],
  ]) put({kind:"marigold-edging-row",x,y:0.064,z,yaw,scale},.51,.28,false,true);
  for (const [x,z,scale] of [
    [186.23,-92.76,.85],[187,-92.66,.81],[184.9,-95.7,.95],[185.77,-95.6,.78],
    [187.3,-99.7,.91],[186.56,-100.17,.85],[201.75,-102.49,.82],[202.63,-102.16,.84],
    [203.52,-102.53,.89],[211.1,-101.47,.78],[212.01,-101.94,.92],[212.94,-102.33,.84],[214.45,-101.76,.91],
    [233.32,-103.46,.77],[234.03,-103.67,.94],[235.44,-103.08,.82],[236.32,-103.94,.93],[235.8,-104.73,.86],
    [239.97,-93.73,.78],[240.75,-93.49,.86],[241.12,-94.03,.75],
  ]) put({kind:"red-rose-bush",x,y:0.064,z,yaw:(x-z)*1.1,scale},.47,.44,false,true);
  for (const [cx, cz, rx, rz, count] of [[187,-97.6,2.05,4.15,10],[202.5,-102,2.4,0.85,6],
    [212.6,-101.15,2.9,1.24,8],[235,-103.4,2.5,2.2,9],[221.5,-109.15,14.7,0.95,18]]) {
    for (let i = 0; i < count; i += 1) {
      const a = i * 2.39996;
      const radius = Math.sqrt((i + 0.5) / count);
      const x = cx + Math.cos(a) * radius * rx;
      const z = cz + Math.sin(a) * radius * rz;
      if (walks.some(r => overlap(r, footprint(x,z,0.42)))) continue;
      put({ kind: "heliconia-clump", x, y: 0.064, z, yaw: a, scale: 0.58 + (i % 5) * 0.16 }, 0.3, 0.30, false);
    }
  }
  return { lawn, paths, edging, beds, playSurface, trees, models, solids };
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
