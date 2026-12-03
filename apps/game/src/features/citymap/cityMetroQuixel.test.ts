import * as T from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import type { StageCityAsset } from "./cityAssetReveal";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CityBuilding } from "./cityGen";
import { metroConstructionParts } from "./cityMetroConstructionPlan";
import { hoaHungFinishSource, hoaHungSurface, mountCityMetroQuixel } from "./cityMetroQuixel";
import { HOA_HUNG_PACK_FILES } from "./cityMetroQuixelPack";

const lot: CityBuilding = {
  id: "b", anchor: "metro-hoa-hung", district: "hoa-hung", on: "anchor",
  x0: -92, x1: -61, z0: 36, z1: 55, kind: "metro-site", facing: "n", floors: 1, heightM: 4.2,
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("private Hòa Hưng Quixel finish", () => {
  it("enables an installed pack automatically and keeps unbundled builds offline", () => {
    for (const host of ["localhost", "127.0.0.1", "[::1]"]) {
      expect(hoaHungFinishSource(host, "", true, true, "")).toEqual({path: "__scammaze-local/hoa-hung/", local: true});
      expect(hoaHungFinishSource(host, "?hoaHung=quixel", true, false, "")).not.toBeNull();
    }
    expect(hoaHungFinishSource("public.example.com", "?hoaHung=quixel", true, true, "")).toBeNull();
    expect(hoaHungFinishSource("127.0.0.1", "?hoaHung=off", true, true, "")).toBeNull();
    expect(hoaHungFinishSource("127.0.0.1", "?hoaHung=quixel", false, true, "")).toBeNull();
    expect(hoaHungFinishSource("public.example.com", "", false, false, "assets/hoa-hung/hash/")).toEqual({
      path: "assets/hoa-hung/hash/", local: false,
    });
    expect(hoaHungFinishSource("public.example.com", "?hoaHung=off", false, false, "assets/hoa-hung/hash/")).toBeNull();
    expect(new Set(HOA_HUNG_PACK_FILES).size).toBe(15);
    expect(HOA_HUNG_PACK_FILES.every(name => /^(?:[a-z0-9]+_1K_(Albedo|Normal|Roughness|AO)\.jpg|[a-z0-9]+\.glb)$/.test(name))).toBe(true);
  });

  it("replaces only its concrete and ground batches; fence, rebar and the rest of the site are unchanged", () => {
    const parts = metroConstructionParts(lot);
    expect(parts.filter(p => p.quixel === "column")).toHaveLength(14);
    expect(parts.filter(p => p.quixel === "rubble")).toHaveLength(13);
    expect(new Set(parts.map(hoaHungSurface))).toEqual(new Set(["floor", "deck", "wall", null]));
    expect(parts.filter(p => p.material === "fence" || p.material === "yard").every(p => hoaHungSurface(p) === null)).toBe(true);
  });

  it("does not fetch when far away, does not retry every frame, and preserves fallback if files are missing", async () => {
    vi.stubGlobal("window", {location: { hostname: "localhost", search: "?hoaHung=quixel" }});
    const fetch = vi.fn().mockResolvedValue({status: 404});
    vi.stubGlobal("fetch", fetch);
    const root = new T.Group(), fallback = new T.Group(), stage = vi.fn();
    root.add(fallback);
    const finish = mountCityMetroQuixel(root, [lot], false, new Map([[lot.id,[fallback]]]), stage);
    expect(finish).toBeDefined();
    finish?.update(-400, 50);
    expect(fetch).not.toHaveBeenCalled();
    finish?.update(-76.5, 28.5);
    finish?.update(-76.5, 28.4);
    await new Promise<void>(resolve => queueMicrotask(resolve));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toContain("/hoa-hung/ready");
    expect(stage).not.toHaveBeenCalled();
    expect(fallback.visible).toBe(true);
    finish?.stop();
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
    expect(root.children).toEqual([fallback]);
  });
  it("keeps the fallback until staging finishes, reuses a warmed reveal, and disposes it on stop", async () => {
    vi.stubGlobal("window", {location: { hostname: "localhost", search: "?hoaHung=quixel" }});
    const fetch = vi.fn().mockResolvedValue({status: 204});
    vi.stubGlobal("fetch", fetch);
    const loadTexture = vi.spyOn(T.TextureLoader.prototype, "loadAsync")
      .mockImplementation(async () => new T.Texture());
    const loadModel = vi.spyOn(GLTFLoader.prototype, "loadAsync").mockImplementation(async () => {
      const scene = new T.Group();
      scene.add(new T.Mesh(new T.BoxGeometry(1,1,1), new T.MeshStandardMaterial()));
      return { scene } as GLTF;
    });

    const root = new T.Group(), fallback = new T.Group();
    root.add(fallback);
    const stage = vi.fn<StageCityAsset>();
    const finish = mountCityMetroQuixel(root, [lot], false, new Map([[lot.id,[fallback]]]), stage)!;
    finish.update(-76.5, 28.5);
    await vi.waitFor(() => expect(stage).toHaveBeenCalledTimes(1));
    expect(loadTexture).toHaveBeenCalledTimes(12);
    expect(loadModel).toHaveBeenCalledTimes(3);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(root.children).toEqual([fallback]);
    expect(fallback.visible).toBe(true);

    const [replacement, publish] = stage.mock.calls[0];
    publish();
    expect(root.children).toEqual([fallback, replacement]);
    expect(fallback.visible).toBe(false);
    expect(replacement.visible).toBe(true);

    finish.update(-400, 50);
    expect(fallback.visible).toBe(true);
    expect(replacement.visible).toBe(false);
    finish.update(-76.5, 28.5);
    expect(fallback.visible).toBe(false);
    expect(replacement.visible).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(stage).toHaveBeenCalledTimes(1);
    const geometry = (replacement.children[0] as T.Mesh).geometry;
    const dispose = vi.spyOn(geometry, "dispose");
    finish.stop();
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(fallback.visible).toBe(true);
    expect(root.children).toEqual([fallback]);
  });

  it("shares the pack between parcels without swapping either parcel's unfinished fallback early", async () => {
    vi.stubGlobal("window", {location: { hostname: "localhost", search: "?hoaHung=quixel" }});
    const fetch = vi.fn().mockResolvedValue({status: 204});
    vi.stubGlobal("fetch", fetch);
    const textures = vi.spyOn(T.TextureLoader.prototype, "loadAsync").mockImplementation(async () => new T.Texture());
    vi.spyOn(GLTFLoader.prototype, "loadAsync").mockImplementation(async () => {
      const scene = new T.Group();
      scene.add(new T.Mesh(new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial()));
      return {scene} as GLTF;
    });
    const root = new T.Group(), original = new T.Group(), other = new T.Group();
    root.add(original,other);
    const stage = vi.fn<StageCityAsset>();
    const next = {...lot,id:"other-site",x0:130,x1:144,z0:35,z1:52,facing:"w" as const,kind:"neighborhood-construction",heightM:7};
    const reveal = mountCityMetroQuixel(root,[lot,next],false,new Map([[lot.id,[original]],[next.id,[other]]]),stage)!;
    reveal.update(-77,25);
    await vi.waitFor(() => expect(stage).toHaveBeenCalledTimes(1));
    stage.mock.calls[0][1]();
    expect(original.visible).toBe(false);
    expect(other.visible).toBe(true);
    reveal.update(125,45);
    expect(stage).toHaveBeenCalledTimes(2);
    expect(other.visible).toBe(true);
    expect(original.visible).toBe(true);
    stage.mock.calls[1][1]();
    expect(other.visible).toBe(false);
    expect((stage.mock.calls[0][0].children[0] as T.Mesh).material)
      .toBe((stage.mock.calls[1][0].children[0] as T.Mesh).material);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(textures).toHaveBeenCalledTimes(12);
    reveal.stop();
    expect(root.children).toEqual([original,other]);
    expect(other.visible).toBe(true);
  });

});
