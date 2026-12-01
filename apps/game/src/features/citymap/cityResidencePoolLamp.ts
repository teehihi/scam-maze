import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { disposeScene } from "../testbus/openworld/simulation/scene-kit";
import type { StageCityAsset } from "./cityAssetReveal";

const lampURL=new URL("./assets/pool-path-lamp.glb",import.meta.url).href;
const glassOff=new T.Color("#9babb7"), glassOn=new T.Color("#f3c783");
const MODEL_LENS_CENTER=2.95; // Metres above the mounting base in the normalized vintage GLB.
type Post=readonly [x:number,z:number];
interface LampPlacement {
  name: string;
  baseY(x:number,z:number):number;
}
const poolPlacement:LampPlacement={name:"residence-pool-model-lamp",baseY:x=>x<224?.083:.18};

/** The decorative optic still shares the position of the deck irradiance and water reflection. */
export function instancePoolPathLamp(scene:T.Group,posts:readonly Post[],lensHeight:number,placement: LampPlacement = poolPlacement){
  const batch=new T.Group();
  batch.name=placement.name+"s";
  const optics:T.MeshStandardMaterial[]=[];
  const pose=new T.Matrix4(), aggregate=new T.Matrix4();
  scene.updateMatrixWorld(true);
  scene.traverse(node=>{
    if(!(node instanceof T.Mesh))return;
    const mesh=new T.InstancedMesh(node.geometry,node.material,posts.length);
    mesh.name=`${placement.name}-${node.name}`;
    for(const [i,[x,z]] of posts.entries()){
      const pad=placement.baseY(x,z);
      pose.makeScale(1,(lensHeight-pad)/MODEL_LENS_CENTER,1);
      pose.setPosition(x,pad,z);
      mesh.setMatrixAt(i,aggregate.multiplyMatrices(pose,node.matrixWorld));
    }
    mesh.computeBoundingSphere();
    if(node.name==="Lantern_Glass" && node.material instanceof T.MeshStandardMaterial) {
      optics.push(node.material);
    }
    batch.add(mesh);
  });
  return {batch,optics};
}

/** Fetch once in the approach band, not during startup; stages are shared with the other pool models. */
export function mountPoolPathLampModel(root:T.Group,posts:readonly Post[],lensHeight:number,stage?:StageCityAsset,placement: LampPlacement = poolPlacement){
  let requested=false,disposed=false,distance=Infinity,lampAmount=0;
  let optics:T.MeshStandardMaterial[]=[];
  const applyOptics=()=>{
    for(const optic of optics){
      optic.color.copy(glassOff).lerp(glassOn,lampAmount);
      optic.emissiveIntensity=lampAmount*1.4;
    }
  };
  const alive=()=>!disposed && !!root.parent;
  return {
    dispose(){disposed=true;optics=[];},
    update(amount:number) {
      lampAmount=T.MathUtils.clamp(amount,0,1);
      applyOptics();
    },
    prefetch(currentDistance:number,height:number) {
      distance=height<16?currentDistance:Infinity;
      if(requested||disposed||distance>=140)return;
      requested=true;
      void new GLTFLoader().loadAsync(lampURL).then(({scene})=>{
        if(!alive()){disposeScene(scene);return;}
        const model=instancePoolPathLamp(scene,posts,lensHeight,placement);
        if(!model.optics.length){disposeScene(scene);return;}
        const discard=()=>disposeScene(model.batch);
        const publish=()=>{
          if(!alive()){discard();return;}
          optics=model.optics;
          applyOptics();
          root.add(model.batch);
        };
        if(stage)stage(model.batch,publish,discard,()=>distance<128);
        else publish();
      }).catch(error=>console.warn("[residence] Path lamp model unavailable",error));
    },
  };
}
