import { describe, it, expect, vi } from "vitest";
import * as T from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { buildHoaHungTreeBatches, cityBroadleafSection, enableCityBroadleafPilot, mountHoaHungTreePilot, selectHoaHungTreeLods } from "./cityHoaHungTrees";
import type { StageCityAsset } from "./cityAssetReveal";

const makeTree=(x:number,z:number)=>({x,y:.2,z,scale:1.12,halfX:2.3,halfZ:2.7});
const trees=[0,7,17,35].map(x=>makeTree(x,0));
function fixture() {
  const material=new T.MeshStandardMaterial(), geo=new T.BoxGeometry(2,4,3).translate(0,2,0);
  const scenes=["near","mid","far"].map(name=>{
    const scene=new T.Group();scene.name=name;
    scene.add(new T.Mesh(geo,material));
    return scene;
  });
  return {geo,material,asset:{scenes} as unknown as GLTF};
}

describe("profiled Saigon broadleaf sections",()=>{
  it("recognizes only approved generated corridors and keeps one near slot and two mid slots",()=>{
    expect(enableCityBroadleafPilot(true,"")).toBe(false);
    expect(enableCityBroadleafPilot(true,"?debug=1&trees=pilot")).toBe(true);
    expect(enableCityBroadleafPilot(false,"?trees=classic")).toBe(false);
    expect(cityBroadleafSection(-92.6,23)).toBe("hoa-hung");
    expect(cityBroadleafSection(203,4.7)).toBe("song-xanh");
    expect(cityBroadleafSection(215,50)).toBeUndefined();
    expect(selectHoaHungTreeLods(trees,0,0,false)).toEqual(["near","mid","mid","far"]);
    expect(selectHoaHungTreeLods(trees,3.8,0,false,["near","mid","mid","far"])).toEqual(["near","mid","mid","far"]);
    expect(selectHoaHungTreeLods(trees,8,4,true)).toEqual(["far","far","far","far"]);
  });
  it("batches visible instances and fits all variants into the existing crown clearance",()=>{
    const {asset}=fixture();
    const result=buildHoaHungTreeBatches(asset,trees,false);
    result.apply(["near","mid","mid","far"]);
    expect(result.group.children.flatMap(o=>o instanceof T.InstancedMesh?[o.count]:[])).toEqual([1,2,1]);
    expect(result.group.userData.stats).toEqual({trees:4,triangles:48,drawCalls:3});
    const bounds=new T.Box3().setFromObject(result.group);
    expect(bounds.min.x).toBeGreaterThanOrEqual(-trees[0].halfX-.001);
    expect(bounds.max.x).toBeLessThanOrEqual(35+trees[3].halfX+.001);
    expect(bounds.min.y).toBeCloseTo(.2,5);
    const small=buildHoaHungTreeBatches(asset,trees,true);
    expect(small.group.children).toHaveLength(1);
    result.dispose();small.dispose();
  });
  it("loads only once near a corridor, retains the fallback on failure, and swaps only the active section",async()=>{
    const {asset,geo}=fixture();
    const load=vi.fn().mockResolvedValue(asset);
    const root=new T.Group(), first=new T.Group(), second=new T.Group();root.add(first,second);
    const stage=vi.fn<StageCityAsset>();
    const pilot=mountHoaHungTreePilot(root,[
      {id:"hoa-hung",trees,fallbacks:[first]},
      {id:"market",trees:[makeTree(200,0)],fallbacks:[second]},
    ],false,stage,load)!;
    pilot.update(-300,0);expect(load).not.toHaveBeenCalled();
    pilot.update(0,0);
    await vi.waitFor(()=>expect(stage).toHaveBeenCalledOnce());
    expect(first.visible&&second.visible).toBe(true);
    stage.mock.calls[0][1]();
    pilot.update(0,0);
    expect(first.visible).toBe(false);
    expect(second.visible).toBe(true);
    pilot.update(196,0);
    expect(first.visible).toBe(true);
    expect(second.visible).toBe(false);
    expect(load).toHaveBeenCalledOnce();
    const dispose=vi.spyOn(geo,"dispose");
    pilot.stop();
    expect(second.visible).toBe(true);
    expect(dispose).toHaveBeenCalledOnce();
    expect(root.children).toEqual([first,second]);

    const warning=vi.spyOn(console,"warn").mockImplementation(()=>{});
    const failed=mountHoaHungTreePilot(root,[{id:"hoa-hung",trees,fallbacks:[first]}],false,stage,
      ()=>Promise.reject(new Error("asset unavailable")))!;
    failed.update(0,0);
    await vi.waitFor(()=>expect(warning).toHaveBeenCalledOnce());
    expect(first.visible).toBe(true);
    warning.mockRestore();failed.stop();
  });
});
