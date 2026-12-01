import type { StageCityAsset } from "./cityAssetReveal";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RGBELoader } from "three/addons/loaders/RGBELoader.js";
import { disposeScene } from "../testbus/openworld/simulation/scene-kit";

const ASSETS = `${import.meta.env.BASE_URL}assets/saigon/residences/lobby/`;
const FIXTURES = [
  [-.92, 4.94, 10.9, .98, .15],
  [.82, 4.61, 9.59, .64, -.19],
  [-.08, 5.09, 8.41, .84, .105],
] as const;
export const LOBBY_PENDANTS = FIXTURES;
export function pendantRotation(tilt:number) {
  return new T.Euler(Math.PI / 2 + tilt, tilt, -tilt);
}

// Real fixture positions drive view-dependent specular highlights on the stone.
// It is local to the floor and costs no extra scene render or reflection camera.
export function polishLobbyFloor(base:T.MeshPhysicalMaterial,x:number,y:number,z:number) {
  const material=base.clone();
  const centers=FIXTURES.map(([x0,y0,z0,r,t])=>{
    const offset=new T.Vector3(0,0,.024).applyEuler(pendantRotation(t));
    return new T.Vector4(x0+offset.x,y0+offset.y,z0+offset.z,r-.011);
  });
  const axes=FIXTURES.map(([, , , , t])=>new T.Vector3(0,0,1).applyEuler(pendantRotation(t)));
  material.customProgramCacheKey=()=>"song-xanh-local-fixture-reflections-v1";
  material.onBeforeCompile=shader=>{
    shader.uniforms.sxOrigin={value:new T.Vector3(x,y,z)};
    shader.uniforms.sxRing={value:centers};
    shader.uniforms.sxAxis={value:axes};
    shader.vertexShader=shader.vertexShader.replace("#include <common>","#include <common>\nvarying vec3 sxPosition;")
      .replace("#include <project_vertex>",`#include <project_vertex>
        vec4 sxPoint=vec4(transformed,1.0);
        #ifdef USE_INSTANCING
          sxPoint=instanceMatrix*sxPoint;
        #endif
        sxPosition=(modelMatrix*sxPoint).xyz;`);
    shader.fragmentShader=shader.fragmentShader.replace("#include <common>",`#include <common>
      varying vec3 sxPosition;
      uniform vec3 sxOrigin;
      uniform vec4 sxRing[3];
      uniform vec3 sxAxis[3];`).replace("#include <opaque_fragment>",`
      vec3 sxP=sxPosition-sxOrigin;
      vec3 sxView=normalize(cameraPosition-sxPosition);
      vec3 sxRay=vec3(-sxView.x,sxView.y,-sxView.z);
      // Keep the stone grain visible under the reflected light.
      if (sxRay.y > .04 && sxView.y > 0.0) {
        float sxSum=0.0;
        for (int i=0;i<3;i++){
          float sxDen=dot(sxRay,sxAxis[i]);
          if(abs(sxDen)>.04){
            float sxDist=dot(sxRing[i].xyz-sxP,sxAxis[i])/sxDen;
            if(sxDist>0.0 && sxDist<24.0){
              float d=abs(length(sxP+sxRay*sxDist-sxRing[i].xyz)-sxRing[i].w);
              float blur=.089 + sxDist*.008;
              sxSum+= .60*(1.0-smoothstep(.018,blur,d))+.40*(1.0-smoothstep(.03,blur*2.6,d));
            }
          }
        }
        float sxHeight=(6.35-sxP.y)/sxRay.y;
        vec3 sxCeiling=sxP+sxRay*sxHeight;
        float sxCove=(1.0-smoothstep(.06,.36,abs(abs(sxCeiling.x)-8.37)))*
          smoothstep(1.2,2.0,sxCeiling.z)*(1.0-smoothstep(15.4,16.0,sxCeiling.z));
        float grazing=pow(1.0-sxView.y,2.0);
        outgoingLight+=vec3(1.0,.76,.46)*(sxSum*.63+sxCove*.24)*(.35+.65*grazing);
      }
      #include <opaque_fragment>`);
  };
  return material;
}

type Slot={parent:T.Group;warmMaterials:T.MeshStandardMaterial[]};
const ASSEMBLY=[
  {asset:"sofa",x:-8.06,z:8.62,yaw:Math.PI/2,size:[2.42,1.02,.92]},
  {asset:"chair",x:-5.20,z:10.27,yaw:Math.PI+.18,size:[.84,.97,.92]},
  {asset:"chair",x:-5.20,z:7.04,yaw:-.18,size:[.84,.97,.92]},
  {asset:"table",x:-6.44,z:8.63,yaw:0,size:[.86,.54,1.33]},
] as const;

