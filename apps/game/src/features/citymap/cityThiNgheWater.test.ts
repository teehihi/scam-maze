import * as T from "three";
import { describe, expect, it } from "vitest";
import { canalReflectionInRange, mountThiNgheWater, THI_NGHE_WATER_Y } from "./cityThiNgheWater";

const bounds = {x0:120, x1:720, z0:-312, z1:-288};
describe("Thị Nghè canal render surface", () => {
  it("draws one opaque two-triangle plane above the city ground and below the roadway", () => {
    const root = new T.Group();
    const {mesh} = mountThiNgheWater(root,bounds);
    expect(root.children).toEqual([mesh]);
    expect(mesh.geometry.index?.count).toBe(6);
    expect(mesh.material.transparent).toBe(false);
    expect(mesh.material.depthWrite).toBe(true);
    expect(mesh.castShadow).toBe(false);
    expect(mesh.position.y).toBe(THI_NGHE_WATER_Y);
    expect(mesh.position.y).toBeGreaterThan(-.12);
    expect(mesh.position.y).toBeLessThan(0);
    mesh.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(mesh);
    expect([box.min.x,box.max.x,box.min.z,box.max.z]).toEqual([120,720,-312,-288]);
  });
  it("limits reflection capture to near, above-water camera positions", () => {
    expect(canalReflectionInRange(bounds,new T.Vector3(500,1.7,-315))).toBe(true);
    expect(canalReflectionInRange(bounds,new T.Vector3(500,1.7,-204))).toBe(true);
    expect(canalReflectionInRange(bounds,new T.Vector3(500,1.7,-202))).toBe(false);
    expect(canalReflectionInRange(bounds,new T.Vector3(500,25,-300))).toBe(false);
    expect(canalReflectionInRange(bounds,new T.Vector3(500,-.2,-300))).toBe(false);
  });
  it("tracks the scene clock, rain and sun independently of other surfaces", () => {
    const root = new T.Group();
    const a = mountThiNgheWater(root,bounds);
    const b = mountThiNgheWater(root,bounds);
    const dir = new T.Vector3(.2,.9,.3).normalize();
    a.update(12.5,.67,.85,dir);
    expect(a.mesh.material.uniforms.clock.value).toBe(12.5);
    expect(a.mesh.material.uniforms.night.value).toBe(.67);
    expect(a.mesh.material.uniforms.rain.value).toBe(.85);
    expect(a.mesh.material.uniforms.sun.value.toArray()).toEqual(dir.toArray());
    expect(b.mesh.material.uniforms.clock.value).toBe(0);
    dir.set(0,1,0);
    expect(a.mesh.material.uniforms.sun.value.y).not.toBe(1);
  });
});
