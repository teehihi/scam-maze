import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import type { CityBuilding } from "./cityGen";
import { buildCityMesh } from "./cityMesh";
import { buildSaigonLayout } from "./cityLayoutData";
import { buildCitySurface } from "./citySurface";
import { mountCityMetroConstruction } from "./cityMetroConstruction";
import { hasMetroConstructionVisual, metroConstructionParts } from "./cityMetroConstructionPlan";

const lot: CityBuilding = {
  id: "b", anchor: "metro-hoa-hung", district: "hoa-hung", on: "anchor",
  x0: -92, x1: -61, z0: 36, z1: 55, kind: "metro-site", facing: "n", floors: 1, heightM: 4.2,
};

describe("Hòa Hưng open construction frame", () => {
  it.each([lot, {...lot, x1: lot.x0 + 15, z1: lot.z0 + 12}])("fits the reserved footprint", parcel => {
    const parts = metroConstructionParts(parcel);
    expect(parts.length).toBeGreaterThan(70);
    expect(parts.length).toBeLessThan(190);
    for (const p of parts) {
      expect(p.x - p.w / 2).toBeGreaterThan(parcel.x0);
      expect(p.x + p.w / 2).toBeLessThan(parcel.x1);
      expect(p.z - p.d / 2).toBeGreaterThan(parcel.z0);
      expect(p.z + p.d / 2).toBeLessThan(parcel.z1);
    }
    expect(parts.some(p => p.material === "concrete" && p.y >= 6)).toBe(true);
  });
  it("replaces the real city footprint with only four opaque, bounded batches and no lights", () => {
    const city = buildSaigonLayout([]);
    const lots = city.buildings.filter(b => b.anchor === "metro-hoa-hung" && hasMetroConstructionVisual(b));
    expect(lots).toHaveLength(1);
    const [site] = lots;
    expect(site.walkable).not.toBe(true);
    const surface = buildCitySurface(city, { coreAttached: true });
    const mesh = buildCityMesh(city, { surface });
    expect(mesh.boxes.filter(b => b.x > site.x0 && b.x < site.x1 && b.z > site.z0 && b.z < site.z1 && b.sy > 2))
      .toHaveLength(0);

    const load = vi.spyOn(THREE.TextureLoader.prototype, "load")
      .mockImplementation(() => new THREE.Texture());
    try {
      for (const software of [false, true]) {
        const root = new THREE.Group();
        const replacements = mountCityMetroConstruction(root, lots, software);
        expect(replacements.get(site.id)).toHaveLength(2); // The private finish can only swap concrete + ground.
        expect(root.children).toHaveLength(4);
        expect(root.children.every(m => m instanceof THREE.Mesh)).toBe(true);
        const meshes = root.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[];
        expect(meshes.every(m => !m.material.transparent && m.material.isMeshStandardMaterial)).toBe(true);
        expect(meshes.filter(m => m.castShadow)).toHaveLength(software ? 0 : 2);
        expect(meshes.reduce((n, m) => n + m.geometry.index!.count / 3, 0)).toBeLessThan(5500);
        const box = new THREE.Box3().setFromObject(root);
        expect(box.min.x).toBeGreaterThan(site.x0);
        expect(box.max.x).toBeLessThan(site.x1);
        expect(box.min.z).toBeGreaterThan(site.z0);
        expect(box.max.z).toBeLessThan(site.z1);
        expect(box.max.y).toBeGreaterThan(6.8);
      }
    } finally {
      load.mockRestore();
    }
  });
  it("skips other landmarks and undersized lots", () => {
    expect(metroConstructionParts({...lot, anchor: "market-binh-tay"})).toEqual([]);
    expect(metroConstructionParts({...lot, x1: lot.x0 + 14})).toEqual([]);
  });
});
