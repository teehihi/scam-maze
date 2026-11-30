import { describe, expect, it } from "vitest";
import { ParkLeashTangle, resolvePlayerLeashMotion, type LeashPairPose, type LeashPoint } from "./cityLeashPhysics";

describe("player leash contact", () => {
  const span = { from: { x: -1, z: 0, y: .94 }, to: { x: 1, z: 0, y: .45 } };

  it("catches a walker and a fast sprint before either tunnels through the rope", () => {
    for (const start of [-.7, -3]) {
      const result = resolvePlayerLeashMotion({ x: .2, z: start }, { x: .2, z: 2 }, [span]);
      expect(result.caught).toBe(true);
      expect(result.x).toBeCloseTo(.2);
      expect(result.z).toBeCloseTo(-.283);
    }
  });

  it("lets the player back out or walk around, including when a moving leash overlaps them", () => {
    const overlapping = { x: 0, z: -.15 };
    expect(resolvePlayerLeashMotion(overlapping, { x: 0, z: .25 }, [span]).caught).toBe(true);
    expect(resolvePlayerLeashMotion(overlapping, { x: 0, z: -.65 }, [span]).caught).toBe(false);
    expect(resolvePlayerLeashMotion({ x: -1.5, z: -.7 }, { x: -1.5, z: .7 }, [span]).caught).toBe(false);
    expect(resolvePlayerLeashMotion({ x: -.5, z: -.36 }, { x: 1.8, z: -.36 }, [span]).caught).toBe(false);
  });

  it("clips the XZ test to the avatar's feet/head, ignoring a rope on another floor", () => {
    const from = { x: 0, z: -.7 }, to = { x: 0, z: .7 };
    expect(resolvePlayerLeashMotion(from, to, [span], { feetY: 2, headY: 3.7 }).caught).toBe(false);
    expect(resolvePlayerLeashMotion(from, to, [span], { feetY: 0, headY: 1.8 }).caught).toBe(true);
    expect(resolvePlayerLeashMotion(from, to, [span], { feetY: .91, headY: 2.7 }).caught).toBe(false);
  });
});

