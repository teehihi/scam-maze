import type { StageCityAsset } from "./cityAssetReveal";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { disposeScene } from "../testbus/openworld/simulation/scene-kit";
import { RESIDENCE_POOL_ISLANDS } from "./cityResidenceAmenitiesPlan";
import type { CityRect } from "./cityGen";

const ASSET = `${import.meta.env.BASE_URL}assets/saigon/residences/pool/`;
const pieces = {
  lounger: { asset:"sun-lounger", model:[.72,.84,1.90], footprint:[.72,1.9] },
  planter: { asset:"concrete-planter", model:[1.9,1.01,1.05], footprint:[1.9,1.0] },
  monstera: { asset:"potted-houseplant", model:[1.31,1.35,1.18], footprint:[.65,.63] },
  snake: { asset:"snake-plant-in-concrete-pot", model:[.55,.84,.54], footprint:[.46,.44] },
  palm: { asset:"short-date-palms", model:[4.95,4.08,4.90], footprint:[.70,.70] },
  umbrella: { asset:"white-pool-parasol", model:[2.67,2.52,2.67], footprint:[.61,.61] },
  aspidistra: { asset:"potted-aspidistra", model:[.63,1.08,.60], footprint:[.47,.46] },
} as const;

type PieceKind = keyof typeof pieces;
type Furniture = { kind:PieceKind; x:number; z:number; yaw:number; scale?:number };
export const RESIDENCE_POOL_FURNITURE: readonly Furniture[] = [
  ...RESIDENCE_POOL_ISLANDS.map(({x,z,yaw,scale}):Furniture=>({kind:"palm",x,z,yaw,scale})),
  ...[45.2,54.35,62.45].map((z):Furniture=>({kind:"umbrella",x:246.6,z,yaw:Math.PI/8})),
  ...[43.1,47.4,51.7,56.0,60.3,64.6,71.4,74.0].map((z):Furniture => ({kind:"lounger",x:244.72,z,yaw:-Math.PI/2})),
  {kind:"planter",x:227.3,z:40.85,yaw:Math.PI/2,scale:0.8},
  {kind:"aspidistra",x:227.3,z:43.25,yaw:0.82},
  {kind:"monstera",x:227.2,z:48.11,yaw:0.95},
  {kind:"planter",x:227.35,z:51.45,yaw:Math.PI/2,scale:0.80},
  {kind:"snake",x:227.16,z:53.01,yaw:1.81},
  {kind:"monstera",x:227.25,z:60.2,yaw:2.23},
  {kind:"snake",x:227.65,z:61.22,yaw:0.69,scale:0.81},
  {kind:"planter",x:227.40,z:64.15,yaw:Math.PI/2,scale:0.88},
  {kind:"aspidistra",x:227.15,z:70.75,yaw:-0.9},
  {kind:"monstera",x:227.25,z:73.4,yaw:2.63,scale:0.86},
  {kind:"planter",x:231.5,z:79.7,yaw:0.0,scale:0.82},
  {kind:"monstera",x:239.6,z:79.25,yaw:0.2,scale:0.94},
  {kind:"snake",x:240.62,z:79.35,yaw:-0.6},
  {kind:"aspidistra",x:246.98,z:43.08,yaw:1.2,scale:0.82},
  {kind:"snake",x:247.05,z:53.48,yaw:0.1,scale:0.86},
  {kind:"planter",x:247.05,z:73.05,yaw:Math.PI/2,scale:0.77},
];

const PRIORITY_POOL_ASSETS = new Set<PieceKind>(["palm", "lounger", "umbrella"]);
export function poolPrefetchBand(distance: number, height: number) {
  return height < 16 && distance < 140;
}
export function poolFurnitureBounds({kind,x,z,yaw,scale=1}:Furniture):CityRect {
  const [w,d] = pieces[kind].footprint;
  const co = Math.abs(Math.cos(yaw)), si = Math.abs(Math.sin(yaw));
  const dx = (w*co+d*si)*scale*.5, dz=(w*si+d*co)*scale*.5;
  return {x0:x-dx,x1:x+dx,z0:z-dz,z1:z+dz};
}

