import { hasThiNgheGrade } from "./cityThiNgheGrade";
import { applyThiNgheRailGrade } from "./cityThiNgheGradeMesh";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { disposeScene } from "../testbus/openworld/simulation/scene-kit";
import type { StageCityAsset } from "./cityAssetReveal";
import { THI_NGHE_BRIDGE_ID, THI_NGHE_DECK } from "./cityThiNgheBridge";
import type { City } from "./cityGen";

export const THI_NGHE_BRIDGE_MODEL = "saigon/bridges/thi-nghe-rail-kit.glb";
export const THI_NGHE_CONCRETE_MAP = "saigon/bridges/thi-nghe-precast.webp";
export const THI_NGHE_BRIDGE_VISUAL = "saigon-thi-nghe-bridge-visual";
export const THI_NGHE_VISUAL_DECK = THI_NGHE_DECK;
const MODEL_CENTER = { x:560, z:-300 } as const;
const REQUEST_RADIUS = 132;
const PRIORITY_RADIUS = 74;
const VISIBLE_RADIUS = 175;
const almost = (a:number,b:number) => Math.abs(a-b)<.005;
const asset = (path:string) => `${import.meta.env.BASE_URL}assets/${path}`;

export function hasThiNgheVisualDeck(city:Pick<City,"streets"|"decks">) {
  const bridge=city.streets.find(s=>s.id===THI_NGHE_BRIDGE_ID);
  return bridge?.klass==="bridge" && bridge.points.length===2 &&
    bridge.points.every(([x])=>almost(x,MODEL_CENTER.x)) &&
    convexSpanCoversDeck(bridge.points[0][1],bridge.points[1][1]) &&
    city.decks.some(r=>almost(r.x0,THI_NGHE_VISUAL_DECK.x0) && almost(r.x1,THI_NGHE_VISUAL_DECK.x1) &&
      almost(r.z0,THI_NGHE_VISUAL_DECK.z0) && almost(r.z1,THI_NGHE_VISUAL_DECK.z1));
}

function convexSpanCoversDeck(a:number,b:number) {
  return Math.min(a,b)<=THI_NGHE_VISUAL_DECK.z0 && Math.max(a,b)>=THI_NGHE_VISUAL_DECK.z1;
}

interface BridgeLoader {
  model():Promise<THREE.Object3D>;
  concrete():Promise<THREE.Texture>;
}

function createLoader():BridgeLoader {
  return {
    model: async ()=>(await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(asset(THI_NGHE_BRIDGE_MODEL))).scene,
    concrete: ()=>new THREE.TextureLoader().loadAsync(asset(THI_NGHE_CONCRETE_MAP)),
  };
}

/** The underlying city deck and both sidewalks remain the sole world surfaces.
 * This independently staged, visual-only rail/fascia never owns a collider. */
export function mountThiNgheBridgeAsset(
  parent:THREE.Object3D,city:Pick<City,"streets"|"decks">,stage:StageCityAsset,software:boolean,
  load:BridgeLoader=createLoader(),
) {
  if(!hasThiNgheVisualDeck(city))return;
  let object:THREE.Object3D | undefined;
  let started=false, disposed=false;
  let distance=Infinity;

  function release() {
    if(!object)return;
    object.removeFromParent();
    disposeScene(object);
    object=undefined;
  }

  async function request() {
    const [modelResult,mapResult]=await Promise.allSettled([load.model(),load.concrete()]);
    const texture=mapResult.status==="fulfilled"?mapResult.value:undefined;
    if(modelResult.status==="rejected"){
      texture?.dispose();
      return; // Retain the existing playable deck if the optional asset is unavailable.
    }
    object=modelResult.value;
    if(disposed){
      texture?.dispose();
      release();
      return;
    }
    object.position.set(MODEL_CENTER.x,0,MODEL_CENTER.z);
    object.name=THI_NGHE_BRIDGE_VISUAL;
    if(hasThiNgheGrade(city))applyThiNgheRailGrade(object);
    let usedTexture=false;
    if(texture){
      texture.colorSpace=THREE.SRGBColorSpace;
      texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
      texture.flipY=false; // glTF coordinates from Blender
      texture.anisotropy=software?2:4;
      texture.needsUpdate=true;
    }
    object.traverse(node=>{
      if(!(node instanceof THREE.Mesh))return;
      node.castShadow=false; // No extra caster per view for a narrow visual rim.
      node.receiveShadow=!software;
      for(const mat of Array.isArray(node.material)?node.material:[node.material]){
        if(texture && mat instanceof THREE.MeshStandardMaterial && mat.name==="Canal concrete fascia"){
          mat.map=texture;
          mat.needsUpdate=true;
          usedTexture=true;
        }
      }
    });
    if(texture && !usedTexture)texture.dispose();
    const staged=object;
    const publish=()=>{
      if(disposed)return;
      staged.visible=distance<=VISIBLE_RADIUS;
      parent.add(staged);
    };
    stage(staged,publish,release,()=>!disposed && distance<=PRIORITY_RADIUS);
  }

  return {
    update(x:number,z:number) {
      if(disposed)return;
      const box=THI_NGHE_VISUAL_DECK;
      const dx=Math.max(box.x0-x,0,x-box.x1), dz=Math.max(box.z0-z,0,z-box.z1);
      distance=Math.hypot(dx,dz);
      if(!started && distance<=REQUEST_RADIUS){
        started=true;
        // Fail closed on malformed asset or loading failure, with the native deck intact.
        void request().catch(release);
      }
      if(object?.parent===parent)object.visible=distance<=VISIBLE_RADIUS;
    },
    dispose() {
      if(disposed)return;
      disposed=true;
      release();
    },
  };
}
