import { describe, expect, it } from "vitest";
import { SaigonTrafficManager, sampleEdge, sampleTurn, testOBBvsOBB, vehicleToOBB,
  type RoadEdge, type TrafficStepInput, type VehicleAgent } from "../testbus/openworld/traffic";
import { installCityTrafficRecovery } from "./cityTrafficRecovery";

function setup(lanes: number[] = [0], signalized = false) {
  const manager = new SaigonTrafficManager();
  const from = "CTY_RECOVERY_FROM", to = "CTY_RECOVERY_TO", after = "CTY_RECOVERY_AFTER";
  const edge = manager.graph.addCityEdge({ id: "CTY_RECOVERY_F", streetName: "Recovery test", axis: "ns",
    fromNode: from, toNode: to, start: { x: 800, z: 0 }, end: { x: 800, z: 72 },
    width: lanes.length === 1 ? 3.5 : 7.6, carLaneOffsets: lanes, speedLimit: 6 });
  const exit = manager.graph.addCityEdge({ id: "CTY_RECOVERY_NEXT", streetName: "Recovery test", axis: "ns",
    fromNode: to, toNode: after, start: { x: 800, z: 83 }, end: { x: 800, z: 140 },
    width: edge.width, carLaneOffsets: lanes, speedLimit: 6 });
  manager.graph.addCityIntersection({ id: to, name: "Recovery junction", center: { x: 800, z: 77.5 }, signalized,
    nsGreenSec: 24, ewGreenSec: 24, amberSec: 3, allRedSec: 1, phaseOffset: 0 });
  manager.graph.addCityTurn(to, edge.id, exit.id, "straight");
  const turn = manager.graph.turns.get(`${edge.id}__${exit.id}`)!;
  manager.registerCityIntersections([to]);
  const asphalt = (x: number, z: number) => Math.abs(x - 800) <= edge.width / 2 && z >= 0 && z <= 140;
  const solids: { x0: number; x1: number; z0: number; z1: number }[] = [];
  const remove = installCityTrafficRecovery(manager, { generatedEdges: [edge.id, exit.id], asphalt, solids: () => solids });
  const add = (id: string, s = 35, lane: 0 | 1 = 0, road: RoadEdge = edge) =>
    manager.spawnVehicle({ id, category: "car", edgeId: road.id, s, laneIndex: lane,
      speed: 0, halfLength: 1.9, halfWidth: .86 });
  const input: TrafficStepInput = { dt: .05, playerX: 800, playerZ: 34, playerY: 1.7, playerYaw: 0, wetness: 0 };
  return { manager, edge, exit, turn, input, add, remove, asphalt, solids };
}

function wait(v: VehicleAgent) {
  v.waitTime = 3.3;
  v.speed = 0;
  // Disable independent MOBIL for these regression fixtures; the city recovery
  // should unblock even the very slow standstill that stock MOBIL didn't resolve.
  v.laneChangeCooldown = 100;
}

function step(manager: SaigonTrafficManager, input: TrafficStepInput, seconds: number,
  watch: (i: number) => void = () => {}) {
  for (let i = 0; i < Math.round(seconds / input.dt); i++) {
    manager.step(input);
    watch(i);
  }
}

