import { describe, expect, it } from "vitest";
import { SaigonTrafficManager } from "../TrafficManager";

function fixture(blocked: boolean) {
  const brain = new SaigonTrafficManager().pedestrians;
  const z = -82.85;
  const west = { x: 137.5, z }, east = { x: 257.18, z };
  if (blocked) brain.registerStaticObstacles([
    { id: "sidewalk-scooter", x0: 154.65, x1: 156.45, z0: z - 0.9, z1: z + 0.9 },
  ]);
  const who = brain.registerSidewalkWalker({
    id: "robed-ambient-walker", x: 153.42, z, baseSpeed: 0.96, canCross: false,
    route: [west, east], routeIndex: 1, routeDirection: -1,
  });
  function step(seconds: number) {
    for (let i = 0; i < seconds * 20; i++) brain.update(0.05, -999, -999, []);
  }
  return { who, step, z, east };
}

describe("routed sidewalk pedestrian recovery", () => {
  it("takes the same sidewalk back instead of freezing at head-on scooter clearance", () => {
    const { who, step, z } = fixture(true);
    step(10);
    expect(who.phase).toBe("sidewalk");
    expect(who.routeWaypoint).toBe(0);
    expect(who.x).toBeLessThan(149);
    expect(who.z).toBeCloseTo(z, 4);
    expect(who.speed).toBeGreaterThan(0.5);
  });

  it("keeps following a clear route and leaves temporary shelter instructions untouched", () => {
    const open = fixture(false);
    open.step(10);
    expect(open.who.routeWaypoint).toBe(1);
    expect(open.who.x).toBeGreaterThan(161);

    const { who, step, east } = fixture(true);
    const shelter = { target: east, speed: 2.25, canStep: (x: number) => x < 154.5 };
    who.sidewalkIntent = shelter;
    step(10);
    expect(who.sidewalkIntent).toBe(shelter);
    expect(who.routeWaypoint).toBe(1);
    expect(who.routeStallSeconds).toBe(0);
    expect(who.x).toBeLessThan(154.5);

    who.routeStallSeconds = 1;
    who.sidewalkIntent = { ...shelter, speed: 0 };
    step(1);
    expect(who.routeWaypoint).toBe(1);
    expect(who.routeStallSeconds).toBe(0);
  });
});
