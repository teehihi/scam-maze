import { expect, it, vi } from "vitest";
import * as T from "three";
import { CityAmbientBehavior, CITY_LOCAL_SOCIAL_SITES } from "./cityAmbientBehavior";
import { buildStreet } from "../testbus/openworld/simulation/street";
import { SaigonTrafficManager } from "../testbus/openworld/traffic";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

it("finds room for two people under both shelters with the actual authored street colliders", () => {
  const noop = () => undefined;
  const context = new Proxy({}, { get: (_t, k) => {
    if (k === "measureText") return () => ({ width: 0 });
    if (k === "createImageData" || k === "getImageData") return (a: number, b: number) => ({ data: new Uint8ClampedArray(a * b * 4) });
    if (k === "createRadialGradient" || k === "createLinearGradient") return () => ({ addColorStop: noop });
    return noop;
  }, set: () => true });
  const canvas = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
  const textures = vi.spyOn(T.TextureLoader.prototype, "load").mockImplementation(() => new T.Texture());
  const models = vi.spyOn(GLTFLoader.prototype, "loadAsync").mockImplementation(() => new Promise(() => undefined));
  try {
    const scene = new T.Scene();
    const traffic = new SaigonTrafficManager();
    const street = buildStreet(scene, true, undefined, undefined, traffic, { lttSouthSetback: true, thdLink: true });
    // These are the real benches, posts, stop sign, and the vendor stand beside the origin stop.
    // Only rendering/asset fetches are stubbed; all collider dimensions come from buildStreet.
    for (const site of CITY_LOCAL_SOCIAL_SITES) {
      const brain = traffic.pedestrians;
      const cover = site.roof;
      const [a, b] = site.conversation.map((p, i) => brain.registerSidewalkWalker({
        ...p, id: `temp-${i}`, activity: "talking", baseSpeed: 0, canCross: false,
      }));
      const system = new CityAmbientBehavior([a, b], new Map([[a.id,b.id],[b.id,a.id]]), {
        solidRects: street.solids,
        coverRects: [cover],
        onSidewalk: (x, z) => x >= site.sidewalk.x0 && x <= site.sidewalk.x1 && z >= site.sidewalk.z0 && z <= site.sidewalk.z1,
      });
      for (let i=0;i<450;i++) {
        system.update(0.05,a.x,a.z,1);
        brain.update(0.05,20,100,[]);
        for (const agent of [a, b]) {
          expect(agent.x).toBeGreaterThan(site.sidewalk.x0);
          expect(street.solids.some((r) => agent.x > r.x0 && agent.x < r.x1 && agent.z > r.z0 && agent.z < r.z1)).toBe(false);
        }
      }
      for (const agent of [a, b]) {
        expect(system.getMood(agent.id)).toBe("under-cover");
        expect(agent.x).toBeGreaterThan(cover.x0);
        expect(agent.x).toBeLessThan(cover.x1);
        expect(agent.z).toBeGreaterThan(cover.z0);
        expect(agent.z).toBeLessThan(cover.z1);
        expect(agent.speed).toBe(0);
      }
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.75);
      brain.unregisterSidewalkWalker(a.id);
      brain.unregisterSidewalkWalker(b.id);
    }
    street.dispose();
  } finally {
    canvas.mockRestore(); textures.mockRestore(); models.mockRestore();
  }
});
