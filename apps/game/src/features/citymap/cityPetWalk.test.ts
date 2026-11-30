import { expect, it } from "vitest";
import { leashDrop, ParkDogWalk, WALKER_LEASH_METRES } from "./cityPetWalk";

const zebra = {
  id:"q10-zebra", intersectionId:"q10", pedAxis:"ns", parallelVehicleAxis:"ns",
  a:{x:169,z:-83.35}, b:{x:169,z:-68.65}, halfWidth:1.55, length:14.7,
} as const;

it("walks together, pauses for sniffing and never enters the street on red", () => {
  const walk = new ParkDogWalk(zebra);
  let sniffFrames = 0, trot = false;
  for (let i=0;i<1500;i++) {
    walk.update(.05,false);
    if(walk.gait==="sniff") {
      sniffFrames++;
      expect(walk.stride).toBe(0);
    }
    trot ||= walk.gait==="trot";
    expect(Math.hypot(walk.owner.x-walk.dog.x,walk.owner.z-walk.dog.z)).toBeLessThan(WALKER_LEASH_METRES+.09);
  }
  expect(sniffFrames).toBeGreaterThan(40);
  expect(trot).toBe(true);
  expect(walk.phase).toBe("waiting");
  expect(walk.owner.z).toBeLessThan(zebra.a.z);
  expect(walk.dog.z).toBeLessThan(zebra.a.z);
});

it("enters on WALK, yields both occupants to traffic and finishes if the phase changes", () => {
  const walk = new ParkDogWalk(zebra);
  for(let i=0;i<1500;i++) walk.update(.05,false);
  walk.update(.05,true);
  let sharedOccupancy = false;
  for(let i=0;i<460;i++) {
    walk.update(.05,false);
    sharedOccupancy ||= walk.crossingObstacles().length === 2;
  }
  expect(sharedOccupancy).toBe(true);
  expect(walk.owner.z).toBeGreaterThan(zebra.b.z);
  expect(walk.dog.z).toBeGreaterThan(zebra.b.z);
  expect(walk.crossingObstacles()).toHaveLength(0);
});

it("drops a slack line and pulls it nearly straight as the distance increases", () => {
  expect(leashDrop(.85)).toBeGreaterThan(leashDrop(1.6));
  expect(leashDrop(1.8)).toBeLessThan(.25);
  expect(leashDrop(WALKER_LEASH_METRES)).toBe(0);
});

it("steps aside to untangle without yanking the dog or changing the next mission waypoint", () => {
  const walk = new ParkDogWalk(zebra);
  const before = walk.targetIndex;
  const owner = { x: walk.owner.x - .45, z: walk.owner.z };
  const dog = { x: walk.dog.x - .45, z: walk.dog.z };
  const separation = Math.hypot(walk.owner.x-walk.dog.x,walk.owner.z-walk.dog.z);
  for (let i = 0; i < 20; i++) walk.untangle(.05, { ownerTarget: owner, dogTarget: dog });
  expect(walk.owner).toEqual(owner);
  expect(walk.dog).toEqual(dog);
  expect(Math.hypot(walk.owner.x-walk.dog.x,walk.owner.z-walk.dog.z)).toBeCloseTo(separation);
  expect(walk.targetIndex).toBe(before);
  walk.update(.05, false);
  expect(walk.stride).toBeGreaterThan(0);
});