/** One local reflection HDR and three shared mesh templates, fetched only near the lobby. */
export function createResidenceLobby(root:T.Group, stage?:StageCityAsset) {
  const slots:Slot[]=[];
  const loader=new GLTFLoader();
  type Model=typeof ASSEMBLY[number]["asset"];
  type Template = {source:T.Group;size:T.Vector3;center:T.Vector3;minY:number};
  const models=new Map<Model,Promise<Template|null>>();
  const templates = new Set<T.Group>(), placed = new Set<T.Group>();
  let prefetched = false, disposed = false;
  let reflection: T.DataTexture | undefined;
  function load(asset:Model) {
    const cached=models.get(asset);if(cached)return cached;
    const pending=loader.loadAsync(`${ASSETS}${asset}.glb`).then(({scene})=>{
      if (disposed) { disposeScene(scene); return null; }
      const bounds=new T.Box3().setFromObject(scene),size=bounds.getSize(new T.Vector3());
      if(Math.min(size.x,size.y,size.z)<=0){disposeScene(scene);throw new Error(`Invalid lobby asset ${asset}`);}
      const template = {source:scene,size,center:bounds.getCenter(new T.Vector3()),minY:bounds.min.y};
      if (!stage) { templates.add(scene); return template; }
      return new Promise<Template|null>(resolve => stage(scene, () => {
        if (disposed) { disposeScene(scene); resolve(null); return; }
        templates.add(scene);
        resolve(template);
      }, () => {
        disposeScene(scene);
        resolve(null);
      }));
    });
    models.set(asset,pending);return pending;
  }
  const started=new Set<T.Group>();
  const light=new T.Vector3();
  let hdr:Promise<T.DataTexture>|undefined;
  return {
    register(parent:T.Group,warmMaterials:T.MeshStandardMaterial[]) {
      slots.push({ parent,warmMaterials });
    },
    prefetch() {
      if (prefetched || disposed) return;
      prefetched = true;
      for (const asset of new Set(ASSEMBLY.map(slot => slot.asset))) void load(asset).catch(() => {});
    },
    dispose() {
      disposed = true;
      for (const object of placed) object.removeFromParent();
      for (const source of templates) disposeScene(source);
      if (reflection) {
        for (const {warmMaterials} of slots) for (const material of warmMaterials) {
          if (material.envMap === reflection) material.envMap = null;
        }
        reflection.dispose();
      }
      placed.clear(); templates.clear(); models.clear(); started.clear(); slots.length = 0;
    },
    update(camera:T.Vector3) {
      for(const {parent,warmMaterials} of slots){
        if(started.has(parent))continue;
        parent.getWorldPosition(light);
        if(Math.abs(camera.y-light.y)>10 || Math.hypot(camera.x-light.x,camera.z-light.z-8)>40)continue;
        started.add(parent);
        for(const {asset,x,z,yaw,size} of ASSEMBLY){
          void load(asset).then(model=>{
            if (!model || disposed || !root.parent) return;
            const g=new T.Group();g.name=`residence-lobby-${asset}`;
            g.position.set(x,.172,z);g.rotation.y=yaw;
            const copy=model.source.clone(true);
            copy.position.set(-model.center.x,-model.minY,-model.center.z);
            const fitted=new T.Group();fitted.scale.set(size[0]/model.size.x,size[1]/model.size.y,size[2]/model.size.z);
            fitted.add(copy);g.add(fitted);parent.add(g);placed.add(g);
          }).catch(error=>console.warn(`[residence] Lobby furniture unavailable: ${asset}`,error));
        }
        hdr??=new RGBELoader().loadAsync(`${ASSETS}cinema-reflections.hdr`).then(texture=>{
          if (disposed) { texture.dispose(); return texture; }
          reflection=texture;
          texture.mapping=T.EquirectangularReflectionMapping;
          return texture;
        });
        void hdr.then(texture=>{
          if(disposed || !root.parent)return;
          for(const material of warmMaterials){material.envMap=texture;material.needsUpdate=true;}
        }).catch(error=>console.warn("[residence] Lobby reflection map unavailable",error));
      }
    },
  };
}
export type RegisterResidenceLobby=ReturnType<typeof createResidenceLobby>["register"];
