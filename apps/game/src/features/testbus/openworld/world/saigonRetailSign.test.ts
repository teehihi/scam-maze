import { expect, it, vi } from "vitest";
import * as T from "three";
import { buildSaigonDistricts } from "./saigonDistricts";
import { WorldStreamer } from "./WorldStreamer";

it("reuses the supplied color and emission textures for retail fascia without stretching the art", () => {
  const colorPath = "/assets/saigon/signs/7-eleven-fascia.webp";
  const glowPath = "/assets/saigon/signs/7-eleven-fascia-emissive.webp";
  const noop = () => undefined;
  const canvas = new Proxy({}, { get: (_target, key) => {
    if (key === "measureText") return () => ({ width: 0 });
    if (key === "createRadialGradient" || key === "createLinearGradient") return () => ({ addColorStop: noop });
    if (key === "createImageData") return (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) });
    if (key === "getImageData") return (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) });
    return noop;
  }, set: () => true });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(canvas as never);
  vi.spyOn(T.FileLoader.prototype, "load").mockImplementation(function (this: T.FileLoader) { return this; });
  const loader = vi.spyOn(T.TextureLoader.prototype, "load").mockImplementation((url, onLoad) => {
    const texture = new T.Texture();
    texture.name = url;
    onLoad?.(texture);
    return texture;
  });

  let district: ReturnType<typeof buildSaigonDistricts> | undefined;
  try {
    district = buildSaigonDistricts(new T.Scene(), new WorldStreamer(), true, undefined, undefined, undefined,
      { cityExpansion: true, horizon: false, deferOptionalLife: true });
    const signs: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[] = [];
    district.root.traverse(node => {
      if (node instanceof T.Mesh && node.material instanceof T.MeshStandardMaterial &&
          node.material.map?.name === colorPath) signs.push(node);
    });
    expect(signs.length).toBeGreaterThan(0);
    expect(loader.mock.calls.filter(([path]) => path === colorPath)).toHaveLength(1);
    expect(loader.mock.calls.filter(([path]) => path === glowPath)).toHaveLength(1);
    for (const sign of signs) {
      expect(sign.material).toBe(signs[0].material);
      expect(sign.material.emissiveMap?.name).toBe(glowPath);
      expect(sign.material.map?.colorSpace).toBe(T.SRGBColorSpace);
      // The live district batches adjacent signs into generic BufferGeometry.
      // Read actual aspect from the horizontal/vertical legs of the first UV triangle.
      const { index, attributes: { position, uv } } = sign.geometry;
      const vertices = Array.from({ length: 3 }, (_, i) => index?.getX(i) ?? i);
      let width = 0, height = 0;
      for (let i = 0; i < 3; i++) {
        const a = vertices[i], b = vertices[(i + 1) % 3];
        const length = Math.hypot(position.getX(b) - position.getX(a), position.getY(b) - position.getY(a), position.getZ(b) - position.getZ(a));
        if (uv.getY(a) === uv.getY(b)) width = length;
        if (uv.getX(a) === uv.getX(b)) height = length;
      }
      expect(width / height).toBeCloseTo(1536 / 144);
    }
  } finally {
    district?.dispose();
    vi.restoreAllMocks();
  }
}, 20_000);
