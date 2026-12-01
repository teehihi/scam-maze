import type { CityRect, CityStreet } from "./cityGen";
import { urbanRoadProfile } from "./roadSpec";

export interface RoadNetworkAnalysis {
  componentCount: number;
  components: string[][];
  connectedPairs: number;
  isolatedEndpoints: Array<{ streetId: string; end: "start" | "end"; x: number; z: number }>;
}

const pointSegmentDistance = (x: number, z: number, a: [number, number], b: [number, number]) => {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const lenSq = dx * dx + dz * dz;
  const t = lenSq > 1e-8 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / lenSq)) : 0;
  const px = a[0] + dx * t;
  const pz = a[1] + dz * t;
  return { x: px, z: pz, distance: Math.hypot(x - px, z - pz) };
};

function segmentsConnect(a0: [number, number], a1: [number, number], b0: [number, number], b1: [number, number], tolerance = 0.75) {
  const ax = a1[0] - a0[0];
  const az = a1[1] - a0[1];
  const bx = b1[0] - b0[0];
  const bz = b1[1] - b0[1];
  const den = ax * bz - az * bx;
  if (Math.abs(den) < 1e-7) {
    return pointSegmentDistance(a0[0], a0[1], b0, b1).distance <= tolerance
      || pointSegmentDistance(a1[0], a1[1], b0, b1).distance <= tolerance
      || pointSegmentDistance(b0[0], b0[1], a0, a1).distance <= tolerance
      || pointSegmentDistance(b1[0], b1[1], a0, a1).distance <= tolerance;
  }
  const t = ((b0[0] - a0[0]) * bz - (b0[1] - a0[1]) * bx) / den;
  const u = ((b0[0] - a0[0]) * az - (b0[1] - a0[1]) * ax) / den;
  const ta = tolerance / Math.max(1, Math.hypot(ax, az));
  const tb = tolerance / Math.max(1, Math.hypot(bx, bz));
  return t >= -ta && t <= 1 + ta && u >= -tb && u <= 1 + tb;
}

function roadStreetsConnect(a: CityStreet, b: CityStreet) {
  for (let i = 1; i < a.points.length; i += 1) {
    for (let j = 1; j < b.points.length; j += 1) {
      if (segmentsConnect(a.points[i - 1], a.points[i], b.points[j - 1], b.points[j])) return true;
    }
  }
  return false;
}

/** Reused in the iterative repair pass, which only needs endpoints, not every street pair. */
function findUnconnectedRoadEnds(streets: readonly CityStreet[]): RoadNetworkAnalysis["isolatedEndpoints"] {
  const cellMeters = 32;
  const tolerance = .75;
  const bins = new Map<string, Array<{ street: CityStreet; a:[number,number]; b:[number,number] }>>();
  const key = (x:number,z:number) => `${Math.floor(x/cellMeters)}:${Math.floor(z/cellMeters)}`;
  for (const street of streets) {
    for (let i=1;i<street.points.length;i++) {
      const a=street.points[i-1], b=street.points[i], entry={street,a,b};
      for(let x=Math.floor((Math.min(a[0],b[0])-tolerance)/cellMeters);x<=Math.floor((Math.max(a[0],b[0])+tolerance)/cellMeters);x++){
        for(let z=Math.floor((Math.min(a[1],b[1])-tolerance)/cellMeters);z<=Math.floor((Math.max(a[1],b[1])+tolerance)/cellMeters);z++){
          const k=`${x}:${z}`, bin=bins.get(k);
          if(bin)bin.push(entry);else bins.set(k,[entry]);
        }
      }
    }
  }
  return streets.flatMap(street=>(["start","end"] as const).flatMap(end=>{
    const p=end==="start"?street.points[0]:street.points.at(-1)!;
    const [x,z]=p;
    const connected=bins.get(key(x,z))?.some(e=>e.street!==street&&pointSegmentDistance(x,z,e.a,e.b).distance<=tolerance);
    return connected?[]:[{streetId:street.id,end,x,z}];
  }));
}

export function analyzeRoadNetwork(streets: readonly CityStreet[]): RoadNetworkAnalysis {
  const parent = streets.map((_, index) => index);
  const find = (index: number): number => parent[index] === index ? index : (parent[index] = find(parent[index]));
  const join = (a: number, b: number) => { parent[find(a)] = find(b); };
  let connectedPairs = 0;
  for (let i = 0; i < streets.length; i += 1) {
    for (let j = i + 1; j < streets.length; j += 1) {
      if (!roadStreetsConnect(streets[i], streets[j])) continue;
      connectedPairs += 1;
      join(i, j);
    }
  }
  const groups = new Map<number, string[]>();
  streets.forEach((street, index) => {
    const root = find(index);
    const group = groups.get(root);
    if (group) group.push(street.id);
    else groups.set(root, [street.id]);
  });

  const isolatedEndpoints = findUnconnectedRoadEnds(streets);
  return { componentCount: groups.size, components: [...groups.values()], connectedPairs, isolatedEndpoints };
}

interface RoadPoint { x: number; z: number }

