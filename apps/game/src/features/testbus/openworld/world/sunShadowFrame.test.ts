import { DirectionalLight, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { SunShadowFrame, SUN_SHADOW_SETBACK } from "./sunShadowFrame";

function world() {
  const light = new DirectionalLight();
  const camera = light.shadow.camera;
  camera.left = camera.bottom = -26;
  camera.right = camera.top = 26;
  camera.near = 2;
  camera.far = SUN_SHADOW_SETBACK * 2;
  camera.updateProjectionMatrix();
  light.shadow.mapSize.set(1024, 1024);
  const frame = new SunShadowFrame();
  const update = (focus: Vector3, solar: Vector3) => {
    frame.position(light, focus, solar);
    light.updateMatrixWorld();
    light.shadow.updateMatrices(light);
  };
  return { light, frame, update };
}

describe("world-anchored sunlight shadows", () => {
  it("ignores camera movement within a cell, and only shifts coverage by whole texels across cells", () => {
    const { light, frame, update } = world();
    const direction = new Vector3(.1, .91, -.41).normalize();
    const site = new Vector3(242.4, .16, 100.5);
    update(new Vector3(242, 1.7, 100), direction);
    const initial = site.clone().applyMatrix4(light.shadow.matrix);
    frame.recordRender();
    update(new Vector3(243, 2.1, 99), direction);
    expect(frame.needsRefresh()).toBe(false);
    expect(site.clone().applyMatrix4(light.shadow.matrix)).toEqual(initial);
    update(new Vector3(248, 2.1, 106), direction);
    expect(frame.needsRefresh()).toBe(true);
    const texelShift = site.clone().applyMatrix4(light.shadow.matrix).sub(initial).multiplyScalar(1024);
    expect(texelShift.x).toBeCloseTo(Math.round(texelShift.x), 8);
    expect(texelShift.y).toBeCloseTo(Math.round(texelShift.y), 8);
    expect(light.position.clone().sub(light.target.position).normalize().distanceTo(direction)).toBeLessThan(1e-12);
  });

  it("redraws on a meaningful change in sun angle even when the player is still", () => {
    const { light, frame, update } = world();
    const focus = new Vector3(243, 1.7, 110);
    const noon = new Vector3(0, 1, -.45).normalize();
    update(focus, noon);
    expect(frame.needsRefresh()).toBe(true);
    frame.recordRender();
    update(focus, noon.clone().add(new Vector3(.002, 0, 0)));
    expect(frame.needsRefresh()).toBe(false);
    const afternoon = new Vector3(-.61, .55, -.22).normalize();
    update(focus, afternoon);
    expect(frame.needsRefresh()).toBe(true);
    expect(light.position.clone().sub(light.target.position).normalize().distanceTo(afternoon)).toBeLessThan(1e-12);
    frame.recordRender();
    expect(frame.needsRefresh()).toBe(false);
    frame.invalidate();
    expect(frame.needsRefresh()).toBe(true);
  });

  it("keeps a tall building silhouette in the atlas depth range under high sun", () => {
    const { light, update } = world();
    update(new Vector3(242, 1.7, 130), new Vector3(0, 1, -.45));
    const roof = new Vector3(242, 76, 112.5).applyMatrix4(light.shadow.matrix);
    expect(roof.z).toBeGreaterThan(0);
    expect(roof.z).toBeLessThan(1);
  });
});
