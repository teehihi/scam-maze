import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { describe, expect, it, vi } from "vitest";
import { createResidenceSuiteAssets, SUITE_LIVING_SLOTS, type ResidenceLivingFallback } from "./cityResidenceSuiteAssets";
import { canStandInTower, RESIDENCE_LEVELS, SUITE_LAYOUT } from "./cityResidencePlan";
import type { StageCityAsset } from "./cityAssetReveal";

const groups = () => ({
  sofa:new T.Group(),table:new T.Group(),armchair:new T.Group(),console:new T.Group(),tv:new T.Group(),
}) satisfies ResidenceLivingFallback;
const template = () => {
  const scene = new T.Group();
  scene.add(new T.Mesh(new T.BoxGeometry(2,1,1),new T.MeshStandardMaterial()));
  return {scene} as Awaited<ReturnType<GLTFLoader["loadAsync"]>>;
};
const settle = async () => {for(let i=0;i<10;i++)await Promise.resolve();};

describe("Sông Xanh living furnishings",()=>{
  it("draws the real furniture inside the collision envelope and keeps the walk alongside",()=>{
    const floor=RESIDENCE_LEVELS.find((l)=>l.id===12)!;
    const access={flatOpen:true,liftOpen:false,insideLift:false};
    for(const item of [SUITE_LAYOUT.sofa,SUITE_LAYOUT.table,SUITE_LAYOUT.console]){
      expect(canStandInTower(floor,item.x,item.z,access)).toBe(false);
    }
    expect(canStandInTower(floor,12.9,9.40,access)).toBe(true);
    const sofa=SUITE_LIVING_SLOTS[0];
    expect(sofa.size[2]).toBe(SUITE_LAYOUT.sofa.w);
    expect(sofa.size[0]).toBe(SUITE_LAYOUT.sofa.d);
    expect(SUITE_LIVING_SLOTS[1].size[2]).toBe(SUITE_LAYOUT.table.d);
  });

  it("keeps fallbacks until staged assets publish and shares loads across apartments",async()=>{
    vi.stubGlobal("fetch",vi.fn(async()=>new Response(null,{status:404})));
    const requested=vi.spyOn(GLTFLoader.prototype,"loadAsync").mockImplementation(async()=>template());
    try{
      const scene=new T.Scene(),root=new T.Group(),suite=new T.Group(),other=new T.Group();
      scene.add(root);root.add(suite,other);
      const a=groups(),b=groups();
      suite.add(...Object.values(a));other.add(...Object.values(b));
      const pending:(()=>void)[]=[];
      const stage:StageCityAsset=(_group,publish)=>{pending.push(publish);};
      const assets=createResidenceSuiteAssets(root,stage);
      assets.prefetch();await settle();
      expect(requested).toHaveBeenCalledTimes(1);
      expect(requested.mock.calls[0][0]).toContain("lobby/chair.glb");
      assets.populate(suite,a);
      await settle();
      expect(requested).toHaveBeenCalledTimes(4);
      expect(a.sofa.visible).toBe(true);
      pending.forEach(x=>x());await settle();
      expect(a.sofa.visible).toBe(false);
      expect(a.table.visible).toBe(false);
      expect(a.tv.visible).toBe(true);
      assets.populate(other,b);await settle();
      expect(requested).toHaveBeenCalledTimes(4);
      expect(other.getObjectByName("residence-unit-imported-console")).toBeTruthy();
      assets.dispose();
      expect(other.getObjectByName("residence-unit-imported-console")).toBeUndefined();
    }finally{vi.unstubAllGlobals();}
  });
});
