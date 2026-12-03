import { describe, expect, it } from "vitest";
import { testOBBvsOBB } from "../collisionSystem";
import type { OBB2D } from "../types";

const box = (x: number, z: number, yaw=0): OBB2D => {
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  return { x,z, fx,fz, rx:-fz,rz:fx, halfWidth:1,halfLength:2 };
};

describe("traffic collision axes", () => {
  it("preserves the first lateral axis on a tie and treats touching as separate", () => {
    const a=box(0,0);
    expect(testOBBvsOBB(a,box(0,2))).toEqual({hit:true,nx:-1,nz:0,depth:2});
    expect(testOBBvsOBB(a,box(2,0)).hit).toBe(false);
  });

  it("uses the second vehicle's axes for crossing traffic rather than world axes", () => {
    const horizontal=box(0,0,Math.PI/2);
    const crossing=box(1.55,1.55,Math.PI/4);
    expect(testOBBvsOBB(horizontal,crossing).hit).toBe(true);
    expect(testOBBvsOBB(horizontal,box(3.8,2.8,Math.PI/4)).hit).toBe(false);
  });
});