describe("park leash tangles", () => {
  const fixture = () => [
    { id: "first", owner: { x: -.7, z: 0, y: .9 }, dog: { x: .7, z: 0, y: .5 } },
    { id: "second", owner: { x: 0, z: -.75, y: .9 }, dog: { x: 0, z: .75, y: .5 } },
  ] satisfies LeashPairPose[];
  const positionAt = (p: LeashPoint, goal: LeashPoint, max: number) => {
    const scale = Math.min(1, max / (Math.hypot(goal.x - p.x, goal.z - p.z) || 1));
    return { ...p, x: p.x + (goal.x - p.x) * scale, z: p.z + (goal.z - p.z) * scale };
  };

  it("holds briefly, then gives one handler right of way to lead their dog aside, then releases", () => {
    const physics = new ParkLeashTangle(), pairs: LeashPairPose[] = fixture();
    let moved = false, released = false, previousStrength = 0, sawRelax = false;
    for (let frame = 0; frame < 70; frame++) {
      const report = physics.update(.05, pairs);
      if (frame === 0) {
        expect(report?.knot).toEqual({ x: 0, z: 0, y: .7 });
        expect(report?.plans.get("first")?.ownerTarget).toEqual(pairs[0].owner);
        expect(report?.plans.get("second")?.dogTarget).toEqual(pairs[1].dog);
      }
      if (!report) {
        released = true;
        break;
      }
      if (report.strength < previousStrength) sawRelax = true;
      previousStrength = report.strength;
      for (let i = 0; i < pairs.length; i++) {
        const pair = pairs[i], target = report.plans.get(pair.id);
        if (!target) throw new Error("missing plan");
        const owner = positionAt(pair.owner, target.ownerTarget, .05);
        const dog = positionAt(pair.dog, target.dogTarget, .05);
        if (owner.x !== pair.owner.x || owner.z !== pair.owner.z) moved = true;
        expect(Math.hypot(owner.x - dog.x, owner.z - dog.z)).toBeCloseTo(i === 0 ? 1.4 : 1.5);
        pairs[i] = { ...pair, owner, dog };
      }
    }
    expect(moved && released && sawRelax).toBe(true);
    expect(physics.update(.1, pairs)).toBeNull();
  });

  it("leaves signal-controlled walkers and leashes crossing at different heights alone", () => {
    const pairs: LeashPairPose[] = fixture();
    pairs[0].canUntangle = false;
    const physics = new ParkLeashTangle();
    expect(physics.update(.1, pairs)).toBeNull();
    pairs[0].canUntangle = true;
    pairs[0].span = { from: { ...pairs[0].owner, y: 1.5 }, to: { ...pairs[0].dog, y: 1.3 } };
    expect(physics.update(.1, pairs)).toBeNull();
  });

  it("can pivot one endpoint around a blocked pair without stretching the leash", () => {
    const physics = new ParkLeashTangle(), pairs = fixture();
    const path = (from: LeashPoint, to: LeashPoint) =>
      Math.hypot(from.x - to.x, from.z - to.z) < .001 || from.z > .7;
    physics.update(.1, pairs, path);
    physics.update(.1, pairs, path);
    const plan = physics.update(.1, pairs, path)?.plans.get("second");
    expect(plan?.ownerTarget).toEqual(pairs[1].owner);
    expect(plan?.dogTarget.z).toBeLessThan(-.15);
    expect(Math.abs((plan?.dogTarget.z ?? 0) - pairs[1].owner.z)).toBeLessThan(1.85);
  });

  it("rejects impassable retreats, never moves endpoints through obstacles, and times out", () => {
    const physics = new ParkLeashTangle(), pairs = fixture();
    const closed = () => false;
    let ended = false;
    for (let frame = 0; frame < 30; frame++) {
      const report = physics.update(.1, pairs, closed);
      if (!report) {
        ended = true;
        break;
      }
      for (const pair of pairs) {
        expect(report.plans.get(pair.id)?.ownerTarget).toEqual(pair.owner);
        expect(report.plans.get(pair.id)?.dogTarget).toEqual(pair.dog);
      }
    }
    expect(ended).toBe(true);
    expect(physics.update(.1, pairs, closed)).toBeNull();
  });
});

it("naturally tangles and recovers along the existing park routes", async () => {
  const { ParkDogWalk } = await import("./cityPetWalk");
  const zebra = { id: "q10-zebra", intersectionId: "q10", pedAxis: "ns", parallelVehicleAxis: "ns",
    a: { x: 169, z: -83.35 }, b: { x: 169, z: -68.65 }, halfWidth: 1.55, length: 14.7 } as const;
  const pairs = [new ParkDogWalk(zebra), new ParkDogWalk(zebra, true)];
  for (let frame = 0; frame < 300; frame++) pairs[1].update(.05, false);
  const physics = new ParkLeashTangle();
  let start = -1, end = -1, steered = false;
  for (let frame = 0; frame < 3600; frame++) {
    const walkLight = frame % 600 < 380;
    const state = physics.update(.05, pairs.map((p, i) => ({ id: String(i), owner: p.owner, dog: p.dog, canUntangle: p.canUntangle })));
    if (state && start < 0) start = frame;
    if (!state && start >= 0) {
      end = frame;
      break;
    }
    for (const [i, pair] of pairs.entries()) {
      const plan = state?.plans.get(String(i));
      if (plan) {
        pair.untangle(.05, plan);
        steered ||= pair.stride > 0 && pair.dogStride > 0;
      }
      else pair.update(.05, walkLight);
    }
  }
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  expect(end - start).toBeLessThan(54); // Cleared by moving, not the 2.8 s timeout.
  expect(steered).toBe(true);
});
