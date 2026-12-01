import * as T from "three";
import { describe, expect, it, vi } from "vitest";
import { POOL_POSTS, RESIDENCE_POOL_GARDEN } from "./cityResidenceAccess";
import { RESIDENCE_TOWERS } from "./cityResidencePlan";
import { RESIDENCE_POOL, RESIDENCE_POOL_ISLANDS, RESIDENCE_POOL_SURFACE_Y } from "./cityResidenceAmenitiesPlan";
import { isPoolReflectionView } from "./cityResidencePoolReflection";
import { mountPoolSplash } from "./cityResidencePoolSplash";
import { mountResidencePoolWater } from "./cityResidencePoolWater";

describe("Sông Xanh pool optics",()=>{
  it("only captures the local bank from playable or modest overhead angles",()=>{
    const p = RESIDENCE_POOL.main;
    expect(isPoolReflectionView(p,new T.Vector3(p.x0-2,1.84,p.z0+2),RESIDENCE_POOL_SURFACE_Y)).toBe(true);
    expect(isPoolReflectionView(p,new T.Vector3(p.x1,9,p.z1),RESIDENCE_POOL_SURFACE_Y)).toBe(true);
    expect(isPoolReflectionView(p,new T.Vector3(p.x1,-1,p.z1),RESIDENCE_POOL_SURFACE_Y)).toBe(false);
    expect(isPoolReflectionView(p,new T.Vector3(p.x1,40,p.z1),RESIDENCE_POOL_SURFACE_Y)).toBe(false);
    expect(isPoolReflectionView(p,new T.Vector3(p.x1+45,1.8,p.z1),RESIDENCE_POOL_SURFACE_Y)).toBe(false);
  });
  it("does not install a mirror render callback in software mode",()=>{
    const load=vi.spyOn(T.TextureLoader.prototype,"load").mockImplementation(()=>new T.Texture());
    try {
      const root=new T.Group();
      mountResidencePoolWater(root,[RESIDENCE_POOL.main],true);
      expect(root.children[0].onBeforeRender).toBe(T.Object3D.prototype.onBeforeRender);
      expect((root.children[0] as T.Mesh<T.PlaneGeometry,T.ShaderMaterial>).material.uniforms.poolReflectionReady.value).toBe(0);
    }finally{load.mockRestore();}
  });
  it("batches the three aerators and culls the effect when the player leaves",()=>{
    const root=new T.Group();
    const update=mountPoolSplash(root,true);
    const mesh=root.getObjectByName("residence-pool-main-aerators") as T.Mesh<T.BufferGeometry,T.ShaderMaterial>;
    expect(mesh.geometry.index?.count).toBe(18+3*3*6*24);
    update(7,.21,12);
    expect(mesh.parent?.visible).toBe(true);
    expect(mesh.material.uniforms.waterAge.value).toBe(7);
    update(9,.25,35);
    expect(mesh.parent?.visible).toBe(false);
    expect(mesh.material.uniforms.waterAge.value).toBe(7);
  });
  it("blends overcast optics into both pools while retaining clear and deep-night tuning",()=>{
    const load=vi.spyOn(T.TextureLoader.prototype,"load").mockImplementation(()=>new T.Texture());
    try {
      const root=new T.Group();
      const update=mountResidencePoolWater(root,[RESIDENCE_POOL.main,RESIDENCE_POOL.kids],true);
      const [main,kids]=root.children as T.Mesh<T.BufferGeometry,T.ShaderMaterial>[];
      const cloud=main.material.uniforms.poolOvercast;
      expect(kids.material.uniforms.poolOvercast).toBe(cloud);
      update(0,0,undefined,.18);
      expect(cloud.value).toBe(0);
      update(0,0,undefined,.55);
      expect(cloud.value).toBeCloseTo(.5);
      update(0,0,undefined,.68);
      expect(cloud.value).toBeGreaterThan(.90);
      update(0,.45);
      expect(cloud.value).toBeGreaterThan(0);
      expect(cloud.value).toBeLessThan(.5);
      update(0,1);
      expect(cloud.value).toBe(0);
    }finally{load.mockRestore();}
  });
  it("shares the live sky direction, cloud cover and real tree positions across both pools",()=>{
    const load=vi.spyOn(T.TextureLoader.prototype,"load").mockImplementation(()=>new T.Texture());
    try {
      const root=new T.Group();
      const update=mountResidencePoolWater(root,[RESIDENCE_POOL.main,RESIDENCE_POOL.kids]);
      const u=(root.children[0] as T.Mesh<T.PlaneGeometry,T.ShaderMaterial>).material.uniforms;
      const v=(root.children[1] as T.Mesh<T.PlaneGeometry,T.ShaderMaterial>).material.uniforms;
      const sun=new T.Vector3(-.81,-.48,-.29).normalize();
      update(17,.89,sun,.31);
      expect(u.poolReflectionMap).toBe(v.poolReflectionMap);
      expect(u.poolReflectionReady).not.toBe(v.poolReflectionReady);
      expect(u.poolReflectionMap.value).toBeNull();
      expect(u.poolSunDir).toBe(v.poolSunDir);
      expect(u.poolSunDir.value.toArray()).toEqual(sun.toArray());
      expect(u.poolCloud.value).toBe(.31);
      expect(v.poolNight.value).toBe(.89);
      expect(u.poolCanopy.value.map((p:T.Vector3)=>[p.x,p.y])).toEqual([
        ...RESIDENCE_POOL_GARDEN.map(([x,z])=>[x,z]),...RESIDENCE_POOL_ISLANDS.map(({x,z})=>[x,z]),
      ]);
      expect(u.bankWidth.value.image.width).toBe(192);
      expect(u.sunShelf.value).toBe(0);
      expect(v.sunShelf.value).toBe(1);
      expect(u.reflectedTowers.value.map((p:T.Vector2)=>p.toArray())).toEqual(RESIDENCE_TOWERS.map(({x,z})=>[x,z]));
      expect(u.poolLamps.value).toBe(v.poolLamps.value);
      expect(u.poolLamps.value.map((p:T.Vector2)=>p.toArray())).toEqual(POOL_POSTS);
      expect(u.waterDepths.value.y).toBeGreaterThan(v.waterDepths.value.y);
      sun.set(0,0,0);
      expect(u.poolSunDir.value.length()).toBeCloseTo(1);
    }finally{load.mockRestore();}
  });
});