function addContactShadows(root:T.Group, layout:readonly Furniture[]) {
  const side = 32, pixels = new Uint8Array(side*side*4);
  for(let j=0;j<side;j++)for(let i=0;i<side;i++){
    const r = Math.hypot((i+.5)/side*2-1,(j+.5)/side*2-1);
    const alpha = 1-T.MathUtils.smoothstep(r,.34,1);
    pixels[(j*side+i)*4+1] = Math.round(255*alpha);
  }
  const alphaMap=new T.DataTexture(pixels,side,side);
  alphaMap.minFilter=alphaMap.magFilter=T.LinearFilter;
  alphaMap.needsUpdate=true;
  const material=new T.MeshBasicMaterial({color:0x211e19,alphaMap,transparent:true,opacity:.51,depthWrite:false});
  const mesh=new T.InstancedMesh(new T.PlaneGeometry().rotateX(-Math.PI/2),material,layout.length);
  const pose=new T.Object3D();
  for(const [i,{kind,x,z,yaw,scale=1}] of layout.entries()){
    const [w,d]=pieces[kind].footprint;
    pose.position.set(x,kind==="palm"?RESIDENCE_POOL_ISLANDS[0].soilY+.001:.191,z);pose.rotation.y=yaw;
    // Keep lounge chair feet inside the denser part of the same instanced soft shadow.
    const spread = kind === "lounger" ? .65 : .45;
    pose.scale.set((w+spread)*scale,1,(d+spread)*scale);
    pose.updateMatrix();mesh.setMatrixAt(i,pose.matrix);
  }
  mesh.name="residence-pool-furniture-contact-shadows";
  mesh.computeBoundingSphere();
  root.add(mesh);
}

/**
 * Real solar shadows from small silhouette meshes, not a second light/atlas and not
 * the high-poly visible models. The yard uses the same sun as the rest of Saigon.
 */
export function createPoolSunCasters(layout: readonly Furniture[]) {
  const shapes: T.BufferGeometry[] = [];
  const append = (g:T.BufferGeometry, x:number,y:number,z:number, tilt:number, piece:Furniture) => {
    const { scale=1, yaw } = piece;
    g.rotateX(tilt).translate(x,y,z).scale(scale,scale,scale).rotateY(yaw).translate(piece.x,.19,piece.z);
    shapes.push(g);
  };
  for (const piece of layout) {
    if (piece.kind === "lounger") {
      append(new T.BoxGeometry(.61,.071,1.17),0,.30,.27,0,piece);
      append(new T.BoxGeometry(.61,.065,.77),0,.56,-.58,.61,piece);
      for (const x of [-.248,.248]) for (const z of [-.57,.66])
        append(new T.BoxGeometry(.06,.28,.064),x,.15,z,0,piece);
    } else if (piece.kind === "umbrella") {
      append(new T.CylinderGeometry(.035,.046,2.24,8),0,1.12,0,0,piece);
      append(new T.CylinderGeometry(.115,1.31,.37,12),0,2.31,0,0,piece);
    }
  }
  const merged=shapes.length ? mergeGeometries(shapes) : null;
  shapes.forEach(g=>g.dispose());
  return merged;
}

