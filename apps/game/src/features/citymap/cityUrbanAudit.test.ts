import { describe, expect, it } from "vitest";
import { SaigonRoadGraph } from "../testbus/openworld/traffic/roadGraph";
import { generateCity } from "./cityGen";
import { buildCitySurface } from "./citySurface";
import { makeCityUrbanAuditOverlay } from "./citySurfaceDebug";
import { extendTrafficGraph } from "./cityTraffic";
import { inRealWorld } from "./realWorldFootprint";
import { auditCityUrbanNetwork, firstFootprintHit, type UrbanAuditFootprint } from "./cityUrbanAudit";

function scenario() {
  const graph = new SaigonRoadGraph();
  graph.edges.clear();
  graph.turns.clear();
  graph.intersections.clear();
  graph.crosswalks.clear();
  const j = { signalized: false, phaseOffset: 0, nsGreenSec: 15, ewGreenSec: 15, amberSec: 3, allRedSec: 1.8 };
  graph.addCityIntersection({ ...j, id: "west", name: "West", center: { x: -12, z: 0 } });
  graph.addCityIntersection({ ...j, id: "east", name: "East", center: { x: 12, z: 0 } });
  graph.addCityIntersection({ ...j, id: "center", name: "Center", center: { x: 0, z: 0 }, signalized: true });
  const w = graph.addCityEdge({ id: "w", streetName: "Main", fromNode: "west", toNode: "center", axis: "ew",
    start: { x: -12, z: 0 }, end: { x: -2, z: 0 }, width: 2, carLaneOffsets: [0] });
  const e = graph.addCityEdge({ id: "e", streetName: "Main", fromNode: "center", toNode: "east", axis: "ew",
    start: { x: 2, z: 0 }, end: { x: 12, z: 0 }, width: 2, carLaneOffsets: [0] });
  graph.addCityTurn("center", w.id, e.id, "straight");
  graph.addCityCrosswalk({ id: "zebra", intersectionId: "center", pedAxis: "ns", parallelVehicleAxis: "ns",
    a: { x: -1, z: -2 }, b: { x: -1, z: 2 }, halfWidth: .7 });
  const surface = { onSurface: (_x: number, z: number, kind = "asphalt") => kind === "sidewalk" ? Math.abs(z) >= 2 : Math.abs(z) <= 2,
    intersectsReservation: (r: { z0: number; z1: number }) => r.z0 < 2 && r.z1 > -2 };
  const config = {
    graph, surface, network: { edgeIds: ["w", "e"], intersectionIds: ["center"], crosswalkIds: ["zebra"] },
    intentionalTerminals: new Set(["east"]),
    city: { buildings: [], props: [] },
  };
  return { graph, config, w, e };
}
const footprint = (id: string, kind: UrbanAuditFootprint["kind"], x: number, z: number, a = .2,
  b = .2): UrbanAuditFootprint => ({ x0: x - a, x1: x + a, z0: z - b, z1: z + b, id, kind });

