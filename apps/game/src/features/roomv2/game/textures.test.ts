import { describe, expect, it } from "vitest";
import { vnoise } from "./textures";

function originalNoise(x: number, y: number, seed = 0, px = 0, py = 0) {
  function hash(a: number, b: number) {
    let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(seed, 982451653);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const wx = (n: number) => (px ? ((n % px) + px) % px : n);
  const wy = (n: number) => (py ? ((n % py) + py) % py : n);
  const a = hash(wx(xi), wy(yi)), b = hash(wx(xi + 1), wy(yi));
  const c = hash(wx(xi), wy(yi + 1)), d = hash(wx(xi + 1), wy(yi + 1));
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

describe("room texture noise", () => {
  it("preserves exact values for both untiled and repeating maps", () => {
    for (const [px, py] of [[0, 0], [8, 8], [0, 128], [32, 0], [1, 1]]) {
      for (let k = -200; k < 200; k++) {
        const x = k * 0.211, y = k * 0.37;
        expect(vnoise(x, y, k + 37, px, py)).toBe(originalNoise(x, y, k + 37, px, py));
      }
    }
  });
});
