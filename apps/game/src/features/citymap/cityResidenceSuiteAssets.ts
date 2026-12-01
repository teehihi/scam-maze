import type { StageCityAsset } from "./cityAssetReveal";
import * as T from "three";
import { SUITE_LAYOUT } from "./cityResidencePlan";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { disposeScene } from "../testbus/openworld/simulation/scene-kit";

const BASE=`${import.meta.env.BASE_URL}assets/saigon/residences/`;
const SLOTS = [
  {asset:"console",path:"suites/media-console.glb",x:SUITE_LAYOUT.console.x,z:SUITE_LAYOUT.console.z,yaw:-Math.PI/2,size:[SUITE_LAYOUT.console.d,.475,SUITE_LAYOUT.console.w]},
  {asset:"armchair",path:"lobby/chair.glb",x:SUITE_LAYOUT.armchair.x,z:SUITE_LAYOUT.armchair.z,yaw:.63,size:[.73,.84,.73]},
] as const;

/** Imported meshes are fetched at most once for both towers, and only when a unit can be seen. */
export function createResidenceSuiteAssets(root:T.Object3D, stage?:StageCityAsset){
  const loader=new GLTFLoader();
  type Asset=typeof SLOTS[number]["asset"];
  type Template={scene:T.Group;minY:number;center:T.Vector3;size:T.Vector3};
  const cache=new Map<Asset,Promise<Template | null>>();
  const owned = new Set<T.Group>();
  const placed = new Set<T.Group>();
  let disposed=false, prefetched=false;
  function load(asset:Asset,path:string){
    const cached=cache.get(asset);if(cached)return cached;
    const pending=loader.loadAsync(BASE+path).then(({scene})=>{
      if(disposed){disposeScene(scene);throw new Error("Residence unmounted");}
      const box=new T.Box3().setFromObject(scene),size=box.getSize(new T.Vector3());
      if(Math.min(size.x,size.y,size.z)<.001){disposeScene(scene);throw new Error(`Empty GLB: ${asset}`);}
      const result = {scene,center:box.getCenter(new T.Vector3()),size,minY:box.min.y};
      owned.add(scene);
      if (!stage) return result;
      return new Promise<Template | null>(resolve => stage(scene, () => resolve(result), () => resolve(null)));
    });
    cache.set(asset,pending);
    return pending;
  }
  return {
    prefetch() {
      if (prefetched || disposed) return;
      prefetched = true;
      for (const {asset,path} of SLOTS) void load(asset,path).catch(() => {});
    },
    populate(group:T.Group,fallback:Record<Asset,T.Group>) {
      for(const {asset,path,x,z,size,yaw} of SLOTS){
        void load(asset,path).then(result=>{
          if(!result||disposed||!root.parent||!group.parent)return;
          const {scene,center,minY,size:bounds}=result;
          const object=new T.Group();object.name=`residence-unit-imported-${asset}`;
          object.position.set(x,0,z);object.rotation.y=yaw;
          const fit=new T.Group(),model=scene.clone(true);
          model.position.sub(new T.Vector3(center.x,minY,center.z));
          fit.scale.set(size[0]/bounds.x,size[1]/bounds.y,size[2]/bounds.z);
          fit.add(model);object.add(fit);group.add(object);placed.add(object);
          fallback[asset].visible=false;
        }).catch(error=>{if(!disposed)console.warn("[residence] Apartment GLB load failed",asset,error);});
      }
    },
    dispose(){
      disposed=true;
      // Templates own shared buffers/maps; dispose even when all units remained unpublished.
      for (const instance of placed) instance.removeFromParent();
      placed.clear();
      for (const scene of owned) disposeScene(scene);
      owned.clear();
      cache.clear();
    },
  };
}
export type PopulateResidenceSuite=ReturnType<typeof createResidenceSuiteAssets>["populate"];
