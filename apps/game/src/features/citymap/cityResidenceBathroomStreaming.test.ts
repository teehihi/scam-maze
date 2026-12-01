import {describe,expect,it,vi} from "vitest";
import * as T from "three";
import {createResidenceSuiteAssets} from "./cityResidenceSuiteAssets";

const loadAsync=vi.hoisted(()=>vi.fn());
vi.mock("three/addons/loaders/GLTFLoader.js",()=>({GLTFLoader:class {
  setMeshoptDecoder(){return this;}
  loadAsync(url:string){return loadAsync(url);}
}}));

const flush=()=>new Promise<void>(resolve=>setTimeout(resolve,0));

describe("Sông Xanh sanitary fixtures load on demand",()=>{
  it("keeps new game and apartment prefetch free of bathroom assets, then shares one staged variant",async()=>{
    loadAsync.mockReset().mockImplementation(async()=>{
      const scene=new T.Group();
      scene.add(new T.Mesh(new T.BoxGeometry(1,2,1),new T.MeshStandardMaterial()));
      return {scene};
    });
    const world=new T.Group(), root=new T.Group(), a=new T.Group(), b=new T.Group();
    const fallbackA=new T.Group(),fallbackB=new T.Group();
    world.add(root);root.add(a,b);a.add(fallbackA);b.add(fallbackB);
    const jobs:Array<{publish:()=>void;near?:()=>boolean}>=[];
    const suites=createResidenceSuiteAssets(root,(_obj,publish,_discard,near)=>jobs.push({publish,near}));
    expect(loadAsync).not.toHaveBeenCalled();
    suites.prefetch();
    await flush();
    expect(loadAsync.mock.calls.some(([url])=>url.includes("bathroom-"))).toBe(false);
    suites.populate.bathroom(a,"warm",fallbackA);
    suites.populate.bathroom(b,"warm",fallbackB);
    await flush();
    expect(loadAsync.mock.calls.filter(([url])=>url.endsWith("/bathroom-warm.glb"))).toHaveLength(1);
    expect(fallbackA.visible).toBe(true);
    expect(fallbackB.visible).toBe(true);
    expect(jobs.at(-1)?.near?.()).toBe(true);
    jobs.at(-1)?.publish();
    await flush();
    const first=a.getObjectByName("residence-bathroom-warm"), second=b.getObjectByName("residence-bathroom-warm");
    expect(first).toBeDefined();
    expect(second).toBeDefined();
    expect(first).not.toBe(second);
    expect((first!.children[0] as T.Mesh).geometry).toBe((second!.children[0] as T.Mesh).geometry);
    expect(fallbackA.visible).toBe(false);
    expect(fallbackB.visible).toBe(false);
    expect(loadAsync.mock.calls.some(([url])=>url.endsWith("/bathroom-modern.glb"))).toBe(false);
    suites.dispose();
    expect(first?.parent).toBeNull();
    expect(second?.parent).toBeNull();
  });
});
