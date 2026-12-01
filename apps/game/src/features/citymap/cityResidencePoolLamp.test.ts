// @vitest-environment node
import { readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POOL_LAMP_LENS_Y, POOL_POSTS, mountPoolApproachLights, poolLanternAmount } from "./cityResidenceAccess";
import { instancePoolPathLamp, mountPoolPathLampModel } from "./cityResidencePoolLamp";

const readLamp=()=>{
  const bytes=Uint8Array.from(readFileSync(new URL("./assets/pool-path-lamp.glb",import.meta.url)));
  return new GLTFLoader().parseAsync(bytes.buffer,"");
};

afterEach(()=>vi.restoreAllMocks());

describe("Sông Xanh pool path fixture",()=>{
  it("mounts the adapted vintage GLB in four instanced draws, keeping every optic at the shared light height",async()=>{
    const {scene}=await readLamp();
    const {batch,optics}=instancePoolPathLamp(scene,POOL_POSTS,POOL_LAMP_LENS_Y);
    expect(batch.children).toHaveLength(4);
    expect(optics).toHaveLength(1);
    const optic=batch.getObjectByName("residence-pool-model-lamp-Lantern_Glass") as T.InstancedMesh;
    expect(optic).toBeInstanceOf(T.InstancedMesh);
    expect(optics[0].transparent).toBe(false);
    optic.geometry.computeBoundingBox();
    const center=optic.geometry.boundingBox!.getCenter(new T.Vector3());
    const m=new T.Matrix4();
    let triangles=0;
    for(const part of batch.children as T.InstancedMesh[]){
      expect(part.count).toBe(POOL_POSTS.length);
      triangles+=(part.geometry.index?.count ?? part.geometry.getAttribute("position").count)/3;
    }
    expect(triangles).toBeLessThan(3600);
    for(const [i,[x,z]] of POOL_POSTS.entries()){
      optic.getMatrixAt(i,m);
      const lens=center.clone().applyMatrix4(m);
      expect(lens.x).toBeCloseTo(x,4);
      expect(lens.y).toBeCloseTo(POOL_LAMP_LENS_Y,5);
      expect(lens.z).toBeCloseTo(z,4);
    }
  });

  it("requests the asset once on approach and preserves the current light level when it is published",async()=>{
    const gltf=await readLamp();
    const load=vi.spyOn(GLTFLoader.prototype,"loadAsync").mockResolvedValue(gltf);
    const root=new T.Group();
    new T.Group().add(root);
    const stage=vi.fn((_batch,publish:()=>void)=>publish());
    const model=mountPoolPathLampModel(root,POOL_POSTS,POOL_LAMP_LENS_Y,stage);
    model.prefetch(150,1.6);
    model.prefetch(30,74);
    expect(load).not.toHaveBeenCalled();
    model.update(.5);
    model.prefetch(135,1.6);
    model.prefetch(5,1.6);
    await Promise.resolve();
    expect(load).toHaveBeenCalledOnce();
    expect(stage).toHaveBeenCalledOnce();
    const optic=root.getObjectByName("residence-pool-model-lamp-Lantern_Glass") as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
    expect(optic.material.emissiveIntensity).toBeCloseTo(.7);
    model.update(0);
    expect(optic.material.emissiveIntensity).toBe(0);
    expect(optic.material.color.getHexString()).toBe("9babb7");
    model.update(1);
    expect(optic.material.color.getHexString()).toBe("f3c783");
    expect(optic.material.emissiveIntensity).toBeCloseTo(1.4);
  });

  it("never illuminates the deck in daylight and fades in after sundown",()=>{
    expect(poolLanternAmount(0,1)).toBe(0);
    expect(poolLanternAmount(1,.08)).toBe(0);
    expect(poolLanternAmount(1,0)).toBe(0);
    expect(poolLanternAmount(.3,-.09)).toBeGreaterThan(0);
    expect(poolLanternAmount(1,-.3)).toBe(1);
  });

  it("registers base-width collisions before any browser asset is available",()=>{
    const spat=vi.fn();
    const ground=new T.MeshStandardMaterial();
    mountPoolApproachLights(new T.Group(),ground,true,spat);
    expect(spat.mock.calls.map(([p])=>p)).toEqual(POOL_POSTS.map(([x,z])=>({x0:x-.25,x1:x+.25,z0:z-.25,z1:z+.25})));
    ground.dispose();
  });
});