/** Bake each GLB's part matrices into instanced placements; one file fetch per model type. */
export function mountResidencePoolFurnishing(parent:T.Group, register:(r:CityRect)=>void, software=false, stage?:StageCityAsset,cheaperPool=software) {
  const root = new T.Group();
  root.name = "residence-pool-reusable-models";
  parent.add(root);
  const positions = new Map<PieceKind,Furniture[]>();
  for (const piece of RESIDENCE_POOL_FURNITURE) {
    const list = positions.get(piece.kind) ?? [];
    list.push(piece);
    positions.set(piece.kind,list);
    // The whole pool is already a solid; leave deck collision unchanged.
    if(piece.kind!=="palm")register(poolFurnitureBounds(piece));
  }
  let currentDistance = Infinity;
  function bringProps() {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const loaded: Furniture[] = [];
    const requests: Promise<void>[] = [];
    for (const [kind,layout] of [...positions].sort(([a],[b]) =>
      Number(PRIORITY_POOL_ASSETS.has(b)) - Number(PRIORITY_POOL_ASSETS.has(a)))) requests.push(loader.loadAsync(ASSET + pieces[kind].asset + ".glb").then(({scene}) => {
      if (!parent.parent) { disposeScene(scene); return; }
      scene.updateMatrixWorld(true);
      const bbox = new T.Box3().setFromObject(scene,true);
      const size = bbox.getSize(new T.Vector3()), center = bbox.getCenter(new T.Vector3());
      if (Math.min(size.x,size.y,size.z) < .001) { disposeScene(scene); return; }
      // Align on the trunk foot, not the center of the asymmetric frond AABB.
      if(kind==="palm"){center.x=0;center.z=0;}
      // Powder-coated seats and woven parasols don't read as pure white plastic in shade.
      if (kind === "lounger" || kind === "umbrella") {
        const tuned = new Set<T.Material>();
        scene.traverse(obj => {
          if (!(obj instanceof T.Mesh)) return;
          for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material]) {
            if (!(mat instanceof T.MeshStandardMaterial) || tuned.has(mat)) continue;
            tuned.add(mat);
            mat.color.multiply(new T.Color(kind === "lounger" ? "#d7d4cc" : "#ebe6da"));
            mat.roughness = Math.max(mat.roughness, kind === "lounger" ? .64 : .83);
          }
        });
      }
      const dims = pieces[kind].model;
      const fit = new T.Vector3(dims[0]/size.x,dims[1]/size.y,dims[2]/size.z);
      const fitMat = new T.Matrix4().makeScale(fit.x,fit.y,fit.z).multiply(new T.Matrix4().makeTranslation(-center.x,-bbox.min.y,-center.z));
      const pose = new T.Object3D(), combined = new T.Matrix4();
      const batch = new T.Group();
      scene.traverse(obj => {
        if (!(obj instanceof T.Mesh)) return;
        const instances = new T.InstancedMesh(obj.geometry,obj.material,layout.length);
        instances.name = "residence-pool-" + kind;
        instances.receiveShadow = !software;
        instances.castShadow = !cheaperPool && kind==="palm";
        for (const [i,{x,z,yaw,scale=1}] of layout.entries()) {
          pose.position.set(x,kind==="palm"?RESIDENCE_POOL_ISLANDS[0].soilY:.19,z);pose.rotation.y=yaw;pose.scale.setScalar(scale);pose.updateMatrix();
          instances.setMatrixAt(i,combined.copy(pose.matrix).multiply(fitMat).multiply(obj.matrixWorld));
        }
        instances.computeBoundingSphere();
        batch.add(instances);
      });
      if (!batch.children.length) { disposeScene(scene); return; }
      return new Promise<void>(resolve => {
        const discard = () => { disposeScene(batch); resolve(); };
        const publish = () => {
          if (!parent.parent) { discard(); return; }
          root.add(batch);
          loaded.push(...layout);
          resolve();
        };
        if (stage) stage(batch, publish, discard, PRIORITY_POOL_ASSETS.has(kind) ? () => currentDistance < 128 : undefined);
        else publish();
      });
    }).catch(error=>console.warn("[residence] Pool furniture unavailable",kind,error)));
    void Promise.all(requests).then(()=>{
      if (!parent.parent || !loaded.length) return;
      addContactShadows(root,loaded);
      if (!cheaperPool) {
        const geometry = createPoolSunCasters(loaded);
        if (geometry) {
          const mat = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
          const caster = new T.Mesh(geometry,mat);
          caster.name="residence-pool-sun-caster-batch";
          caster.castShadow = true;
          root.add(caster);
        }
      }
    });
  }
  let requested=false;
  return (distance:number, height:number) => {
    currentDistance = height < 16 ? distance : Infinity;
    if(!requested && poolPrefetchBand(distance,height)){requested=true;bringProps();}
  };
}
