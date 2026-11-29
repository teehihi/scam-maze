import { describe, expect, it } from "vitest";
import { SaigonTrafficManager, type RoadEdge } from "../testbus/openworld/traffic";
import { generateCity } from "./cityGen";
import { extendTrafficGraph } from "./cityTraffic";
import { buildCitySurface } from "./citySurface";

const CITY = generateCity(undefined, { realWorld: true });
const SURFACE = buildCitySurface(CITY, { coreAttached: true });
const DT = 0.05;

function phaseAt(manager: SaigonTrafficManager, edge: RoadEdge, lamp: "red" | "green") {
  for (let t = 0; t < 160; t += DT) {
    manager.signals.update(t);
    const state = manager.signals.getAxisState(edge.toNode, edge.axis);
    if (state.lamp === lamp && state.countdown >= (lamp === "red" ? 8 : 4)) return t;
  }
  throw new Error(`Missing ${lamp} phase on ${edge.id}`);
}

function setup(category: "car" | "moto") {
  const manager = new SaigonTrafficManager();
  const extension = extendTrafficGraph(manager.graph, CITY, { hasAsphalt: SURFACE.onSurface });
  manager.registerCityIntersections(extension.intersectionIds);
  const edges = extension.edgeIds.map((id) => manager.graph.edges.get(id)!);
  const edge = edges.find((edge) => extension.signalizedIntersectionIds.includes(edge.toNode)
    && edge.outgoingTurns.some((id) => manager.graph.turns.get(id)?.kind === "straight"));
  if (!edge) throw new Error("Generated network needs a functional signalized through approach");
  const start = phaseAt(manager, edge, "red");
  (manager as unknown as { simTime: number }).simTime = start;
  const halfLength = category === "car" ? 2.2 : 1.02;
  const vehicle = manager.spawnVehicle({ id: "signal-approach", edgeId: edge.id, category,
    s: edge.length - halfLength - 10, speed: 5, halfWidth: category === "car" ? 0.92 : 0.42, halfLength });
  vehicle.nextTurnId = edge.outgoingTurns.find((id) => manager.graph.turns.get(id)?.kind === "straight")!;
  return { manager, vehicle, edge };
}

describe("ordinary approaches to generated Saigon signals", () => {
  it.each([["car", 0], ["car", 1], ["moto", 0], ["moto", 1]] as const)(
    "%s stays behind red and leaves on green in the extension at road wetness %d", (category, wetness) => {
    const { manager, vehicle, edge } = setup(category);
    const input = { dt: DT, wetness, playerX: vehicle.x, playerZ: vehicle.z, playerY: 3, playerYaw: 0 };
    for (let t = 0; t < 6.5; t += DT) {
      manager.step(input);
      expect(manager.signals.getAxisState(edge.toNode, edge.axis).lamp).toBe("red");
      expect(vehicle.s + vehicle.halfLength).toBeLessThanOrEqual(edge.length + 1e-6);
      expect(vehicle.onTurn).toBe(false);
    }
    expect(vehicle.speed).toBeLessThan(0.1);
    const greenAt = phaseAt(manager, edge, "green");
    (manager as unknown as { simTime: number }).simTime = greenAt;
    for (let t = 0; t < 5 && !vehicle.onTurn && vehicle.edgeId === edge.id; t += DT) manager.step(input);
    expect(vehicle.onTurn || vehicle.edgeId !== edge.id).toBe(true);
  }, 15_000);
});
