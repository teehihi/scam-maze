import type { StageCityAsset } from "./cityAssetReveal";
import * as T from "three";
import { SUITE_LAYOUT } from "./cityResidencePlan";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { disposeScene } from "../testbus/openworld/simulation/scene-kit";

export type ResidenceBathroomStyle = "warm"|"modern";
const BASE=`${import.meta.env.BASE_URL}assets/saigon/residences/`;
export const SUITE_LIVING_SLOTS = [
  {asset:"sofa",path:"suites/suite-linen-sofa.glb",x:SUITE_LAYOUT.sofa.x,y:.012,z:SUITE_LAYOUT.sofa.z,
    yaw:Math.PI/2,size:[SUITE_LAYOUT.sofa.d,.89,SUITE_LAYOUT.sofa.w]},
  {asset:"table",path:"suites/suite-wood-coffee-table.glb",x:SUITE_LAYOUT.table.x,y:.012,z:SUITE_LAYOUT.table.z,
    yaw:0,size:[SUITE_LAYOUT.table.w,.53,SUITE_LAYOUT.table.d]},
  {asset:"console",path:"suites/suite-tv-stand.glb",x:SUITE_LAYOUT.console.x,y:0,z:SUITE_LAYOUT.console.z,
    yaw:-Math.PI/2,size:[SUITE_LAYOUT.console.d,.475,SUITE_LAYOUT.console.w]},
  {asset:"armchair",path:"lobby/chair.glb",x:SUITE_LAYOUT.armchair.x,y:0,z:SUITE_LAYOUT.armchair.z,
    yaw:.63,size:[.73,.84,.73]},
] as const;

type FurnitureSlot = typeof SUITE_LIVING_SLOTS[number];
const PRIVATE_TV={asset:"tv",path:"suite-sony-oled.private.glb",x:15.043,y:.930,z:SUITE_LAYOUT.console.z,
  yaw:-Math.PI/2,size:[1.722,.988,.062]} as const;
const PRIVATE_TABLE={...SUITE_LIVING_SLOTS[1],asset:"loft",path:"suite-loft-table.private.glb",size:[SUITE_LAYOUT.table.w,.51,SUITE_LAYOUT.table.d]} as const;
type Slot = FurnitureSlot|typeof PRIVATE_TV|typeof PRIVATE_TABLE;
export type ResidenceLivingFallback = Record<FurnitureSlot["asset"]|"tv",T.Group>;
const localPrivateAssets=()=>import.meta.env.DEV && typeof location!=="undefined" &&
  /^(?:localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);

