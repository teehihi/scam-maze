import { describe, expect, it, vi } from "vitest";
import { installChapterBusRide } from "../../../../chapter1/room/chapterBusRide";
import { floorAt, seats, toWorld } from "../../simulation/boarding";
import { BusRouteController, ROUTE, type TransitEvent } from "../../simulation/transit";
import { SaigonTrafficManager } from "../index";
import type { TrafficStepInput } from "../TrafficManager";

const DT = 1 / 30;
const DOORS_CLEAR = { front: false, rear: false };

function chapterBus() {
  const traffic = new SaigonTrafficManager();
  const events: TransitEvent[] = [];
  let now = 19 * 3600 + 40 * 60;
  const chapterSeconds = () => now;
  const route = new BusRouteController({ circuit: traffic.busCircuit, chapterSeconds, onEvent: (e) => events.push(e) });
  route.stageAway();
  const startRide = vi.fn();
  installChapterBusRide(route, {
    chapterSeconds,
    ridePlayable: () => true,
    canStartRide: () => true,
    gameSecondsPerRealSecond: () => 10,
    startRide,
    cancelRide: vi.fn(),
    advanceRide: vi.fn(() => true),
  }, {
    passengerSeated: () => true,
    replan: () => { throw new Error("a normal ride must not fast-forward"); },
  });
  const tick = (player: Pick<TrafficStepInput, "playerX" | "playerY" | "playerZ" | "playerOnBus06">) => {
    now += DT * 10;
    traffic.step({ dt: DT, playerYaw: 0, wetness: 0, ...player });
    const staged = route.phase === "waiting" && route.staged;
    if (!staged && !traffic.bus06Registered) traffic.registerBus06(route.x, route.z, Math.PI + route.yaw);
    const plan = traffic.planBus06(route.x, route.z, 12, {
      yaw: Math.PI + route.yaw,
      aggressive: route.phase === "driving",
      lane: route.laneIntent,
    });
    route.update(DT, DOORS_CLEAR, false, plan.speed, { lat: plan.lat, laneClear: plan.laneClear, hold: true });
    traffic.syncBus06(route.x, route.z, Math.PI + route.yaw, route.speed, route.accel);
    return plan;
  };

  for (let i = 0; i < 1000 && route.phase !== "boarding"; i++) {
    tick({ playerX: 2.45, playerY: 0.16, playerZ: -8.65 });
  }
  expect(route.phase).toBe("boarding");
  route.doors.front.target = 1;
  route.doors.front.amount = 1;
  expect(route.seated(true)).toBe(true);
  expect(route.phase).toBe("departing");
  return { traffic, route, events, startRide, tick };
}

describe("Chapter 1 Bus 06 departure with a passenger", () => {
  it("closes the doors, leaves Lý Thái Tổ and charges once with Alex in the front-left seat", () => {
    const { traffic, route, events, startRide, tick } = chapterBus();
    const seat = seats.find((s) => s.id === "1B")!;
    const origin = route.d;
    for (let i = 0; i < 300; i++) {
      const p = toWorld(seat, route);
      tick({ playerX: p.x, playerY: floorAt(p, seat), playerZ: p.z, playerOnBus06: true });
    }
    expect(route.phase).toBe("driving");
    expect(route.d - origin).toBeGreaterThan(5);
    expect(route.doors.front.sealed && route.doors.rear.sealed).toBe(true);
    expect(startRide).toHaveBeenCalledTimes(1);
    expect(events.filter((e) => e.type === "fare-paid").map((e) => e.amount)).toEqual([ROUTE.fare]);
    expect(events.filter((e) => e.type === "departed")).toHaveLength(1);
    expect(traffic.bus06Ghosted).toBe(false);
  });

  it("still waits for a pedestrian in the merge lane, then leaves once the lane clears", () => {
    const { traffic, route, tick } = chapterBus();
    const mergeTarget = traffic.busCircuit.poseAt(route.d, route.laneIntent.lat);
    const origin = route.d;
    for (let i = 0; i < 90; i++) {
      const plan = tick({ playerX: mergeTarget.x, playerY: 0, playerZ: mergeTarget.z });
      expect(plan.laneClear).toBe(false);
    }
    expect(route.phase).toBe("departing");
    expect(route.d).toBe(origin);
    for (let i = 0; i < 90; i++) tick({ playerX: 2.45, playerY: 0.16, playerZ: -8.65 });
    expect(route.phase).toBe("driving");
    expect(route.d).toBeGreaterThan(origin);
  });
});
