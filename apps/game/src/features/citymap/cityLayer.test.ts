import { describe, expect, it } from "vitest";
import { CITY_CHUNK_METERS, cityChunkWithin, resolveCityChunkMeters, resolveCityTreeLod } from "./cityLayer";

describe("city mesh spatial chunk budget", () => {
  it("defaults to spatial 320 m cells and treats the old chunk=1 flag safely", () => {
    expect(CITY_CHUNK_METERS).toBe(320);
    expect(resolveCityChunkMeters()).toBe(320);
    expect(resolveCityChunkMeters(1)).toBe(320);
  });

  it("allows explicit larger/smaller cells and a no-chunk diagnostic mode", () => {
    expect(resolveCityChunkMeters(192)).toBe(192);
    expect(resolveCityChunkMeters(512)).toBe(512);
    expect(resolveCityChunkMeters(0)).toBe(0);
    expect(resolveCityChunkMeters(Number.NaN)).toBe(320);
  });

  it("keeps the Lý Thái Tổ broadleaf tree form on software renderers with cheaper density and shadows", () => {
    expect(resolveCityTreeLod(false)).toEqual({ stride: 1, leafCards: 20, castTrunkShadow: true });
    expect(resolveCityTreeLod(true)).toEqual({ stride: 2, leafCards: 12, castTrunkShadow: false });
  });
});

describe("city chunk visibility", () => {
  it("matches distance from the real bounds, including corners and exact thresholds", () => {
    const bounds = { x0: -20, x1: 15, z0: 16, z1: 38 };
    for (const radius of [0, -2, 5, 10, 160, 214]) {
      for (let x = -222; x < 244; x += 4) {
        for (let z = -200; z < 260; z += 3) {
          if (cityChunkWithin(bounds, x, z, radius) !==
              (Math.hypot(Math.max(bounds.x0-x,0,x-bounds.x1), Math.max(bounds.z0-z,0,z-bounds.z1)) <= radius)) {
            throw new Error(`Visibility differs at ${x},${z} / ${radius}`);
          }
        }
      }
    }
    expect(cityChunkWithin(bounds, 18, 42, 5)).toBe(true);
    expect(cityChunkWithin(bounds, 18, 42, 4.99)).toBe(false);
  });
});
