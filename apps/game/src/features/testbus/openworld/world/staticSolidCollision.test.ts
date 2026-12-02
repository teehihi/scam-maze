import { describe, expect, it } from "vitest";
import { createStaticSolidResolver, resolveSolids } from "./staticSolidCollision";

describe("ordered city collision broadphase", () => {
  it("re-queries after a body pushes the player across cells, preserving source order", () => {
    const solids = [
      { x0: 16, x1: 26, z0: -8, z1: 8 },
      { x0: 26, x1: 36, z0: -8, z1: 8 },
      { x0: 36, x1: 43, z0: -8, z1: 8 },
      { x0: 14, x1: 16, z0: -8, z1: 8 },
    ];
    const indexed = createStaticSolidResolver(solids, solids.length);
    for (const x of [13.9, 15.89, 16, 21, 24, 32, 39, 42.8])
      for (const z of [-8.16, -3, 0, 7.99]) expect(indexed(x, z, .26)).toEqual(resolveSolids(x, z, .26, solids));
    expect(indexed(36, 0, .75)).toEqual(resolveSolids(36, 0, .75, solids));
  });

  it("matches linear resolution for overlapping footprints, negative tiles, and mutable tail fixtures", () => {
    let seed = 371;
    const next = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
    const solids = Array.from({ length: 220 }, () => {
      const x0 = next() * 92 - 46, z0 = next() * 90 - 45;
      return { x0, z0, x1: x0 + next() * 11, z1: z0 + next() * 11 };
    });
    const indexed = createStaticSolidResolver(solids, solids.length);
    for (let batch = 0; batch < 3; batch++) {
      solids.splice(220, 1, { x0: -19 - batch, x1: -10 + batch, z0: -2, z1: 4 });
      for (let i = 0; i < 1000; i++) {
        const x = next() * 112 - 56, z = next() * 110 - 55;
        const r = i % 2 ? .26 : .12;
        expect(indexed(x, z, r)).toEqual(resolveSolids(x, z, r, solids));
      }
    }
  });
});
