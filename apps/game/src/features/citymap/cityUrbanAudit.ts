import { isLttSurveyTailAsphalt } from "./cityLttSouthSeam";
import { sampleEdge } from "../testbus/openworld/traffic/roadGraph";
import type { CrosswalkSpec, IntersectionSpec, RoadEdge, TurnArc, Vec2 } from "../testbus/openworld/traffic/types";
import type { City, CityPropKind, CityRect } from "./cityGen";
import { CITY_SURFACE_CELL_METERS, type CitySurface, type SurfacePoint } from "./citySurface";

export type UrbanIssueCode =
  | "road-building-overlap" | "road-prop-overlap" | "protected-road-reservation"
  | "disconnected-road" | "unresolved-street-end" | "invalid-dead-end" | "lane-off-asphalt" | "broken-lane"
  | "invalid-intersection" | "missing-movement" | "misaligned-signal"
  | "invalid-crossing" | "blocked-pedestrian-access" | "invalid-median-opening"
  | "turn-collision" | "turn-off-asphalt" | "navigation-trap";
export interface UrbanIssue extends Vec2 {
  code: UrbanIssueCode;
  severity: "error" | "review";
  id: string;
  detail: string;
}
export interface UrbanAuditFootprint extends CityRect {
  id: string;
  source?: "planned";
  kind: "building" | "protected" | "prop" | "median" | "other";
}
export interface UrbanAuditSignal extends Vec2 {
  intersectionId: string;
  edgeId: string;
  /** Actual forward face when known; points toward oncoming traffic. */
  faceX?: number;
  faceZ?: number;
  /** True when protected surroundings have an independent pavement renderer. */
  authored?: boolean;
}
export interface UrbanPedestrianPath { id: string; route: readonly Vec2[] }
interface AuditGraph {
  edges: ReadonlyMap<string, RoadEdge>;
  turns: ReadonlyMap<string, TurnArc>;
  intersections: ReadonlyMap<string, IntersectionSpec>;
  crosswalks: ReadonlyMap<string, CrosswalkSpec>;
}
interface AuditNetwork {
  edgeIds: readonly string[];
  intersectionIds: readonly string[];
  crosswalkIds: readonly string[];
  bus06Connector?: {
    readonly edgeIds:readonly string[];
    readonly cityEdgeIds:readonly string[];
    readonly surveyTailAligned?:boolean;
  } | null;
}
interface AuditInputs {
  city: Pick<City, "buildings" | "props"> & {
    urbanRoadPlan?: {
      ends: readonly { streetId: string; end: "start" | "end"; at: SurfacePoint; kind: string }[];
    };
  };
  surface: Pick<CitySurface, "onSurface" | "intersectsReservation"> & Partial<Pick<CitySurface, "tiles">>;
  graph: AuditGraph;
  network: AuditNetwork;
  protectedAt?: (x: number, z: number) => boolean;
  footprints?: readonly UrbanAuditFootprint[];
  signals?: readonly UrbanAuditSignal[];
  pedestrianPaths?: readonly UrbanPedestrianPath[];
  /** Map-boundary exits or intentionally local terminal edges defined by the upstream graph. */
  intentionalTerminals?: ReadonlySet<string>;
}
const PROP_RADIUS: Partial<Record<CityPropKind, number>> = {
  tree: 0.22, lamp: 0.18, bin: 0.25, moto: 0.33, stall: 0.52, hoarding: 0.22,
  tank: 0.35, shrine: 0.35, sign: 0.12,
};
const center = ({ x0, x1, z0, z1 }: CityRect): Vec2 => ({ x: (x0 + x1) / 2, z: (z0 + z1) / 2 });
const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);
const validPoint = (p: Vec2) => Number.isFinite(p.x) && Number.isFinite(p.z);
const between = (a: Vec2, b: Vec2, t: number): Vec2 => ({ x: a.x + t * (b.x - a.x), z: a.z + t * (b.z - a.z) });

