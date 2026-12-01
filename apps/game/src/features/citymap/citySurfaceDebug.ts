import * as THREE from "three";
import type { City } from "./cityGen";
import { CITY_SURFACE_CELL_METERS } from "./citySurface";
import type { CitySurface } from "./citySurface";
import type { RoadEdge } from "../testbus/openworld/traffic/types";
import { sampleEdge } from "../testbus/openworld/traffic/roadGraph";
import type { UrbanAuditResult } from "./cityUrbanAudit";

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

/** Single batched LineSegments per category; instantiates only when requested in a dev build. */
export function makeCityUrbanAuditOverlay(surface: CitySurface, edges: readonly RoadEdge[], result: UrbanAuditResult) {
  const root = new THREE.Group();
  root.name = "saigon-urban-audit";
  type P = { x: number; z: number };
  const segment = (a: P, b: P, y: number) => [a.x, y, a.z, b.x, y, b.z];
  const path = (points: readonly P[], y: number, closed = false) =>
    points.flatMap((p, i) => i + 1 < points.length || closed ? segment(p, points[(i + 1) % points.length], y) : []);
  const add = (name: string, color: number, positions: number[]) => {
    if (!positions.length) return;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    const mesh = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color, depthTest: false, depthWrite: false }));
    mesh.name = name;
    mesh.renderOrder = 62;
    root.add(mesh);
  };
  const outline = ({ x0, x1, z0, z1 }: { x0: number; x1: number; z0: number; z1: number }) =>
    [{ x: x0, z: z0 }, { x: x1, z: z0 }, { x: x1, z: z1 }, { x: x0, z: z1 }];
  const linesFromPolygons = (polygons: Iterable<readonly (readonly [number, number])[]>, y: number) =>
    Array.from(polygons, (polygon) => path(polygon.map(([x, z]) => ({ x, z })), y, true)).flat();
  add("Road centerlines", 0x3999ff, surface.segments.flatMap(({ a, b }) => segment({ x: a[0], z: a[1] }, { x: b[0], z: b[1] }, .32)));
  add("Street clearance reservations", 0x5e44a3, linesFromPolygons([...surface.reservations.values()].flat(), .30));
  add("Sidewalks", 0x488a83, linesFromPolygons([...surface.tiles.values()].flatMap((tile) => tile.sidewalk), .31));
  add("Directed vehicle lanes", 0x00dfff, edges.flatMap((edge) => {
    if (!Number.isFinite(edge.length) || edge.length <= .1) return [];
    const points: number[] = [];
    for (const lat of new Set([0, ...edge.carLaneOffsets])) {
      const a = sampleEdge(edge, 0, lat), b = sampleEdge(edge, edge.length, lat);
      points.push(...segment(a, b, .43));
      const spacing = Math.max(10, edge.length / 8);
      for (let at = Math.min(edge.length / 2, 6); at < edge.length - .3; at += spacing) {
        const head = sampleEdge(edge, at, lat), base = sampleEdge(edge, Math.max(0, at - .9), lat);
        points.push(...segment(head, { x: base.x + edge.rx * .44, z: base.z + edge.rz * .44 }, .43),
          ...segment(head, { x: base.x - edge.rx * .44, z: base.z - edge.rz * .44 }, .43));
      }
    }
    return points;
  }));
  add("Intersection movement boundaries", 0xefd47f, result.intersectionFootprints.flatMap(({ points }) => path(points, .46, true)));
  add("Vehicle turn paths", 0xff6948, result.movements.flatMap((m) => path(m.lut, .45)));
  add("Pedestrian routes and registered zebra crossings", 0x69ff67, [
    ...result.pedestrianPaths.flatMap((p) => path(p.route, .51)),
    ...result.crossings.flatMap((c) => segment(c.a, c.b, .51)),
  ]);
  add("Building footprints", 0xc2cad8, result.footprints.filter((f) => f.kind === "building").flatMap((f) => path(outline(f), .36, true)));
  add("Preserved authored footprints", 0x6196aa, result.footprints.filter((f) => f.kind === "protected").flatMap((f) => path(outline(f), .37, true)));
  add("Median footprints", 0xf9d566, result.footprints.filter((f) => f.kind === "median").flatMap((f) => path(outline(f), .4, true)));
  const markers = (severity: "error" | "review", r: number) => result.issues.filter((issue) => issue.severity === severity).flatMap(({ x, z }) => [
    ...segment({ x: x - r, z: z - r }, { x: x + r, z: z + r }, .61),
    ...segment({ x: x + r, z: z - r }, { x: x - r, z: z + r }, .61),
  ]);
  add("Urban audit: review", 0xffbc52, markers("review", .56));
  add("Urban audit: verified conflicts", 0xff285d, markers("error", .9));
  return root;
}
