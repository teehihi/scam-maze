import * as THREE from "three";
import type { City } from "./cityGen";
import { CITY_SURFACE_CELL_METERS } from "./citySurface";
import type { CitySurface } from "./citySurface";

export function makeCitySurfaceDebug(
  city: City, surface: CitySurface, audit: ReturnType<CitySurface["audit"]>,
  rejected: readonly { x: number; z: number }[],
  lights: readonly { x: number; z: number }[],
  mode: string,
  traffic: readonly { start: { x: number; z: number }; end: { x: number; z: number } }[] = [],
  junctions: readonly { x: number; z: number }[] = [],
) {
  const root = new THREE.Group();
  root.name = "saigon-road-audit";
  function lines(name: string, color: number, positions: number[]) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    const mesh = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color, depthTest: false }));
    mesh.renderOrder = 60;
    mesh.name = name;
    root.add(mesh);
  }
  function crosses(points: readonly { x: number; z: number }[], radius: number) {
    return points.flatMap(({ x, z }) => [x - radius, 0.29, z, x + radius, 0.29, z, x, 0.29, z - radius, x, 0.29, z + radius]);
  }
  if (mode === "network" || mode === "all") {
    lines("Road centerlines", 0x60cbff, surface.segments.flatMap(({ a, b }) => [a[0], 0.31, a[1], b[0], 0.31, b[1]]));
    for (const kind of ["asphalt", "sidewalk"] as const) {
      const polygons = [...surface.tiles.values()].flatMap((tile) => tile[kind]);
      lines(kind, kind === "asphalt" ? 0xf6dc5f : 0x4ff29b, polygons.flatMap((polygon) =>
        polygon.flatMap(([x, z], i) => {
          const [bx, bz] = polygon[(i + 1) % polygon.length];
          return [x, 0.26, z, bx, 0.26, bz];
        })));
    }
    lines("Road reservations before clipping", 0xb57df0, [...surface.reservations.values()].flatMap((polygons) =>
      polygons.flatMap((p) => p.flatMap(([x,z], i) => {
        const [bx, bz] = p[(i + 1) % p.length];
        return [x, 0.28, z, bx, 0.28, bz];
      }))));
  }
  if (mode === "traffic" || mode === "all") {
    lines("Active travel lanes", 0x95e5ff, traffic.flatMap(({ start, end }) => [start.x, 0.39, start.z, end.x, 0.39, end.z]));
    lines("Registered junctions", 0xfbf89e, crosses(junctions, 1.4));
  }
  if (mode === "chunks" || mode === "all") {
    const m = CITY_SURFACE_CELL_METERS;
    lines("Surface tessellation cells", 0x84909c, [...surface.tiles.keys()].flatMap((cell) => {
      const [ix, iz] = cell.split(":").map(Number);
      const x = ix * m, z = iz * m;
      return [x, 0.38, z, x + m, 0.38, z, x, 0.38, z, x, 0.38, z + m];
    }));
  }
  if (mode === "placement" || mode === "all") {
    lines("Building footprints and frontage", 0x91b5e8, city.buildings.filter((b) => !b.walkable).flatMap((b) => {
      const x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2;
      const a = b.facing === "e" ? b.x1 + 2 : b.facing === "w" ? b.x0 - 2 : x;
      const f = b.facing === "s" ? b.z1 + 2 : b.facing === "n" ? b.z0 - 2 : z;
      return [
        b.x0, 0.32, b.z0, b.x1, 0.32, b.z0, b.x1, 0.32, b.z0, b.x1, 0.32, b.z1,
        b.x1, 0.32, b.z1, b.x0, 0.32, b.z1, b.x0, 0.32, b.z1, b.x0, 0.32, b.z0,
        x, 0.32, z, a, 0.32, f,
      ];
    }));
    lines("Rejected utility poles", 0xee80ab, crosses(rejected, 0.5));
    lines("Streetlight positions and ground coverage", 0xffbf46, lights.flatMap(({ x, z }) => {
      const points = Array.from({ length: 12 }, (_, i) => {
        const t = i * Math.PI / 6;
        return [x + Math.cos(t) * 11, 0.34, z + Math.sin(t) * 11];
      });
      return [...crosses([{ x, z }], 0.8), ...points.flatMap((p, i) => [...p, ...points[(i + 1) % points.length]])];
    }));
  }
  lines("Missing asphalt samples", 0xff455c, crosses(audit.missing, 0.45));
  lines("Blocked reservations (existing solid)", 0xff9d59, crosses(audit.blocked, 0.35));
  return root;
}

export interface CityCameraCheckpoint { id: string; x: number; z: number; yaw: number; hour?: number }

export function cityCameraCheckpoints(city: City, surface: CitySurface): CityCameraCheckpoint[] {
  const poses: CityCameraCheckpoint[] = [
    { id: "nguyen-trai", x: -98, z: 56, yaw: 0.9 },
    { id: "ly-thai-to", x: -6, z: -70, yaw: Math.PI },
    { id: "ly-thai-to-south", x: -6, z: 43, yaw: Math.PI },
    { id: "long-q9-east-turn", x: 117, z: -70.8, yaw: -Math.PI / 2 },
    { id: "long-q9-crosswalk", x: 152, z: -71.2, yaw: -Math.PI / 2 },
  ];
  const count = new Map<string, number>();
  for (const segment of surface.segments) {
    if (segment.length < 14 || segment.street.klass === "bridge") continue;
    const x = segment.a[0] + segment.ux * segment.length * 0.44;
    const z = segment.a[1] + segment.uz * segment.length * 0.44;
    if (!surface.onSurface(x, z)) continue;
    const district = city.districts.find((d) => d.tiles.some((r) =>
      x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1));
    const group = segment.street.klass === "alley" ? "alley"
      : segment.street.klass === "avenue" ? "avenue"
      : district?.klass === "market" || district?.klass === "tourist" ? "commercial" : "residential";
    const n = count.get(group) ?? 0;
    if (n >= (group === "commercial" || group === "alley" ? 3 : 5)) continue;
    if (poses.some((p) => Math.hypot(p.x - x, p.z - z) < 23)) continue;
    count.set(group, n + 1);
    const yaw = Math.atan2(-segment.ux, -segment.uz);
    poses.push({ id: `${group}-${n + 1}`, x, z, yaw });
    if (group === "avenue" && n < 3) poses.push({ id: `night-${n + 1}`, x, z, yaw, hour: 22 });
  }
  return poses;
}
