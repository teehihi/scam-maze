import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { expect, it } from "vitest";
import { batch } from "./scene-kit";

it("expands and batches opaque props without changing geometry bytes, materials, shadows or sources", () => {
  const group = new T.Group();
  group.position.set(8, 2, -3);
  group.rotation.y = .43;
  const surface = new T.MeshStandardMaterial();
  const shared = new T.BoxGeometry(2, 3, 5, 2, 2, 2);
  const nonindexed = new T.PlaneGeometry(3, 4).toNonIndexed();
  const items = [new T.Mesh(shared,surface),new T.Mesh(shared,surface),new T.Mesh(nonindexed,surface)];
  const originals = items.map(item => new Float32Array(item.geometry.getAttribute("position").array));
  const originalIndex = Array.from(shared.index!.array);
  const child = new T.Group();
  child.scale.set(.8,2,1.5);
  child.rotation.set(.1,-.25,.32);
  group.add(child);
  for (const [i,item] of items.entries()) {
    item.position.set(i * 3, 2-i, -i);
    item.rotation.set(i*.2,i*.11,-i*.05);
    item.castShadow = true;
    item.receiveShadow = false;
    child.add(item);
  }
  const transparent = new T.Mesh(shared,new T.MeshBasicMaterial({transparent:true}));
  child.add(transparent);
  group.updateMatrixWorld(true);
  const rootInv = group.matrixWorld.clone().invert();
  const prior = items.map(item => {
    const clone = item.geometry.clone().applyMatrix4(new T.Matrix4().multiplyMatrices(rootInv,item.matrixWorld));
    return clone.index ? clone.toNonIndexed() : clone;
  });
  const expected = mergeGeometries(prior)!;
  batch(group);
  const merged = group.children.find((item): item is T.Mesh => item instanceof T.Mesh)!;
  expect(merged.geometry.index).toBeNull();
  for (const name of ["position","normal","uv"]) {
    expect(merged.geometry.getAttribute(name).array).toEqual(expected.getAttribute(name).array);
  }
  expect(merged.material).toBe(surface);
  expect(merged.castShadow).toBe(true);
  expect(merged.receiveShadow).toBe(false);
  expect(transparent.parent).toBe(child);
  expect(Array.from(shared.index!.array)).toEqual(originalIndex);
  for (const [i,item] of items.entries()) expect(item.geometry.getAttribute("position").array).toEqual(originals[i]);
});
