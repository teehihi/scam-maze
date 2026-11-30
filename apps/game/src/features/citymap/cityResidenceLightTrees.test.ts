import * as T from "three";
import { describe, expect, it } from "vitest";
import { mountResidenceLightTrees, residenceLightTreeFootprint, residenceTreeDetail } from "./cityResidenceLightTrees";
import { songXanhNightSkyWeight } from "./saigonDaySky";

const site={x:198,z:87,height:11.5,radius:4.1,baseRadius:2.77};
describe("Sông Xanh architectural supertrees",()=>{
  it("keeps planter bounds fixed and selects three tiers with entry and exit hysteresis",()=>{
    expect(residenceLightTreeFootprint(site)).toEqual({height:11.5,radius:4.1,baseRadius:2.77});
    expect(residenceTreeDetail(42,0,false)).toBe(1);
    expect(residenceTreeDetail(24,1,false)).toBe(2);
    expect(residenceTreeDetail(32,2,false)).toBe(2);
    expect(residenceTreeDetail(32,1,false)).toBe(1);
    expect(residenceTreeDetail(79,1,false)).toBe(1);
    expect(residenceTreeDetail(85,1,false)).toBe(0);
    expect(residenceTreeDetail(12,1,true)).toBe(1);
  });
  it("leaves day-only metal visible and adds shared curved LED circuits only at night",()=>{
    const scene=new T.Group();
    const tree=mountResidenceLightTrees(scene,[site],false);
    const camera=new T.Vector3(199,2,89);
    tree.update(0,camera);
    const top=scene.getObjectByName("residence-light-tree-lod-2")!;
    const steel=top.getObjectByName("residence-light-tree-open-structure") as T.Mesh;
    const ribbons=top.getObjectByName("residence-light-tree-light-circuits") as T.Mesh;
    const pixels=top.getObjectByName("residence-light-tree-pixel-diodes") as T.Points;
    expect(top.visible).toBe(true);
    expect(ribbons.visible).toBe(false);
    expect(steel.geometry.getAttribute("normal").count).toBeGreaterThan(2500);
    const lightCount=ribbons.geometry.getAttribute("aCircuit").count;
    expect(lightCount).toBeGreaterThan(700);
    expect(pixels.geometry.getAttribute("position").count).toBeGreaterThan(320);
    tree.update(1,camera);
    expect(ribbons.visible).toBe(true);
    expect(pixels.visible).toBe(true);
    const night=(ribbons.material as T.ShaderMaterial).uniforms.uNight.value;
    expect(night).toBe(1);
    tree.update(1,new T.Vector3(350,2,87));
    expect(top.visible).toBe(false);
    expect(scene.getObjectByName("residence-light-tree-lod-0")?.visible).toBe(true);
    scene.traverse(o=>expect(o instanceof T.Light).toBe(false));
  });
  it("applies the night-sky grade only near the park",()=>{
    expect(songXanhNightSkyWeight(198,87)).toBe(1);
    expect(songXanhNightSkyWeight(257,87)).toBeLessThan(1);
    expect(songXanhNightSkyWeight(0,0)).toBe(0);
  });
});