describe("generated city collision-checked traffic recovery", () => {
  it("takes a safe same-direction lane around a slow blocker rather than pushing through it", () => {
    const { manager, add, input, asphalt } = setup([-1.52, 1.52]);
    const car = add("CITY_VEH_0");
    const block = add("parked-victim", 43.65);
    block.externalControl = true;
    wait(car);
    let sawLeftOrRight = false, minProgress = car.z;
    step(manager, input, 13, () => {
      sawLeftOrRight ||= car.blinker !== 0;
      minProgress = Math.min(minProgress, car.z);
      expect(testOBBvsOBB(vehicleToOBB(car), vehicleToOBB(block)).hit).toBe(false);
      expect(asphalt(car.x, car.z)).toBe(true);
    });
    expect(sawLeftOrRight).toBe(true);
    expect(car.laneIndex).toBe(1);
    expect(car.z).toBeGreaterThan(block.z + 2);
    // The initial gap is deliberately big enough for a forward bypass.
    expect(minProgress).toBeGreaterThanOrEqual(35);
  });

  it("uses the room created by reversing to steer into a newly reachable lane", () => {
    const { manager, add, input } = setup([-1.52, 1.52]);
    const car = add("CITY_VEH_0");
    const block = add("parked-victim", 44.1);
    block.externalControl = true;
    wait(car);
    let reversed = false, prev = car.s;
    step(manager, input, 16, () => {
      reversed ||= car.s < prev - .02;
      prev = car.s;
      expect(testOBBvsOBB(vehicleToOBB(car), vehicleToOBB(block)).hit).toBe(false);
    });
    expect(reversed).toBe(true);
    expect(car.laneIndex).toBe(1);
    expect(car.z).toBeGreaterThan(block.z + 2);
  });

  it("backs up gradually on a narrow street when there's no side gap, letting the player cross", () => {
    const { manager, add, input } = setup();
    const car = add("CITY_VEH_0");
    wait(car);
    const initial = car.s;
    const trail = { ...input, playerY: 0, playerZ: car.z + 2.95 };
    let min = initial, previous = initial;
    step(manager, trail, 2.15, () => {
      min = Math.min(min, car.s);
      expect(Math.abs(car.s - previous)).toBeLessThan(.12);
      previous = car.s;
    });
    expect(initial - min).toBeGreaterThan(1.5);
    expect(initial - min).toBeLessThanOrEqual(2.401);
    step(manager, { ...trail, playerX: 809 }, 4);
    expect(car.s).toBeGreaterThan(initial + 4);
  });

  it("does not reverse into a following vehicle, a pedestrian, or a static solid", () => {
    const { manager, add, input, solids } = setup();
    const car = add("CITY_VEH_0");
    const blocker = add("parked-victim", 39.1);
    const follower = add("parked-follower", 30.65);
    for (const agent of [blocker, follower]) agent.externalControl = true;
    wait(car);
    step(manager, input, 3);
    expect(car.s).toBeGreaterThanOrEqual(34.98);
    follower.s = 16;
    Object.assign(follower, sampleEdge(manager.graph.edges.get(follower.edgeId)!, follower.s, 0));
    const pedestrian = { id: "behind-person", x: car.x, z: car.z - 2.6, vx: 0, vz: 0,
      radius: .4, inCrosswalkId: null };
    step(manager, { ...input, extraPedestrians: [pedestrian] }, 3);
    expect(car.s).toBeGreaterThanOrEqual(34.98);
    const wall = { x0: car.x - 1, x1: car.x + 1, z0: car.z - 3.05, z1: car.z - 2.1 };
    solids.push(wall);
    manager.setStaticObstacles([{ id: "rear-wall", ...wall }]);
    step(manager, input, 3);
    expect(car.s).toBeGreaterThanOrEqual(34.98);
  });

  it("aborts an active reverse when somebody steps into its rear swept area", () => {
    const { manager, add, input } = setup();
    const car = add("CITY_VEH_0");
    wait(car);
    const front = { ...input, playerY: 0, playerZ: car.z + 2.95 };
    step(manager, front, .7);
    expect(car.s).toBeLessThan(34.65);
    const previous = car.s;
    const person = { id: "late-crossing", x: car.x, z: car.z - 2.55, radius: .4, vx: 0, vz: 0,
      inCrosswalkId: null };
    step(manager, { ...front, extraPedestrians: [person] }, .7);
    expect(car.s).toBeGreaterThanOrEqual(previous - .02);
  });

  it.each([false, true])(
    "authored junction recovery uses the chapter opt-in (%s), and stays on the existing turn arc",
    (optIn) => {
      const manager = new SaigonTrafficManager();
      const arc = manager.graph.turns.get("LTT_S_NB__LTT_M1_NB")!;
      const edge = manager.graph.edges.get(arc.fromEdgeId)!;
      installCityTrafficRecovery(manager, {
        generatedEdges: [],
        authoredEdges: optIn ? manager.graph.edges.keys() : undefined,
        // The generated mesh clips the authored streets; this road is owned by the existing map.
        asphalt: () => false,
        solids: () => [],
      });
      const car = manager.spawnVehicle({ id: "LTT_TAXI_0", category: "car", edgeId: edge.id,
        s: edge.length - 2, laneIndex: 0, latOffset: 0, speed: 0, halfWidth: .9, halfLength: 1.9 });
      const start = 6;
      const pose = sampleTurn(arc, start, 0);
      Object.assign(car, { onTurn: true, turnId: arc.id, s: start, x: pose.x, z: pose.z, yaw: pose.yaw });
      manager.intersections.enterTurn(car.id, arc, 0);
      wait(car);
      const before = sampleTurn(arc, start + 2.95, 0);
      const player: TrafficStepInput = {
        dt: .05, playerX: before.x, playerZ: before.z, playerY: 0, playerYaw: 0, wetness: 0,
      };
      step(manager, player, 2.3, () => {
        expect(car.turnId).toBe(arc.id);
        expect(car.s - car.halfLength).toBeGreaterThanOrEqual(1);
      });
      if (optIn) expect(car.s).toBeLessThan(start - 1.6);
      else expect(car.s).toBeGreaterThanOrEqual(start);
    },
  );

  it("never uses recovery to dodge a red queue, and ignores externally controlled actors", () => {
    const { manager, add, input, edge } = setup([-1.7, 1.7], true);
    const car = add("CITY_VEH_0", 61);
    const blocker = add("authored-blocker", 65.1);
    blocker.externalControl = true;
    wait(car);
    let red = 0;
    while (red < 120) {
      manager.signals.update(red);
      if (manager.signals.getAxisState(edge.toNode, edge.axis).lamp === "red"
        && manager.signals.getAxisState(edge.toNode, edge.axis).countdown > 8) break;
      red += .1;
    }
    (manager as unknown as { simTime: number }).simTime = red;
    step(manager, input, 4, () => {
      expect(manager.signals.getAxisState(edge.toNode, edge.axis).lamp).toBe("red");
      expect(car.onTurn).toBe(false);
      expect(car.s + car.halfLength).toBeLessThan(edge.length);
    });
    expect(car.s).toBeGreaterThanOrEqual(60.98);
    expect(car.laneIndex).toBe(0);
    expect(blocker.s).toBe(65.1);
    expect(blocker.externalControl).toBe(true);
  });

  it("backs off inside a generated junction without retreating across its entrance", () => {
    const { manager, edge, turn, add, input } = setup();
    expect(turn).toBeTruthy();
    const car = add("CITY_VEH_0", edge.length - 2);
    const arc = manager.graph.turns.get(turn!.id)!;
    const pose = sampleTurn(arc, 5, 0);
    Object.assign(car, { onTurn: true, turnId: arc.id, s: 5, x: pose.x, z: pose.z, yaw: pose.yaw });
    manager.intersections.enterTurn(car.id, arc, 0);
    wait(car);
    const playerInFront = { ...input, playerY: 0, playerX: car.x, playerZ: car.z + 2.8 };
    step(manager, playerInFront, 2.8, () => {
      expect(car.onTurn).toBe(true);
      expect(car.s - car.halfLength).toBeGreaterThanOrEqual(1 - 1e-6);
    });
    expect(car.s).toBeLessThan(3.3);
  });

  it("removes the city-only adapter cleanly", () => {
    const { manager, remove } = setup();
    const installed = manager.step;
    remove();
    expect(manager.step).not.toBe(installed);
  });
});
