import * as T from "three";
import { expect, it } from "vitest";
import { rigCartVendor } from "./cartVendorRig";

it("keeps the tapered cup wall outside the posed grip vertices", () => {
  const source = new T.Group();
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute([
    -.166, .950, -.123,
    -.143, .978, -.129,
    -.161, .961, -.140,
  ], 3));
  const mat = new T.MeshStandardMaterial();
  source.add(new T.Mesh(geo, mat));
  const vendor = rigCartVendor(source);
  vendor.rig.position.set(4, .1, -3);
  vendor.rig.rotation.y = Math.PI / 2;
  vendor.pose(0, .75, 0);
  vendor.rig.updateMatrixWorld(true);
  const palm = vendor.palm.getWorldPosition(new T.Vector3());
  const center = palm.clone().add(new T.Vector3(0, -.05, 0));
  const height = .125;
  const wall = [.035, .043, .048];
  vendor.keepCupOutsideFingers(center, wall, height);
  const skin = vendor.rig.children.find((child): child is T.SkinnedMesh => child instanceof T.SkinnedMesh)!;
  const finger = new T.Vector3();
  for (let i = 0; i < 3; i++) {
    skin.getVertexPosition(i, finger).applyMatrix4(skin.matrixWorld);
    const level = (finger.y - center.y) / height;
    expect(level).toBeGreaterThanOrEqual(0);
    expect(level).toBeLessThanOrEqual(1);
    const bin = level * (wall.length - 1);
    const radius = T.MathUtils.lerp(wall[Math.floor(bin)], wall[Math.ceil(bin)], bin % 1);
    expect(Math.hypot(finger.x - center.x, finger.z - center.z)).toBeGreaterThanOrEqual(radius - 1e-7);
  }
  vendor.release();
  geo.dispose();
  mat.dispose();
});

it("conforms only the grip to the seated cup and restores the hand on release", () => {
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute([-.166, .95, -.125, 0, 1.52, 0], 3));
  const mat = new T.MeshStandardMaterial();
  const source = new T.Group().add(new T.Mesh(g, mat));
  const vendor = rigCartVendor(source);
  vendor.pose(0, 0, 0);
  vendor.rig.updateMatrixWorld(true);
  const skin = vendor.rig.children.find((child): child is T.SkinnedMesh => child instanceof T.SkinnedMesh)!;
  const points = skin.geometry.getAttribute("position");
  const original = points.getX(0);
  const cup = new T.Vector3(-.201, .91, -.125);
  vendor.closeFingersAroundCup(cup, [.045, .045], .13);
  expect(points.getX(0) - original).toBeCloseTo(.0105);
  expect(points.getY(0)).toBeCloseTo(.95);
  expect(points.getX(1)).toBe(0);
  vendor.pose(0, 0, 0);
  expect(points.getX(0)).toBe(original);
  vendor.release();
  g.dispose(); mat.dispose();
});
