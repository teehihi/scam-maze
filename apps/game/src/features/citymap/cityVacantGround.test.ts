import * as T from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CITY_VACANT_SOIL_URL, makeCityVacantGroundTexture } from "./cityVacantGround";

afterEach(() => vi.restoreAllMocks());
describe("vacant city soil", () => {
  it("reuses the tuned loam image without replacing the texture during load", () => {
    let loaded: ((image: HTMLImageElement) => void) | undefined;
    const image = new Image(512,512);
    const mocked = vi.spyOn(T.ImageLoader.prototype,"load").mockImplementation((_url,onLoad) => {
      loaded = onLoad;
      return image;
    });
    const tex = makeCityVacantGroundTexture(90,45,false);
    const fallback = tex.image;
    expect(mocked.mock.calls[0][0]).toContain(CITY_VACANT_SOIL_URL);
    expect([fallback.width,fallback.height]).toEqual([512,512]);
    expect(tex.repeat.toArray()).toEqual([20,10]);
    expect(tex.colorSpace).toBe(T.SRGBColorSpace);
    expect(tex.wrapS).toBe(T.RepeatWrapping);
    expect(tex.anisotropy).toBe(4);
    const version = tex.version;
    loaded?.(new Image(256,256));
    expect(tex.image).toBe(fallback);
    loaded?.(image);
    expect(tex.image).toBe(image);
    expect(tex.version).toBe(version+1);
  });
  it("keeps the software cost low and ignores a load that finishes after disposal", () => {
    let loaded: ((image: HTMLImageElement) => void) | undefined;
    const image = new Image(512,512);
    vi.spyOn(T.ImageLoader.prototype,"load").mockImplementation((_url,onLoad) => {
      loaded = onLoad;
      return image;
    });
    const tex = makeCityVacantGroundTexture(45,45,true);
    expect(tex.anisotropy).toBe(1);
    tex.dispose();
    loaded?.(image);
    expect(tex.image).not.toBe(image);
  });
});