function pointBlocked(a: RoadPoint, b: RoadPoint, width: number, blockers: readonly CityRect[]) {
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const samples = Math.max(1, Math.ceil(len / 2));
  for (let i = 0; i <= samples; i += 1) {
    const t = i / samples;
    const x = a.x + (b.x - a.x) * t;
    const z = a.z + (b.z - a.z) * t;
    if (blockers.some((r) => x > r.x0 - width / 2 && x < r.x1 + width / 2 && z > r.z0 - width / 2 && z < r.z1 + width / 2)) return true;
  }
  return false;
}

/** Exact bridge between endpoints for a level, orthogonal corridor. Using its
 * whole width catches thin or just-off-center obstacles between raster samples. */
function extensionIsBlocked(a:RoadPoint,b:RoadPoint,half:number,blockers:readonly CityRect[]){
  const eastWest=Math.abs(a.x-b.x)>=Math.abs(a.z-b.z);
  const r={x0:Math.min(a.x,b.x)-(eastWest?0:half),x1:Math.max(a.x,b.x)+(eastWest?0:half),
    z0:Math.min(a.z,b.z)-(eastWest?half:0),z1:Math.max(a.z,b.z)+(eastWest?half:0)};
  return blockers.some(v=>r.x0<v.x1&&r.x1>v.x0&&r.z0<v.z1&&r.z1>v.z0);
}

/** Extend unconnected orthogonal street ends into the nearest safe intersection. */
export function connectRoadNetwork(
  input: readonly CityStreet[],
  blockers: readonly CityRect[],
  options: { maxExtensionMeters?: number; maxConnections?: number; frame?: CityRect; pinnedStarts?: ReadonlySet<string>; pinnedStreets?:ReadonlySet<string>; strictClearance?:boolean } = {},
): CityStreet[] {
  const streets = [...input];
  const maxExtensionMeters = options.maxExtensionMeters ?? 120;
  const maxConnections = options.maxConnections ?? 180;
  const extended: CityStreet[] = [];

  while (extended.length < maxConnections) {
    const endpoints = findUnconnectedRoadEnds(streets);
    if (!endpoints.length) break;
    let best: { street: CityStreet; end: "start" | "end"; point: [number, number]; score: number } | null = null;

    for (const endpoint of endpoints) {
      if (options.pinnedStreets?.has(endpoint.streetId) || endpoint.end === "start" && options.pinnedStarts?.has(endpoint.streetId)) continue;
      const fromStreet = streets.find((street) => street.id === endpoint.streetId);
      if (!fromStreet || fromStreet.points.length !== 2) continue;
      const from = { x: endpoint.x, z: endpoint.z };
      const opposite = endpoint.end === "start" ? fromStreet.points[1] : fromStreet.points[0];
      const extendX = Math.abs(fromStreet.points[0][0] - fromStreet.points[1][0]) >= Math.abs(fromStreet.points[0][1] - fromStreet.points[1][1]);
      const outwardX = endpoint.end === "start" ? from.x - opposite[0] : from.x - opposite[0];
      const outwardZ = endpoint.end === "start" ? from.z - opposite[1] : from.z - opposite[1];
      for (const targetStreet of streets) {
        if (targetStreet === fromStreet) continue;
        if(options.strictClearance && fromStreet.klass!=="alley"&&targetStreet.klass==="alley")continue;
        for (let i = 1; i < targetStreet.points.length; i += 1) {
          const a = targetStreet.points[i - 1];
          const b = targetStreet.points[i];
          const targetHorizontal = Math.abs(a[1] - b[1]) < 0.75;
          const targetVertical = Math.abs(a[0] - b[0]) < 0.75;
          let point: [number, number] | null = null;
          if (extendX && targetVertical && from.z >= Math.min(a[1], b[1]) - 0.5 && from.z <= Math.max(a[1], b[1]) + 0.5) {
            point = [a[0], from.z];
          } else if (!extendX && targetHorizontal && from.x >= Math.min(a[0], b[0]) - 0.5 && from.x <= Math.max(a[0], b[0]) + 0.5) {
            point = [from.x, a[1]];
          }
          if (!point) continue;
          const dx = point[0] - from.x;
          const dz = point[1] - from.z;
          const distance = Math.hypot(dx, dz);
          if (distance < 2 || distance > maxExtensionMeters || dx * outwardX + dz * outwardZ <= 0.5) continue;
          if (options.frame && (point[0] < options.frame.x0 - 2 || point[0] > options.frame.x1 + 2 || point[1] < options.frame.z0 - 2 || point[1] > options.frame.z1 + 2)) continue;
          const width = Math.min(fromStreet.widthM, targetStreet.widthM);
          const end={x:point[0],z:point[1]};
          if(options.strictClearance
            ? extensionIsBlocked(from,end,fromStreet.widthM/2+urbanRoadProfile(fromStreet).sidewalkM,blockers)
            : pointBlocked(from,end,width,blockers))continue;
          const score = distance + (fromStreet.klass === "alley" ? 3 : 0) - (targetStreet.klass === "avenue" ? 0.4 : 0);
          if (!best || score < best.score) best = { street: fromStreet, end: endpoint.end, point, score };
        }
      }
    }

    if (!best) break;
    if (best.end === "start") best.street.points[0] = best.point;
    else best.street.points[1] = best.point;
    extended.push(best.street);
  }

  return [...new Set(extended)];
}