describe("urban validation", () => {
  it("detects a narrow footprint even when neither sample nor its end points is inside", () => {
    const hit = firstFootprintHit({ x: -2, z: 0 }, { x: 2, z: 0 }, footprint("pole", "prop", 0, 0, .025));
    expect(hit?.x).toBeCloseTo(-.025);
    expect(hit?.z).toBe(0);
    expect(firstFootprintHit({ x: -2, z: 1 }, { x: 2, z: 1 }, footprint("pole", "prop", 0, 0))).toBeUndefined();
  });
  it("doesn't mark authored clearance review as a real block, but flags a protected building on a live lane", () => {
    const { config } = scenario();
    const result = auditCityUrbanNetwork({ ...config, protectedAt: () => true, footprints: [
      footprint("authored-clearance", "protected", -6, 1.5),
      footprint("wall", "protected", -5, 0),
      footprint("lamp", "prop", -4, 0),
    ] });
    expect(result.issues).toContainEqual(expect.objectContaining({ severity: "review", id: "authored-clearance", code: "protected-road-reservation" }));
    expect(result.issues).not.toContainEqual(expect.objectContaining({ severity: "error", id: "w/authored-clearance" }));
    expect(result.issues).toContainEqual(expect.objectContaining({ severity: "error", id: "w/wall", code: "road-building-overlap" }));
    expect(result.issues).toContainEqual(expect.objectContaining({ severity: "error", id: "w/lamp", code: "road-prop-overlap" }));
  });

  it("separates rendered asphalt overlap from a clipped reservation-only overlap", () => {
    const { config } = scenario();
    const surface = { ...config.surface,
      tiles: new Map([["0:0", {
        asphalt: [[[0, 0], [5, 0], [5, 2], [0, 2]] as Array<[number, number]>],
        sidewalk: [],
      }]]) };
    const result = auditCityUrbanNetwork({ ...config, surface, footprints: [
      footprint("painted", "building", 2, 1.75), footprint("reserved", "building", 8, 1.75),
    ] });
    expect(result.issues).toContainEqual(expect.objectContaining({ id: "painted", severity: "error" }));
    expect(result.issues).toContainEqual(expect.objectContaining({ id: "reserved", severity: "review" }));
  });
  it("detects disconnected live components, missing movement links and unintentional terminals", () => {
    const { config, graph, e } = scenario();
    graph.turns.delete("w__e");
    config.intentionalTerminals.clear();
    const result = auditCityUrbanNetwork(config);
    expect(result.issues.map((item) => item.code)).toEqual(expect.arrayContaining(["broken-lane", "invalid-dead-end", "disconnected-road", "missing-movement"]));
    expect(result.issues).toContainEqual(expect.objectContaining({ id: e.id, code: "invalid-dead-end" }));
  });
  it("uses live mounted signals, crosswalk approach and turning clearance", () => {
    const { config, graph } = scenario();
    graph.intersections.get("center")!.midblockPedOnly = true;
    const result = auditCityUrbanNetwork({ ...config, footprints: [
      footprint("closed-island", "median", -1, 0),
      footprint("corner-block", "building", 0, 0),
      footprint("crosswalk-exit", "prop", -1, 2.75),
    ], signals: [
      { intersectionId: "center", edgeId: "w", x: -2, z: 0, faceX: 1, faceZ: 0 },
    ], pedestrianPaths: [{ id: "walker", route: [{ x: -1, z: 2.25 }, { x: -1, z: 4 }] }] });
    expect(result.signalEvidence).toBe("mounted");
    expect(result.issues).toContainEqual(expect.objectContaining({ id: "w", code: "misaligned-signal", severity: "error" }));
    expect(result.issues).toContainEqual(expect.objectContaining({ id: "zebra/closed-island", code: "invalid-median-opening", severity: "error" }));
    expect(result.issues).toContainEqual(expect.objectContaining({ id: "walker/crosswalk-exit", code: "blocked-pedestrian-access" }));
    expect(result.issues).toContainEqual(expect.objectContaining({ id: "w__e/corner-block", code: "turn-collision", severity: "error" }));
  });
  it("accepts a connected straight section, protected curb-side signal and intentional exit", () => {
    const { config } = scenario();
    const result = auditCityUrbanNetwork({ ...config,
      signals: [{ intersectionId: "center", edgeId: "w", x: -2, z: 2.3, faceX: -1, faceZ: 0 }],
    });
    expect(result.stats).toMatchObject({ edges: 2, components: 1, turns: 1, crossings: 1, errors: 0 });
    expect(result.intersectionFootprints[0].points).toHaveLength(4);
  });
});

describe("generated Saigon integration", () => {
  it("audits the actual generated asphalt and extended traffic graph without mutating either", () => {
    const city = generateCity(undefined, { realWorld: true });
    const surface = buildCitySurface(city, { coreAttached: true });
    const graph = new SaigonRoadGraph();
    const network = extendTrafficGraph(graph, city, {
      near: { x: 0, z: -60 },
      hasAsphalt: surface.onSurface,
      hasSidewalk: (x, z) => surface.onSurface(x, z, "sidewalk"),
    });
    const counts = [graph.edges.size, graph.turns.size, graph.intersections.size, graph.crosswalks.size];
    const result = auditCityUrbanNetwork({ graph, city, surface, network, protectedAt: inRealWorld });
    expect(result.stats.edges).toBe(network.edgeIds.length);
    expect(result.stats.junctions).toBeGreaterThan(4);
    expect(result.stats.turns).toBeGreaterThan(10);
    expect(result.stats.crossings).toBeGreaterThan(0);
    expect(result.signalEvidence).toBe("not-supplied");
    expect([graph.edges.size, graph.turns.size, graph.intersections.size, graph.crosswalks.size]).toEqual(counts);
    const overlay = makeCityUrbanAuditOverlay(surface, network.edgeIds.flatMap((id) => graph.edges.get(id) ?? []), result);
    const names = overlay.children.map((batch) => batch.name);
    expect(names).toEqual(expect.arrayContaining(["Directed vehicle lanes", "Intersection movement boundaries", "Vehicle turn paths", "Pedestrian routes and registered zebra crossings"]));
    expect(overlay.children.length).toBeLessThan(14);
  }, 30_000);
});