/** Earliest point on the segment inside an expanded footprint; no miss between samples. */
export function firstFootprintHit(a: Vec2, b: Vec2, r: CityRect, padding = 0): Vec2 | undefined {
  let lo = 0, hi = 1;
  for (const [p, q, low, high] of [[a.x, b.x, r.x0 - padding, r.x1 + padding], [a.z, b.z, r.z0 - padding, r.z1 + padding]]) {
    const d = q - p;
    if (Math.abs(d) < 1e-8) {
      if (p < low || p > high) return;
    } else {
      const t0 = (low - p) / d, t1 = (high - p) / d;
      lo = Math.max(lo, Math.min(t0, t1));
      hi = Math.min(hi, Math.max(t0, t1));
      if (lo > hi) return;
    }
  }
  return between(a, b, lo);
}

function footprintIndex(values: UrbanAuditFootprint[]) {
  const tiles = new Map<string, UrbanAuditFootprint[]>();
  const visit = (r: CityRect, f: (key: string) => void) => {
    for (let x = Math.floor(r.x0 / 24); x <= Math.floor(r.x1 / 24); x++)
      for (let z = Math.floor(r.z0 / 24); z <= Math.floor(r.z1 / 24); z++) f(`${x}:${z}`);
  };
  for (const value of values) visit(value, (key) => {
    const group = tiles.get(key);
    if (group) group.push(value);
    else tiles.set(key, [value]);
  });
  return (a: Vec2, b: Vec2, pad: number) => {
    const matches = new Set<UrbanAuditFootprint>();
    visit({ x0: Math.min(a.x, b.x) - pad, x1: Math.max(a.x, b.x) + pad,
      z0: Math.min(a.z, b.z) - pad, z1: Math.max(a.z, b.z) + pad }, (key) => {
      for (const value of tiles.get(key) ?? []) matches.add(value);
    });
    return matches;
  };
}


/** Clip an asphalt polygon to an actual blocker footprint, then measure intersection area. */
function pavedFootprintOverlap(surface: AuditInputs["surface"], rect: CityRect) {
  if (!surface.tiles) return false;
  const m = CITY_SURFACE_CELL_METERS;
  const areaInside = (polygon: readonly SurfacePoint[]) => {
    let points = Array.from(polygon);
    for (const [axis, bound, side] of [[0, rect.x0, 1], [0, rect.x1, -1], [1, rect.z0, 1], [1, rect.z1, -1]] as const) {
      if (!points.length) return 0;
      const clipped: SurfacePoint[] = [];
      for (let i = 0; i < points.length; i++) {
        const a = points[i], b = points[(i + 1) % points.length];
        const ina = (a[axis] - bound) * side >= 0, inb = (b[axis] - bound) * side >= 0;
        if (ina) clipped.push(a);
        if (ina !== inb) {
          const t = (bound - a[axis]) / (b[axis] - a[axis]);
          clipped.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
        }
      }
      points = clipped;
    }
    return Math.abs(points.reduce((sum, a, i) => {
      const b = points[(i + 1) % points.length];
      return sum + a[0] * b[1] - a[1] * b[0];
    }, 0)) / 2;
  };
  let area = 0;
  for (let x = Math.floor(rect.x0 / m); x <= Math.floor(rect.x1 / m); x++)
    for (let z = Math.floor(rect.z0 / m); z <= Math.floor(rect.z1 / m); z++) {
      for (const p of surface.tiles.get(`${x}:${z}`)?.asphalt ?? []) {
        area += areaInside(p);
        if (area > .035) return true;
      }
    }
  return false;
}

function roadSamples(a: Vec2, b: Vec2, step: number): Vec2[] {
  const n = Math.max(1, Math.ceil(dist(a, b) / step));
  return Array.from({ length: n + 1 }, (_, i) => between(a, b, i / n));
}

const hasSeparateSignalPhase = (a: TurnArc, b: TurnArc) => a.axis !== b.axis;

