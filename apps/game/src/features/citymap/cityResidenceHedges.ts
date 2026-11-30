import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import type { CityRect } from "./cityGen";
import { GATE } from "./cityResidencePlan";
import { disposeScene } from "../testbus/openworld/simulation/scene-kit";

/** Sized for a 0.76 m-wide stone planter, with the iron security fence showing behind its top. */
export const HEDGE_PLANTER_WIDTH = .78;
export const HEDGE_PLANTER_TOP = .30;
const TILE_LENGTH = 1.94;
const MAX_CHUNK_LENGTH = 19.4;
const HEDGE_DEPTH = .68;
const HEDGE_HEIGHT = 1.06;
const ROAD_FACING_OFFSET = .265;

export interface HedgeSection {
  x0: number; x1: number; z0: number; z1: number;
}
export interface HedgeTile {
  x: number; z: number; width: number; yaw: number; height: number;
}
interface HedgeBatch {
  x: number; z: number; tiles: HedgeTile[];
}
export function planResidenceHedges(parcel: CityRect) {
  const { x,z,halfWidth:w } = GATE;
  const west=parcel.x0+1, east=parcel.x1-1, south=parcel.z1-1;
  const front=z-ROAD_FACING_OFFSET, rear=south+ROAD_FACING_OFFSET;
  // Front right starts past both gate pier and guard booth: a lower rail is still
  // visible here so the security window, guard model and interaction stay readable.
  const runs: HedgeSection[] = [
    {x0:west-.06,x1:x-w-1.20,z0:front,z1:front},
    {x0:x+w+5.66,x1:east+.06,z0:front,z1:front},
    {x0:west-ROAD_FACING_OFFSET,x1:west-ROAD_FACING_OFFSET,z0:front-.33,z1:rear+.35},
    {x0:east+ROAD_FACING_OFFSET,x1:east+ROAD_FACING_OFFSET,z0:front-.33,z1:rear+.35},
    {x0:west-.06,x1:east+.06,z0:rear,z1:rear},
  ];
  const beds: Array<HedgeTile> = [], batches: HedgeBatch[] = [];
  for(const {x0,z0,x1,z1} of runs) {
    const length=Math.hypot(x1-x0,z1-z0);
    if(length<.25) continue;
    const count=Math.max(1,Math.round(length/TILE_LENGTH));
    const chunk=Math.ceil(count/Math.max(1,Math.ceil(length/MAX_CHUNK_LENGTH)));
    const width=length/count;
    const yaw=x0===x1?Math.PI/2:0;
    for(let i=0;i<count;i+=chunk) {
      const tiles: HedgeTile[] = [];
      const end=Math.min(count,i+chunk);
      const x=THREE.MathUtils.lerp(x0,x1,(i+end)*.5/count);
      const z=THREE.MathUtils.lerp(z0,z1,(i+end)*.5/count);
      for(let j=i;j<end;j++) {
        const f=(j+.5)/count;
        const t={x:THREE.MathUtils.lerp(x0,x1,f),z:THREE.MathUtils.lerp(z0,z1,f),width,yaw,
          height:HEDGE_HEIGHT*(1+.015*Math.sin(j*1.637))};
        tiles.push(t);
        beds.push(t);
      }
      batches.push({x,z,tiles});
    }
  }
  return {runs,beds,batches};
}

const HEDGE_ASSETS = `${import.meta.env.BASE_URL}assets/saigon/residences/`;
/** Owns two shared source geometries and creates frustum-culled chunks; LOD never changes collision. */
export async function mountResidenceHedges(parent: THREE.Object3D, batches: readonly HedgeBatch[], software: boolean) {
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const load=async (lod: number): Promise<THREE.Object3D|null> => {
    try {
      return (await loader.loadAsync(HEDGE_ASSETS+`hedge-straight-lod${lod}.glb`)).scene;
    } catch(error) {
      console.warn("[residence] Hedge asset unavailable", lod, error);
      return null;
    }
  };
  const [close,far]=await Promise.all([load(1),load(2)]);
  if(!parent.parent?.parent) {
    for(const model of [close,far]) if(model) disposeScene(model);
    return;
  }
  if(!close && !far) return;
  const geometrySources=new Map<THREE.Object3D,{ size:THREE.Vector3; center:THREE.Vector3; bottom:number }>();
  const target=new THREE.Group();
  target.name="residence-hedge-landscaping";
  target.userData.moduleCount=batches.reduce((sum,batch)=>sum+batch.tiles.length,0);
  const pack=new THREE.Object3D();
  const merged=new THREE.Matrix4(), normalized=new THREE.Matrix4();
  const make=(source: THREE.Object3D, batch: HedgeBatch, id:number)=>{
    let bounds=geometrySources.get(source);
    if(!bounds) {
      source.updateMatrixWorld(true);
      const box=new THREE.Box3().setFromObject(source,true);
      bounds={size:box.getSize(new THREE.Vector3()),center:box.getCenter(new THREE.Vector3()),bottom:box.min.y};
      geometrySources.set(source,bounds);
    }
    const {size,center,bottom}=bounds;
    normalized.makeTranslation(-center.x,-bottom,-center.z);
    const out=new THREE.Group();out.name=`residence-hedge-lod${id}`;
    source.traverse(object=>{
      if(!(object instanceof THREE.Mesh)||object instanceof THREE.SkinnedMesh) return;
      const inst=new THREE.InstancedMesh(object.geometry,object.material,batch.tiles.length);
      inst.name=`residence-hedge-lod${id}-batch`;
      batch.tiles.forEach((tile,i)=>{
        pack.position.set(tile.x-batch.x,HEDGE_PLANTER_TOP-.025,tile.z-batch.z);
        pack.rotation.set(0,tile.yaw+(i%7===4?Math.PI:0),0);
        pack.scale.set(tile.width*1.105/size.x,tile.height/size.y,HEDGE_DEPTH/size.z);
        pack.updateMatrix();
        merged.copy(pack.matrix).multiply(normalized).multiply(object.matrixWorld);
        inst.setMatrixAt(i,merged);
      });
      inst.receiveShadow=!software;
      inst.computeBoundingSphere();
      out.add(inst);
    });
    return out;
  };
  for(const batch of batches) {
    const lod=new THREE.LOD();
    lod.position.set(batch.x,HEDGE_PLANTER_TOP,batch.z);
    const makeLocal=(model:THREE.Object3D,i:number)=>{
      const group=make(model,batch,i);
      group.position.y=-HEDGE_PLANTER_TOP;
      return group;
    };
    const selected=close??far!;
    lod.addLevel(makeLocal(selected,close?1:2),0);
    if(close&&far) lod.addLevel(makeLocal(far,2),software?33:58,.12);
    target.add(lod);
  }
  parent.add(target);
}
