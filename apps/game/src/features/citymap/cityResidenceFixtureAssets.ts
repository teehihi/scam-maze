import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import type { StageCityAsset } from "./cityAssetReveal";
import { disposeScene } from "../testbus/openworld/simulation/scene-kit";

const BASE = `${import.meta.env.BASE_URL}assets/saigon/residences/fixtures/`;
const PATHS = { oak: "apartment-oak-leaf.glb", lock: "apartment-fingerprint.glb", lift: "lift-cabin.glb" } as const;
type FixtureKey = keyof typeof PATHS;
type Template = { scene: T.Group; bounds: T.Box3 };

export function entryFixtureDimensions(width: number, height: number) {
  return {
    slab: { width, height, thickness: .104 },
    lock: { x: width - Math.min(.104, width * .115), y: Math.min(1.07,height * .454),
      width: .051, height: .286, thickness: .144 },
  };
}

function scaledCopy(template: Template, size: T.Vector3, anchor: T.Vector3, atHinge = false) {
  const bounds=template.bounds;
  const extent=bounds.getSize(new T.Vector3());
  const pivot=bounds.getCenter(new T.Vector3());
  if(atHinge){pivot.x=bounds.min.x; pivot.y=bounds.min.y;}
  const fit=new T.Group();
  fit.position.copy(anchor);
  fit.scale.set(size.x/extent.x,size.y/extent.y,size.z/extent.z);
  const child=template.scene.clone(true);
  child.position.sub(pivot);
  fit.add(child);
  return fit;
}

/** Coordinates remain native to the authored GLB before the shared unit transforms. */
const CABIN_SCALE = new T.Vector3(2.30, 1.57, 2.70);
const CABIN_ORIGIN = new T.Vector3(0, 1.322, -1.724);
const LANDING_SCALE = new T.Vector3(2.30, 1.346, 2.70);
const LANDING_ORIGIN = new T.Vector3(0, 1.164, -1.586);
const CABIN_PAIRS = ["mesh_9", "mesh_10"] as const;
const LANDING_PAIRS = ["mesh_2", "mesh_3"] as const;
const CABIN_PARTS = ["Object_4", "Object_6", "Object_7", "Object_8", "Object_9", "Object_10", "Object_11",
  "Object_29", "Object_30", "Object_36", "Object_37", "Object_38", "Object_40", ...CABIN_PAIRS];
const LANDING_PARTS = ["Object_17", "Object_18", "Object_22", "Object_23", "Object_25", "Object_26", "Object_27", ...LANDING_PAIRS];

type LiftSkin = { updateDoor(open: number): void; isReady():boolean; isSettled(boarding?:boolean):boolean };
export const LIFT_APPEARANCE_TIMEOUT_MS = 6000;

/** Once an accessible cabin opens with a fallback, a late request may not replace it. */
export function createLiftAppearanceChoice() {
  let choice:"pending"|"native"|"fallback"="pending";
  let deadline=Infinity;
  return {
    beginBoarding(now:number) { deadline=Math.min(deadline,now+LIFT_APPEARANCE_TIMEOUT_MS); },
    installNative() { if(choice!=="pending")return false; choice="native"; return true; },
    useFallback() { if(choice==="pending")choice="fallback"; },
    state(now:number) { if(choice==="pending"&&now>=deadline)choice="fallback"; return choice; },
  };
}
type AddLiftControls = (kit:T.Group)=>void|(()=>void);

/** Install the actual cab or landing asset with the original node matrices and door morph targets. */
export function splitResidenceLift(source: T.Group, landing: boolean) {
  const original=source.clone(true);
  original.updateMatrixWorld(true);
  const kit=new T.Group();
  const parts=landing?LANDING_PARTS:CABIN_PARTS;
  const doors=landing?LANDING_PAIRS:CABIN_PAIRS;
  const moving:T.Mesh[]=[];
  for(const name of parts){
    const part=original.getObjectByName(name);
    if(!part)return null;
    const transform=part.matrixWorld.clone();
    part.removeFromParent();transform.decompose(part.position,part.quaternion,part.scale);
    kit.add(part);
    if(doors.some(door=>name===door)){
      const mesh=part as T.Mesh;
      if(!mesh.morphTargetInfluences?.length)return null;
      moving.push(mesh);
    }
  }
  // The original landing contains a fixed “1” glyph (Object_20); display the live floor instead.
  kit.position.copy(landing?LANDING_ORIGIN:CABIN_ORIGIN);
  kit.scale.copy(landing?LANDING_SCALE:CABIN_SCALE);
  const updateDoor=(value:number)=>{
    const open=T.MathUtils.clamp(value,0,1);
    for(const leaf of moving)leaf.morphTargetInfluences![0]=open;
  };
  return {kit,updateDoor};
}

