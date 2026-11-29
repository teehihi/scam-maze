import { describe, expect, it } from "vitest";
import { updateWildlifeGroupPose, wildlifeGroupSize, type GroupAnimal } from "./cityWildlifeGroups";

const spot = { x: 205, z: -98, radius: 3.4, phase: .8, altitude: .7 };
const pose = (kind: GroupAnimal, i: number, t: number, radius = spot.radius) => {
  const out = { x:0, z:0, y:0, yaw:0, pitch:0 };
  updateWildlifeGroupPose(kind, { ...spot, radius }, i, t, out);
  return out;
};
const distance = (a: ReturnType<typeof pose>, b: ReturnType<typeof pose>) => Math.hypot(a.x-b.x,a.z-b.z);

describe("Saigon wildlife groups", () => {
  it("keeps pigeons close without overlap and facing the same direction as they turn", () => {
    for (let t = 0; t < 22; t += .12) {
      const leader = pose("dove", 0, t);
      for (let i = 1; i < 5; i++) {
        const member = pose("dove", i, t);
        expect(member.yaw).toBe(leader.yaw);
        expect(distance(leader,member)).toBeLessThan(1.8);
        for (let j = 0; j < i; j++) expect(distance(member,pose("dove",j,t))).toBeGreaterThan(.45);
      }
    }
  });

  it("moves the park flock through the air rather than hovering at walking speed", () => {
    for (let t = 0; t < 20; t += .2) {
      const before = pose("dove", 0, t);
      const after = pose("dove", 0, t + .05);
      const speed = distance(before, after) / .05;
      expect(speed).toBeGreaterThan(2.9);
      expect(speed).toBeLessThan(4.1);
      expect(before.y).toBeGreaterThan(.74);
      expect(before.y).toBeLessThan(2.32);
    }
  });

  it("keeps sparrows in a neighborhood while staggering the ground hops", () => {
    const t = .04;
    const leader = pose("sparrow",0,t,.85), follower = pose("sparrow",2,t,.85);
    expect(leader.y).toBeGreaterThan(0);
    expect(follower.y).toBe(0);
    expect(distance(leader,follower)).toBeLessThan(1.1);
  });

  it("clusters both butterfly models near their flowers without synchronizing flights", () => {
    for (const kind of ["butterfly","ulysses-butterfly"] as const) {
      for (let t = 0; t < 14; t += .15) {
        const origin = { ...pose(kind,0,t), x:spot.x, z:spot.z };
        const poses = [0,1,2].map(i => pose(kind,i,t,.9));
        for (const p of poses) {
          expect(distance(p,origin)).toBeLessThan(1);
          expect(p.y).toBeGreaterThan(.5);
        }
        expect(distance(poses[0],poses[1])).toBeGreaterThan(.48);
      }
      expect(pose(kind,0,1,.9).yaw).not.toBe(pose(kind,1,1,.9).yaw);
    }
  });

  it("uses smaller groups away from the park and caps software-rendered flocks", () => {
    expect(wildlifeGroupSize("dove",true,false)).toBe(5);
    expect(wildlifeGroupSize("dove",true,true)).toBe(3);
    expect(wildlifeGroupSize("sparrow",false,false)).toBe(2);
    expect(wildlifeGroupSize("butterfly",true,false)).toBe(3);
    expect(wildlifeGroupSize("ulysses-butterfly",false,true)).toBe(2);
  });
});
