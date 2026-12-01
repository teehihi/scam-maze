import * as T from "three";
import { describe, expect, it, vi } from "vitest";
import { POOL_POSTS, RESIDENCE_POOL_GARDEN } from "./cityResidenceAccess";
import { RESIDENCE_TOWERS } from "./cityResidencePlan";
import { RESIDENCE_POOL } from "./cityResidenceAmenitiesPlan";
import { isPoolReflectionView } from "./cityResidencePoolReflection";
import { mountResidencePoolWater } from "./cityResidencePoolWater";

describe("Sông Xanh pool optics",()=>{
  it("only captures the local bank from playable or modest overhead angles",()=>{
    const p = RESIDENCE_POOL.main;
    expect(isPoolReflectionView(p,new T.Vector3(p.x0-2,1.84,p.z0+2),.153)).toBe(true);
    expect(isPoolReflectionView(p,new T.Vector3(p.x1,9,p.z1),.153)).toBe(true);
    expect(isPoolReflectionView(p,new T.Vector3(p.x1,-1,p.z1),.153)).toBe(false);
    expect(isPoolReflectionView(p,new T.Vector3(p.x1,40,p.z1),.153)).toBe(false);
    expect(isPoolReflectionView(p,new T.Vector3(p.x1+45,1.8,p.z1),.153)).toBe(false);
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
      expect(u.poolCanopy.value.map((p:T.Vector3)=>[p.x,p.y])).toEqual(RESIDENCE_POOL_GARDEN.map(([x,z])=>[x,z]));
      expect(u.reflectedTowers.value.map((p:T.Vector2)=>p.toArray())).toEqual(RESIDENCE_TOWERS.map(({x,z})=>[x,z]));
      expect(u.poolLamps.value).toBe(v.poolLamps.value);
      expect(u.poolLamps.value.map((p:T.Vector2)=>p.toArray())).toEqual(POOL_POSTS);
      expect(u.waterDepths.value.y).toBeGreaterThan(v.waterDepths.value.y);
      sun.set(0,0,0);
      expect(u.poolSunDir.value.length()).toBeCloseTo(1);
    }finally{load.mockRestore();}
  });
});