/** Imported meshes are fetched at most once for both towers, and only when a unit can be seen. */
export function createResidenceSuiteAssets(root:T.Object3D, stage?:StageCityAsset){
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  type Asset=Slot["asset"]|ResidenceBathroomStyle;
  type Template={scene:T.Group;minY:number;center:T.Vector3;size:T.Vector3};
  const cache=new Map<Asset,Promise<Template | null>>();
  const owned = new Set<T.Group>();
  const placed = new Set<T.Group>();
  let disposed=false, prefetched=false;
  function load(asset:Asset,path:string,near?:()=>boolean){
    const cached=cache.get(asset);if(cached)return cached;
    const pending=loader.loadAsync(BASE+path).then(({scene})=>{
      if(disposed){disposeScene(scene);throw new Error("Residence unmounted");}
      const box=new T.Box3().setFromObject(scene),size=box.getSize(new T.Vector3());
      if(Math.min(size.x,size.y,size.z)<.001){disposeScene(scene);throw new Error(`Empty GLB: ${asset}`);}
      const result = {scene,center:box.getCenter(new T.Vector3()),size,minY:box.min.y};
      owned.add(scene);
      if (!stage) return result;
      return new Promise<Template | null>(resolve => stage(scene, () => resolve(result), () => resolve(null), near));
    });
    cache.set(asset,pending);
    return pending;
  }
  const privateAvailability=new Map<string,Promise<boolean>>();
  const livingOwners=new Map<Slot["asset"],Set<T.Group>>();
  function activeLivingOwner(asset:Slot["asset"],group:T.Group){
    const groups=livingOwners.get(asset)??new Set<T.Group>();
    groups.add(group);livingOwners.set(asset,groups);
    return ()=>[...groups].some(g=>g.visible&&g.parent?.visible===true);
  }
  function checkPrivate(path:string) {
    if(!localPrivateAssets())return Promise.resolve(false);
    let check=privateAvailability.get(path);
    if(!check){
      check=fetch(BASE+path,{method:"HEAD"})
        .then(r=>r.ok&&r.headers.get("Content-Type")?.startsWith("model/gltf-binary")===true,()=>false);
      privateAvailability.set(path,check);
    }
    return check;
  }
  function mount(group:T.Group,fallback:T.Group,slot:Slot,result:Template | null) {
    if(!result||disposed||!root.parent||!group.parent)return;
    const {scene,center,minY,size:bounds}=result;
    const {asset,x,y,z,size,yaw}=slot;
    const object=new T.Group();object.name=`residence-unit-imported-${asset}`;
    object.position.set(x,y,z);object.rotation.y=yaw;
    const fit=new T.Group(),model=scene.clone(true);
    model.position.sub(new T.Vector3(center.x,minY,center.z));
    fit.scale.set(size[0]/bounds.x,size[1]/bounds.y,size[2]/bounds.z);
    fit.add(model);object.add(fit);group.add(object);placed.add(object);
    fallback.visible=false;
  }
  async function populateSlot(group:T.Group,fallback:ResidenceLivingFallback,slot:FurnitureSlot,loft:boolean) {
    if (slot.asset==="table" && loft && await checkPrivate(PRIVATE_TABLE.path) && !disposed) {
      const table=await load(PRIVATE_TABLE.asset,PRIVATE_TABLE.path,activeLivingOwner(PRIVATE_TABLE.asset,group)).catch(()=>null);
      if(table){mount(group,fallback.table,PRIVATE_TABLE,table);return;}
    }
    if(disposed)return;
    mount(group,fallback[slot.asset],slot,await load(slot.asset,slot.path,activeLivingOwner(slot.asset,group)));
  }
  function populate(group:T.Group,fallback:ResidenceLivingFallback,loft=false) {
    for(const slot of SUITE_LIVING_SLOTS)void populateSlot(group,fallback,slot,loft)
      .catch(error=>{if(!disposed)console.warn("[residence] Apartment GLB load failed",slot.asset,error);});
    void checkPrivate(PRIVATE_TV.path).then(async available=>{
      if(available&&!disposed)mount(group,fallback.tv,PRIVATE_TV,await load(PRIVATE_TV.asset,PRIVATE_TV.path,activeLivingOwner(PRIVATE_TV.asset,group)));
    }).catch(()=>{}); // Public/offline play keeps the small, authored OLED.
  }
  function bathroom(group:T.Group,style:ResidenceBathroomStyle,fallback:T.Group){
    void load(style,`suites/bathroom-${style}.glb`,()=>group.visible&&group.parent?.visible===true).then(result=>{
      if(!result||disposed||!root.parent||!group.parent)return;
      const object=result.scene.clone(true);
      object.name=`residence-bathroom-${style}`;
      group.add(object);placed.add(object);
      fallback.visible=false;
    }).catch(error=>{if(!disposed)console.warn("[residence] Bathroom GLB load failed",style,error);});
  }
  return {
    prefetch() {
      if (prefetched || disposed) return;
      prefetched = true;
      // Preserve the previous chair prefetch on elevator selection. New living-room assets wait for
      // mountSuite.furnish(): the living unit actually becomes visible before any of them is requested.
      const {asset,path}=SUITE_LIVING_SLOTS[3];
      void load(asset,path).catch(() => {});
    },
    populate:Object.assign(populate,{bathroom}),
    dispose(){
      disposed=true;
      // Templates own shared buffers/maps; dispose even when all units remained unpublished.
      for (const instance of placed) instance.removeFromParent();
      placed.clear();
      for (const scene of owned) disposeScene(scene);
      owned.clear();
      cache.clear();
      privateAvailability.clear();
      livingOwners.clear();
    },
  };
}
type SuiteAssets=ReturnType<typeof createResidenceSuiteAssets>["populate"];
export type PopulateResidenceSuite=((...args:Parameters<SuiteAssets>)=>void)&{bathroom?:SuiteAssets["bathroom"]};