/** Reuse GPU resources across installed instances, but retain one clear owner for disposal. */
export function createResidenceFixtureAssets(root: T.Object3D, stage?: StageCityAsset) {
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const cache=new Map<FixtureKey, Promise<Template | null>>();
  const owned=new Set<T.Group>();
  const mounted=new Set<T.Object3D>();
  const extras=new Set<()=>void>();
  let disposed=false;
  function load(key: FixtureKey, near?: () => boolean) {
    const cached=cache.get(key);
    if(cached)return cached;
    const pending=loader.loadAsync(BASE+PATHS[key]).then(({scene})=>{
      if(disposed){disposeScene(scene);return null;}
      const bounds=new T.Box3().setFromObject(scene,true);
      const size=bounds.getSize(new T.Vector3());
      if(Math.min(size.x,size.y,size.z)<.001){
        disposeScene(scene);
        throw new Error(`Invalid fixture bounds: ${key}`);
      }
      owned.add(scene);
      const template={scene,bounds};
      if(!stage) return template;
      return new Promise<Template | null>(resolve=>stage(scene,()=>resolve(template),()=>resolve(null),near));
    }).catch(error=>{
      if(!disposed)console.warn("[residence] Imported fixture unavailable; preserving procedural fallback",key,error);
      return null;
    });
    cache.set(key,pending);
    return pending;
  }
  function place(parent:T.Object3D, object:T.Object3D, name:string) {
    object.name=name;
    parent.add(object);
    mounted.add(object);
  }
  return {
    /** Parent pivots on the hinge: slab grows along +X, and fingerprint scanner faces the corridor (-Z). */
    entryDoor(parent:T.Group, width:number, height:number, fallback?:T.Object3D) {
      if(disposed)return;
      void Promise.all([load("oak",()=>parent.visible&&Boolean(parent.parent?.visible)),load("lock",()=>parent.visible&&Boolean(parent.parent?.visible))]).then(([leaf,hardware])=>{
        if(!leaf||!hardware||disposed||!root.parent||!parent.parent) return;
        const {slab,lock}=entryFixtureDimensions(width,height);
        const panel=scaledCopy(leaf,new T.Vector3(slab.width,slab.height,slab.thickness),new T.Vector3(0,.011,0),true);
        const reader=scaledCopy(hardware,new T.Vector3(lock.width,lock.height,lock.thickness),new T.Vector3(lock.x,lock.y,0));
        reader.scale.z*=-1;
        place(parent,panel,"residence-authored-entry-oak-leaf");
        place(parent,reader,"residence-authored-entry-fingerprint-lock");
        if(fallback)fallback.visible=false;
      });
    },
    /** One cached native kit, installed on distinct cabin and level parents. */
    elevator(parent:T.Group, fallback:T.Object3D, landing:boolean, shouldPrioritize:()=>boolean, controls:AddLiftControls):LiftSkin {
      let value=0, drive:((amount:number)=>void)|undefined;
      const choice=createLiftAppearanceChoice();
      const fail=()=>{ choice.useFallback(); fallback.visible=true; };
      if(disposed) fail();
      else void load("lift",shouldPrioritize).then(template=>{
        if(disposed||!root.parent||!parent.parent||choice.state(performance.now())!=="pending")return;
        if(!template){fail();return;}
        const asset=splitResidenceLift(template.scene,landing);
        if(!asset){fail();return;}
        try {
          place(parent,asset.kit,landing?"residence-authored-elevator-landing":"residence-authored-elevator-cabin");
          const release=controls(asset.kit);
          if(release)extras.add(release);
          drive=asset.updateDoor;
          drive(value);
          choice.installNative();
          fallback.visible=false;
        } catch(error) {
          drive=undefined;
          mounted.delete(asset.kit);
          asset.kit.removeFromParent();
          console.warn("[residence] Could not install authored elevator cabin",error);
          fail();
        }
      }).catch(fail);
      return {
        updateDoor(open:number){value=open;drive?.(open);},
        isReady:()=>Boolean(drive),
        isSettled(boarding=false){
          const now=performance.now();
          if(boarding)choice.beginBoarding(now);
          const state=choice.state(now);
          if(state==="fallback")fallback.visible=true;
          return state!=="pending";
        },
      };
    },
    dispose() {
      disposed=true;
      for(const instance of mounted)instance.removeFromParent();
      mounted.clear();
      for(const release of extras)release();
      extras.clear();
      for(const template of owned)disposeScene(template);
      owned.clear();
      cache.clear();
    },
  };
}

export type ResidenceFixtureAssets=ReturnType<typeof createResidenceFixtureAssets>;
