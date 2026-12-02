import { describe, expect, it, vi } from "vitest";
import * as T from "three";
import { readFileSync } from "node:fs";
import { entryFixtureDimensions,createResidenceFixtureAssets,splitResidenceLift,LIFT_APPEARANCE_TIMEOUT_MS } from "./cityResidenceFixtureAssets";

const loadAsync=vi.hoisted(()=>vi.fn());
vi.mock("three/addons/loaders/GLTFLoader.js",()=>({GLTFLoader:class {
  setMeshoptDecoder(){return this;}
  loadAsync(url:string){return loadAsync(url);}
}}));
function box(name:string,x=0){
  const box=new T.Mesh(new T.BoxGeometry(1,2,.1),new T.MeshStandardMaterial());box.name=name;
  box.position.x=x;
  return box;
}
function template(...meshes:T.Object3D[]){const g=new T.Group();g.add(...meshes);return {scene:g};}
function stageTree(){const world=new T.Group(),root=new T.Group();world.add(root);return root;}
async function flush(){await new Promise<void>(resolve=>setTimeout(resolve,0));}

describe("owner-supplied residence fixtures",()=>{
  it("places the thumb reader at handle height, inside the swinging leaf edge",()=>{
    const {slab,lock}=entryFixtureDimensions(1.472,2.23);
    expect(slab).toMatchObject({width:1.472,height:2.23});
    expect(lock.x+lock.width/2).toBeLessThan(slab.width);
    expect(lock.y).toBeCloseTo(1.012,2);
    expect(lock.height).toBeLessThan(.3);
  });
  it("is lazy, mounts the two parts once published and leaves them sharing the hinge",async()=>{
    loadAsync.mockReset().mockImplementation(async()=>template(box("source")));
    const root=stageTree(),mount=new T.Group(),mountedFallback=new T.Group();root.add(mount);mount.add(mountedFallback);
    const publish:Array<()=>void>=[];
    const fixtures=createResidenceFixtureAssets(root,(_scene,swap)=>publish.push(swap));
    expect(loadAsync).not.toHaveBeenCalled();
    fixtures.entryDoor(mount,1.472,2.23,mountedFallback);
    await flush(); expect(loadAsync).toHaveBeenCalledTimes(2); expect(mountedFallback.visible).toBe(true);
    publish.forEach(fn=>fn()); await flush();
    const slab=mount.getObjectByName("residence-authored-entry-oak-leaf");
    expect(slab?.parent).toBe(mount); expect(mountedFallback.visible).toBe(false);
    expect(new T.Box3().setFromObject(slab!).min.x).toBeCloseTo(0);
    expect(new T.Box3().setFromObject(slab!).max.x).toBeCloseTo(1.472);
    fixtures.dispose();
    expect(slab?.parent).toBeNull();
  });
  function originalKit() {
    const group=new T.Group(), shell=new T.Group(), floorPortal=new T.Group();
    shell.position.z=.112;floorPortal.position.z=.752;
    group.add(shell,floorPortal);
    for(const name of ["Object_4", "Object_6", "Object_7", "Object_8", "Object_9", "Object_10", "Object_11",
      "Object_29", "Object_30", "Object_36", "Object_37", "Object_38", "Object_40"])shell.add(box(name));
    for(const name of ["Object_17", "Object_18", "Object_20", "Object_22", "Object_23",
      "Object_25", "Object_26", "Object_27"])floorPortal.add(box(name));
    for(const name of ["mesh_2","mesh_3","mesh_9","mesh_10"]){
      const mesh=box(name);mesh.morphTargetInfluences=[0];
      (name==="mesh_2"||name==="mesh_3"?floorPortal:shell).add(mesh);
    }
    return group;
  }
  it("commits to the fallback after a stalled native asset and never swaps it under the rider",async()=>{
    const root=stageTree(),car=new T.Group(),oldCab=box("legacyCab");
    root.add(car);car.add(oldCab);oldCab.visible=false;
    const publish:Array<()=>void>=[];
    loadAsync.mockReset().mockImplementation(async()=>({scene:originalKit()}));
    const fixtures=createResidenceFixtureAssets(root,(_scene,swap)=>publish.push(swap));
    const clock=vi.spyOn(performance,"now").mockReturnValue(1000);
    const skin=fixtures.elevator(car,oldCab,false,()=>true,()=>undefined);
    expect(skin.isSettled(true)).toBe(false);
    expect(oldCab.visible).toBe(false);
    await flush();
    clock.mockReturnValue(1000+LIFT_APPEARANCE_TIMEOUT_MS);
    expect(skin.isSettled(true)).toBe(true);
    expect(oldCab.visible).toBe(true);
    publish.forEach(fn=>fn());await flush();
    expect(skin.isReady()).toBe(false);
    expect(oldCab.visible).toBe(true);
    expect(car.getObjectByName("residence-authored-elevator-cabin")).toBeUndefined();
    fixtures.dispose();
  });
  it("opens with the original fallback when the native kit is not usable",async()=>{
    loadAsync.mockReset().mockImplementation(async()=>template(box("not-the-cab")));
    const root=stageTree(),car=new T.Group(),oldCab=box("legacyCab");
    root.add(car);car.add(oldCab);oldCab.visible=false;
    const fixtures=createResidenceFixtureAssets(root);
    const skin=fixtures.elevator(car,oldCab,false,()=>true,()=>undefined);
    expect(skin.isSettled(true)).toBe(false);
    await flush();
    expect(skin.isSettled(true)).toBe(true);
    expect(skin.isReady()).toBe(false);
    expect(oldCab.visible).toBe(true);
    fixtures.dispose();
  });
  it("keeps original cab furniture, both door pairs, and calls separate with no procedural mix",async()=>{
    const source=originalKit();
    loadAsync.mockReset().mockImplementation(async()=>({scene:source}));
    const root=stageTree(),car=new T.Group(),floor=new T.Group();
    const oldCab=box("legacyCab"),oldHall=box("legacyLanding");
    root.add(car,floor);car.add(oldCab);floor.add(oldHall);
    car.position.y=32;
    const fixtures=createResidenceFixtureAssets(root);
    const cab=fixtures.elevator(car,oldCab,false,()=>true,()=>{});
    const landing=fixtures.elevator(floor,oldHall,true,()=>true,()=>{});
    cab.updateDoor(.73);landing.updateDoor(.45);
    expect(cab.isReady()).toBe(false);expect(oldCab.visible).toBe(true);
    await flush();
    expect(loadAsync).toHaveBeenCalledTimes(1);
    expect(car.position.y).toBe(32);
    expect(cab.isReady()).toBe(true);
    expect(oldCab.visible).toBe(false);expect(oldHall.visible).toBe(false);
    const newCab=car.getObjectByName("residence-authored-elevator-cabin")!;
    const newHall=floor.getObjectByName("residence-authored-elevator-landing")!;
    expect(newCab.getObjectByName("Object_4")).toBeDefined();
    expect(newCab.getObjectByName("Object_36")).toBeDefined();
    expect(newCab.getObjectByName("Object_40")).toBeDefined();
    expect(newHall.getObjectByName("Object_23")).toBeDefined();
    expect(newHall.getObjectByName("Object_27")).toBeDefined();
    expect(newHall.getObjectByName("Object_20")).toBeUndefined();
    expect(newCab.getObjectByName("mesh_2")).toBeUndefined();
    expect(newHall.getObjectByName("mesh_9")).toBeUndefined();
    expect((newCab.getObjectByName("mesh_10") as T.Mesh).morphTargetInfluences).toEqual([.73]);
    expect((newHall.getObjectByName("mesh_2") as T.Mesh).morphTargetInfluences).toEqual([.45]);
    const secondCab=splitResidenceLift(source,false)!;
    secondCab.updateDoor(2);
    expect((secondCab.kit.getObjectByName("mesh_10") as T.Mesh).morphTargetInfluences).toEqual([1]);
    expect((newCab.getObjectByName("mesh_10") as T.Mesh).morphTargetInfluences).toEqual([.73]);
    fixtures.dispose();
    expect(newCab.parent).toBeNull();expect(newHall.parent).toBeNull();
  });
  it("ships every original node and all four authored morph channels",()=>{
    const raw=readFileSync("public/assets/saigon/residences/fixtures/lift-cabin.glb");
    const json=JSON.parse(raw.subarray(20,20+raw.readUInt32LE(12)).toString("utf8"));
    expect(json.meshes).toHaveLength(25);
    const animatedNodes=json.animations[0].channels.map((x:{target:{node:number}})=>json.nodes[x.target.node].name);
    expect(animatedNodes).toEqual(["mesh_2","mesh_3","mesh_9","mesh_10"]);
    expect(raw.length).toBeLessThan(3_000_000);
  });
});
