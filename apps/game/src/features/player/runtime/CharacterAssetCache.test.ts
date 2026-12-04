import * as THREE from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const pending=vi.hoisted(()=>vi.fn());
vi.mock("three/examples/jsm/loaders/GLTFLoader.js",()=>({
  GLTFLoader: class { load = pending; },
}));

beforeEach(()=>{vi.resetModules();pending.mockReset();});
afterEach(()=>vi.restoreAllMocks());

it("shares the same hands request, decoded GLTF and settled promise between the room and the phone",async()=>{
  const {CharacterAssetCache,ARMS_MODEL_PATH}=await import("./CharacterAssetCache");
  const room=CharacterAssetCache.loadArmsModel();
  const phone=CharacterAssetCache.loadArmsModel();
  expect(pending).toHaveBeenCalledOnce();
  expect(pending.mock.calls[0][0]).toBe(ARMS_MODEL_PATH);
  expect(phone).toBe(room);
  const model={scene:{name:"arms"},animations:[]};
  pending.mock.calls[0][1](model);
  expect(await room).toBe(model);
  expect(await phone).toBe(model);
  expect(CharacterAssetCache.loadArmsModel()).toBe(room);
  expect(pending).toHaveBeenCalledOnce();
});

it("does not poison a retry after the shared request fails",async()=>{
  const {CharacterAssetCache}=await import("./CharacterAssetCache");
  const first=CharacterAssetCache.loadArmsModel();
  pending.mock.calls[0][3](new Error("offline"));
  await expect(first).rejects.toThrow("offline");
  const retry=CharacterAssetCache.loadArmsModel();
  expect(retry).not.toBe(first);
  expect(pending).toHaveBeenCalledTimes(2);
  const model={scene:{name:"arms"},animations:[]};
  pending.mock.calls[1][1](model);
  expect(await retry).toBe(model);
});

it("releases viewmodel-owned materials without disposing the shared arm geometry",async()=>{
  const {CharacterArmsViewmodel}=await import("./CharacterArmsViewmodel");
  const instance=Object.create(CharacterArmsViewmodel.prototype) as InstanceType<typeof CharacterArmsViewmodel>;
  const group=new THREE.Group(), parent=new THREE.Group();
  const geometry=new THREE.BoxGeometry();
  const materials=[new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial()];
  const geometryDispose=vi.spyOn(geometry,"dispose");
  const materialDisposes=materials.map(material=>vi.spyOn(material,"dispose"));
  group.add(new THREE.Mesh(geometry,materials));
  parent.add(group);
  Object.assign(instance,{group});
  instance.dispose();
  expect(geometryDispose).not.toHaveBeenCalled();
  for (const disposed of materialDisposes) expect(disposed).toHaveBeenCalledOnce();
  expect(parent.children).toEqual([]);
  expect(group.children).toEqual([]);
});
