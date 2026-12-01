import * as T from "three";
import { describe, expect, it } from "vitest";
import { mountCityRiverView, SAIGON_RIVER_Y } from "./cityRiverView";

describe("Sông Sài Gòn from above", () => {
  const surveyed = { x0:720,x1:800,z0:-470,z1:320 };

  it("uses exactly two triangles over the existing river footprint", () => {
    const root = new T.Group();
    const surface = mountCityRiverView(root,surveyed);
    expect(root.children).toEqual([surface.mesh]);
    expect(surface.mesh.geometry.index?.count).toBe(6);
    root.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(surface.mesh);
    expect(box.min.x).toBeCloseTo(surveyed.x0);
    expect(box.max.x).toBeCloseTo(surveyed.x1);
    expect(box.min.z).toBeCloseTo(surveyed.z0);
    expect(box.max.z).toBeCloseTo(surveyed.z1);
    expect(box.max.y).toBeCloseTo(SAIGON_RIVER_Y);
  });

  it("keeps the same river color palette with or without moving chop", () => {
    const root = new T.Group();
    const high = mountCityRiverView(root,surveyed);
    const low = mountCityRiverView(root,surveyed,true);
    expect(low.mesh.material.defines.STATIC_RIVER).toBe(1);
    expect(high.mesh.material.defines.STATIC_RIVER).toBeUndefined();
    expect(low.mesh.material.uniforms.dayWater.value).toEqual(high.mesh.material.uniforms.dayWater.value);
    expect(high.mesh.material.fog).toBe(true);
    high.setNight(2);
    expect(high.mesh.material.uniforms.riverNight.value).toBe(1);
  });
});