/** Read-only and called on demand; no validation or new objects in the gameplay update loop. */
export function auditCityUrbanNetwork(input: AuditInputs) {
  const { city, graph, network, surface, protectedAt = () => false } = input;
  const seam = network.bus06Connector;
  const onAuthoredSeam = (x:number,z:number,...edges:string[]) =>
    seam?.surveyTailAligned === true && isLttSurveyTailAsphalt(x,z) &&
    edges.some(id=>seam.edgeIds.includes(id)||seam.cityEdgeIds.includes(id));
  const issues: UrbanIssue[] = [];
  const keys = new Set<string>();
  const add = (code: UrbanIssueCode, severity: UrbanIssue["severity"], id: string, at: Vec2, detail: string) => {
    const key = `${code}:${id}`;
    if (keys.has(key)) return;
    keys.add(key);
    issues.push({ code, severity, id, x: at.x, z: at.z, detail });
  };
  const footprints: UrbanAuditFootprint[] = [
    ...city.buildings.filter((b) => !b.walkable).map((b) => ({ ...b, kind: "building" as const })),
    ...(input.footprints ?? []),
  ];
  city.props.forEach((prop, index) => {
    const radius = PROP_RADIUS[prop.kind];
    if (!radius) return;
    footprints.push({ id: `prop:${prop.kind}:${index}`, kind: "prop", source: "planned", x0: prop.x - radius, x1: prop.x + radius,
      z0: prop.z - radius, z1: prop.z + radius });
  });
  const byPosition = footprintIndex(footprints);
  for (const f of footprints) {
    if (!surface.intersectsReservation(f)) continue;
    if (f.kind === "protected") {
      add("protected-road-reservation", "review", f.id, center(f), "Planned clearance overlaps protected authored geometry; confirm its active lanes separately.");
    } else if (f.kind === "building" || f.kind === "prop") {
      const paved = f.source !== "planned" && pavedFootprintOverlap(surface, f);
      add(f.kind === "building" ? "road-building-overlap" : "road-prop-overlap", paved ? "error" : "review", f.id, center(f),
        paved ? "Rendered asphalt polygon also intersects this footprint."
          : "Reserved road surface touches footprint; verify parcel clearance even if clipping hides the asphalt.");
    }
  }

  for (const end of city.urbanRoadPlan?.ends ?? []) {
    if (end.kind === "unresolved") add("unresolved-street-end", "review", `${end.streetId}:${end.end}`,
      { x: end.at[0], z: end.at[1] }, "Planned road ends without classified junction, authored handoff, map exit or intentional terminus.");
  }

  const trackedEdges = new Set(network.edgeIds);
  const trackedJunctions = new Set(network.intersectionIds);
  const byIncoming = new Map<string, RoadEdge[]>();
  const byLeaving = new Map<string, RoadEdge[]>();
  const append = (index: Map<string, RoadEdge[]>, id: string, edge: RoadEdge) => {
    const entries = index.get(id);
    if (entries) entries.push(edge);
    else index.set(id, [edge]);
  };
  const neighbors = new Map<string, string[]>();
  const reverse = new Map<string, string[]>();
  const activeEnds = new Set<string>();
  const missingTurnIds = new Set<string>();
  for (const edge of graph.edges.values()) {
    append(byIncoming, edge.toNode, edge);
    append(byLeaving, edge.fromNode, edge);
    const connected: string[] = [];
    for (const id of edge.outgoingTurns) {
      const turn = graph.turns.get(id), to = turn && graph.edges.get(turn.toEdgeId);
      if (!turn || !to || turn.fromEdgeId !== edge.id || !graph.intersections.has(turn.intersectionId)
        || (trackedEdges.has(edge.id) && (dist(edge.end, turn.p0) > 0.125 || dist(to.start, turn.p3) > 0.125))) {
        if (trackedEdges.has(edge.id)) add("broken-lane", "error", id, edge.end, "Outgoing turn is missing, attached to the wrong edge, or detached from the lane endpoints.");
        missingTurnIds.add(id);
        continue;
      }
      connected.push(to.id);
      const previous = reverse.get(to.id);
      if (previous) previous.push(edge.id);
      else reverse.set(to.id, [edge.id]);
    }
    neighbors.set(edge.id, connected);
    if (!trackedEdges.has(edge.id)) continue;
    if (input.intentionalTerminals?.has(edge.id) || input.intentionalTerminals?.has(edge.toNode)) activeEnds.add(edge.id);
    if (!connected.length && !activeEnds.has(edge.id)) {
      add("invalid-dead-end", "error", edge.id, edge.end, "Vehicle edge has no registered exit or verified turnaround.");
    }
    if (!validPoint(edge.start) || !validPoint(edge.end) || !(edge.length > .1)) {
      add("broken-lane", "error", edge.id, validPoint(edge.start) ? edge.start : { x: 0, z: 0 }, "Invalid lane geometry.");
      continue;
    }
    // A 0.3 m probe certifies the lane center; clearance points away from the center
    // are reviewed as envelopes because narrow motorcycle-only lanes share space differently.
    for (const lat of new Set([0, ...edge.carLaneOffsets])) {
      const a = sampleEdge(edge, 0, lat), b = sampleEdge(edge, edge.length, lat);
      const gap = roadSamples(a, b, 2).find(({ x, z }) => !protectedAt(x, z) && !surface.onSurface(x, z) && !onAuthoredSeam(x,z,edge.id));
      if (gap) add("lane-off-asphalt", "error", edge.id, gap, "Active lane has no pavement in the generated renderer.");
      for (const f of byPosition(a, b, .3)) {
        const hit = firstFootprintHit(a, b, f, .3);
        if (!hit) continue;
        const code = f.kind === "prop" || f.kind === "median" || f.kind === "other" ? "road-prop-overlap" : "road-building-overlap";
        add(code, f.source === "planned" ? "review" : "error", `${edge.id}/${f.id}`, hit,
          `Active lane overlaps a ${f.source === "planned" ? "planned " : ""}${f.kind} footprint (${f.id}).`);
      }
    }
  }
  for (const id of trackedEdges) if (!graph.edges.has(id)) {
    add("broken-lane", "error", id, { x: 0, z: 0 }, "Registered active lane is absent from the traffic graph.");
  }

  // Weak components of registered *valid* navigation, using authored edges as
  // possible bridges; generated scenery and foot alleys do not become false islands.
  const components: string[][] = [];
  const visited = new Set<string>();
  for (const id of trackedEdges) {
    if (visited.has(id) || !graph.edges.has(id)) continue;
    const queue = [id], cityEdges: string[] = [];
    visited.add(id);
    for (let i = 0; i < queue.length; i++) {
      const edge = queue[i];
      if (trackedEdges.has(edge)) cityEdges.push(edge);
      for (const next of [...(neighbors.get(edge) ?? []), ...(reverse.get(edge) ?? [])]) {
        if (!visited.has(next)) { visited.add(next); queue.push(next); }
      }
    }
    components.push(cityEdges);
  }
  components.sort((a, b) => b.length - a.length);
  for (const component of components.slice(1)) {
    const representative = graph.edges.get(component[0])!;
    add("disconnected-road", "error", representative.id, representative.start,
      `Disconnected active component: ${component.length} generated edges.`);
  }

  // Detect structural circulation traps, not live driver deadlock. A state from
  // which no valid route reaches an intentional exit or a substantial connected
  // circulation loop remains a candidate for runtime/manual follow-up.
  const canCirculate = new Set(activeEnds);
  const exits = [...activeEnds];
  for (const [id, next] of neighbors) {
    const edge = graph.edges.get(id)!;
    if (next.length >= 2 && (!trackedEdges.has(id) || next.some((to) =>
      graph.edges.get(to)?.toNode !== edge.fromNode))) {
      canCirculate.add(id);
      exits.push(id);
    }
  }
  for (let i = 0; i < exits.length; i++) {
    for (const prev of reverse.get(exits[i]) ?? []) if (!canCirculate.has(prev)) {
      canCirculate.add(prev);
      exits.push(prev);
    }
  }
  let trapCandidates = 0;
  for (const id of trackedEdges) {
    const edge = graph.edges.get(id);
    if (!edge || canCirculate.has(id) || !neighbors.get(id)?.length) continue;
    trapCandidates++;
    add("navigation-trap", "review", id, edge.end, "No path to an intentional exit or onward branch; inspect local isolated circuits/driver queues.");
  }

  const movements: TurnArc[] = [];
  const junctions: IntersectionSpec[] = [];
  const intersectionFootprints: Array<{ id: string; points: Vec2[] }> = [];
  for (const id of trackedJunctions) {
    const j = graph.intersections.get(id);
    if (!j) {
      add("invalid-intersection", "error", id, { x: 0, z: 0 }, "Registered junction is missing from the traffic graph.");
      continue;
    }
    junctions.push(j);
    const approach = byIncoming.get(id) ?? [];
    const departed = byLeaving.get(id) ?? [];
    if (!approach.length || !departed.length || !validPoint(j.center)) {
      add("invalid-intersection", "error", id, validPoint(j.center) ? j.center : { x: 0, z: 0 }, "Junction has no attached arrivals or departures.");
    }
    if (j.signalized && (j.nsGreenSec <= 0 || (!j.midblockPedOnly && j.ewGreenSec <= 0) || j.amberSec <= 0 || j.allRedSec <= 0)) {
      add("invalid-intersection", "error", id, j.center, "Signal timing has a missing clearance or green phase.");
    }
    const owned = new Set(j.turnIds);
    for (const incoming of approach) {
      if (trackedEdges.has(incoming.id) && !incoming.outgoingTurns.some((turnId) => owned.has(turnId) && !missingTurnIds.has(turnId))) {
        add("missing-movement", "error", incoming.id, incoming.end, "Vehicle approach has no valid registered movement here.");
      }
      // If a through alignment exists, a U-turn must not be the only movement.
      const through = departed.some((edge) => edge.tx * incoming.tx + edge.tz * incoming.tz > .96
        && Math.abs((edge.start.x - incoming.end.x) * incoming.rx + (edge.start.z - incoming.end.z) * incoming.rz) < 2.3);
      if (through && !incoming.outgoingTurns.some((turnId) => owned.has(turnId) && graph.turns.get(turnId)?.kind === "straight")) {
        add("missing-movement", "review", `${incoming.id}:straight`, incoming.end, "An aligned receiving lane exists but no through movement is registered; verify intended restriction.");
      }
    }
    const outline = [
      ...approach.flatMap((e) => [-.5, .5].map((t) => ({ x: e.end.x + e.rx * e.width * t, z: e.end.z + e.rz * e.width * t }))),
      ...departed.flatMap((e) => [-.5, .5].map((t) => ({ x: e.start.x + e.rx * e.width * t, z: e.start.z + e.rz * e.width * t }))),
    ];
    if (outline.length >= 3) intersectionFootprints.push({ id, points: convexHull(outline) });

    for (const turnId of j.turnIds) {
      const arc = graph.turns.get(turnId);
      if (!arc || arc.intersectionId !== id || !arc.lut.length || missingTurnIds.has(turnId)) {
        add("invalid-intersection", "error", turnId, j.center, "Junction contains a broken or foreign movement.");
        continue;
      }
      movements.push(arc);
      for (const other of arc.conflicts) {
        const conflicting = graph.turns.get(other);
        if (!conflicting || conflicting.intersectionId !== id || !conflicting.conflicts.has(arc.id)) {
          add("invalid-intersection", "error", arc.id, j.center, "Movement incompatibility is not symmetric inside this junction.");
        } else if (j.signalized && !hasSeparateSignalPhase(arc, conflicting) && arc.fromEdgeId !== conflicting.fromEdgeId
          && arc.toEdgeId !== conflicting.toEdgeId && arc.kind !== "left" && conflicting.kind !== "left"
          && arc.id < conflicting.id) {
          add("invalid-intersection", "review", `${arc.id}/${other}`, j.center,
            "Two movements can share a green phase; verify reservation/vehicle yielding handles this conflict.");
        }
      }
      const incoming = graph.edges.get(arc.fromEdgeId);
      const leaving = graph.edges.get(arc.toEdgeId);
      const lateralClearance = Math.min(incoming?.width ?? .8, leaving?.width ?? .8) >= 2.6 ? .9 : .35;
      let last = arc.lut[0];
      for (const point of arc.lut.slice(1)) {
        if (!protectedAt(point.x, point.z) && !surface.onSurface(point.x, point.z) &&
            !onAuthoredSeam(point.x,point.z,arc.fromEdgeId,arc.toEdgeId)) {
          add("turn-off-asphalt", "error", arc.id, point, "Movement center leaves rendered asphalt.");
        }
        for (const f of byPosition(last, point, lateralClearance)) {
          const hit = firstFootprintHit(last, point, f);
          if (hit) add("turn-collision", f.source === "planned" ? "review" : "error",
            `${arc.id}/${f.id}`, hit, `Turn center overlaps ${f.source === "planned" ? "planned " : ""}${f.kind} footprint.`);
          else {
            const envelope = firstFootprintHit(last, point, f, lateralClearance);
            if (envelope) add("turn-collision", "review", `${arc.id}/${f.id}:envelope`, envelope,
              "Estimated turning clearance clips a footprint; verify the actual vehicle envelope.");
          }
        }
        last = point;
      }
    }
  }

  const crossings: CrosswalkSpec[] = [];
  for (const id of network.crosswalkIds) {
    const c = graph.crosswalks.get(id);
    if (!c || !validPoint(c.a) || !validPoint(c.b) || dist(c.a, c.b) < 1) {
      add("invalid-crossing", "error", id, c && validPoint(c.a) ? c.a : { x: 0, z: 0 }, "Missing/degenerate pedestrian crossing.");
      continue;
    }
    crossings.push(c);
    const mid = between(c.a, c.b, .5), j = graph.intersections.get(c.intersectionId);
    if (!j || !j.crosswalkIds.includes(id)) {
      add("invalid-crossing", "error", id, mid, "Crossing is detached from its intersection.");
    }
    const mostlyNS = Math.abs(c.a.z - c.b.z) >= Math.abs(c.a.x - c.b.x);
    if ((c.pedAxis === "ns") !== mostlyNS && Math.abs(Math.abs(c.a.z - c.b.z) - Math.abs(c.a.x - c.b.x)) > .4) {
      add("invalid-crossing", "error", id, mid, "Registered crossing axis disagrees with its geometry.");
    }
    const pavedSamples = roadSamples(c.a, c.b, .8).slice(1, -1);
    if (pavedSamples.length >= 3 && !pavedSamples.some((p) => protectedAt(p.x, p.z) || surface.onSurface(p.x, p.z))) {
      add("invalid-crossing", "error", `${id}:paving`, mid, "Zebra does not cross any registered asphalt.");
    }
    if (j?.midblockPedOnly) {
      const medians = [...byPosition(c.a, c.b, 18)].filter((f) => f.kind === "median" && dist(center(f), mid) <= 18);
      if (!medians.length) add("invalid-median-opening", "error", id, mid, "Midblock crossing has no adjacent raised median/refuge in the registered geometry.");
    }
    for (const f of byPosition(c.a, c.b, .17)) {
      const hit = firstFootprintHit(c.a, c.b, f, .17);
      if (hit) add(f.kind === "median" ? "invalid-median-opening" : "blocked-pedestrian-access",
        f.source === "planned" ? "review" : "error", `${id}/${f.id}`, hit, "Crossing path intersects a footprint.");
    }
    for (const [end, outside, side] of [[c.a, c.b, "a"], [c.b, c.a, "b"]] as const) {
      if (protectedAt(end.x, end.z)) continue;
      const t = 1 / dist(end, outside);
      const path = [0, -0.5, -1, -1.65, -2.5].map((offset) => between(end, outside, t * offset));
      if (!path.some((point) => surface.onSurface(point.x, point.z, "sidewalk"))) {
        add("blocked-pedestrian-access", "error", `${id}/${side}`, end, "Zebra end does not lead to generated sidewalk within 2.5 m.");
      }
      for (const f of byPosition(end, path.at(-1)!, .2)) {
        const hit = firstFootprintHit(end, path.at(-1)!, f, .2);
        if (hit) add("blocked-pedestrian-access", "review", `${id}/${side}/${f.id}`, hit, "Review the outside approach for an obstruction.");
      }
    }
    for (const edge of j ? byIncoming.get(j.id) ?? [] : []) {
      if (edge.axis === c.pedAxis) continue;
      const signed = ((mid.x - edge.end.x) * edge.tx + (mid.z - edge.end.z) * edge.tz);
      if (dist(mid, edge.end) < 7 && signed < -0.35 && signed > -4.5) {
        add("invalid-crossing", "review", `${id}/${edge.id}`, mid,
          "This approach's stop-line proxy is downstream of the crossing; confirm the rendered marking.");
      }
    }
  }

  const signalEvidence = input.signals ? "mounted" as const : "not-supplied" as const;
  if (input.signals) {
    const registered = new Set<string>();
    for (const signal of input.signals) {
      const edge = graph.edges.get(signal.edgeId), j = graph.intersections.get(signal.intersectionId);
      registered.add(`${signal.intersectionId}/${signal.edgeId}`);
      if (!edge || !j?.signalized || edge.toNode !== j.id) {
        add("misaligned-signal", "error", signal.edgeId, signal, "Signal points to an invalid incoming movement.");
        continue;
      }
      if (!signal.authored && !protectedAt(signal.x, signal.z)
        && (surface.onSurface(signal.x, signal.z) || !surface.onSurface(signal.x, signal.z, "sidewalk")
          && ![...byPosition(signal, signal, .3)].some((f) => f.kind === "median" && firstFootprintHit(signal, signal, f, .3)))) {
        add("misaligned-signal", "error", signal.edgeId, signal, "Pole base is in the roadway or outside registered curb/refuge.");
      }
      if (signal.faceX !== undefined && signal.faceZ !== undefined && signal.faceX * edge.tx + signal.faceZ * edge.tz > -.6) {
        add("misaligned-signal", "error", signal.edgeId, signal, "Visible head does not face approaching traffic.");
      }
    }
    for (const j of junctions.filter((intersection) => intersection.signalized)) {
      for (const edge of byIncoming.get(j.id) ?? []) {
        if (trackedEdges.has(edge.id) && !registered.has(`${j.id}/${edge.id}`)) {
          add("misaligned-signal", "review", edge.id, edge.end, "No mounted pole is registered for this approach; confirm shared heads before altering it.");
        }
      }
    }
  }

  const pedestrianPaths = input.pedestrianPaths ?? [];
  const seenPaths = new Set<string>();
  for (const path of pedestrianPaths) {
    const routeKey = (route: readonly Vec2[]) => route.map((p) => `${p.x.toFixed(2)}:${p.z.toFixed(2)}`).join(";");
    const forward = routeKey(path.route), reverse = routeKey([...path.route].reverse());
    const key = forward < reverse ? forward : reverse;
    if (seenPaths.has(key)) continue;
    seenPaths.add(key);
    const contacts = new Map<string, Vec2>();
    for (let i = 1; i < path.route.length; i++) {
      const a = path.route[i - 1], b = path.route[i];
      for (const f of byPosition(a, b, .17)) {
        if (f.source === "planned" || contacts.has(f.id)) continue;
        const hit = firstFootprintHit(a, b, f, .17);
        if (hit) contacts.set(f.id, hit);
      }
    }
    if (contacts.size) {
      const first = contacts.entries().next().value!;
      add("blocked-pedestrian-access", "review", `${path.id}/${first[0]}`, first[1],
        `Planned walker route touches ${contacts.size} collision footprint(s); verify dynamic avoidance. Marked at the first contact.`);
    }
  }

  return {
    issues, footprints, junctions, intersectionFootprints, movements, crossings, pedestrianPaths, signalEvidence,
    stats: { edges: trackedEdges.size, components: components.length, junctions: junctions.length, turns: movements.length,
      crossings: crossings.length, trapCandidates, errors: issues.filter((i) => i.severity === "error").length,
      review: issues.filter((i) => i.severity === "review").length },
  };
}

function convexHull(points: Vec2[]) {
  const sorted = points.slice().sort((a, b) => a.x - b.x || a.z - b.z);
  const cross = (a: Vec2, b: Vec2, c: Vec2) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
  const half = (points: Vec2[]) => {
    const result: Vec2[] = [];
    for (const point of points) {
      while (result.length > 1 && cross(result[result.length - 2], result[result.length - 1], point) <= 0) result.pop();
      result.push(point);
    }
    return result;
  };
  return [...half(sorted).slice(0, -1), ...half(sorted.reverse()).slice(0, -1)];
}

export type UrbanAuditResult = ReturnType<typeof auditCityUrbanNetwork>;
