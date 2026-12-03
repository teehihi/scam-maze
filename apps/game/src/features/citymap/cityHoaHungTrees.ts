import * as T from "three";
import {GLTFLoader, type GLTF} from "three/addons/loaders/GLTFLoader.js";
import type {StageCityAsset} from "./cityAssetReveal";

const MODEL = new URL("./assets/trees/hoa-hung-broadleaf.glb", import.meta.url).href;
const LOAD = 69;
const SHOW = 54;
const HIDE = SHOW + 10;
const LOD = ["near","mid","far"] as const;
export const HOA_HUNG_TREE_LIMIT = 4;
export type HoaHungTree = {x:number;y:number;z:number;scale:number;heightM?:number;yaw?:number;leanX?:number;halfX:number;halfZ:number};
type Tier = typeof LOD[number];

export function cityBroadleafSection(x:number,z:number): "hoa-hung" | "song-xanh" | undefined {
  if (x >= -113 && x <= -39 && z >= 17 && z <= 37) return "hoa-hung";
  if ((x >= 147 && x <= 190 || x >= 198 && x <= 208) && z >= 4 && z <= 14) return "song-xanh";
}
export const isMarketBroadleaf = (x:number,z:number) =>
  ((x >= -.1 && x <= 5.5) || (x >= -15 && x < -12.5)) && z >= -151 && z <= -116;
export function enableCityBroadleafPilot(compatibility:boolean, search:string):boolean {
  const q=new URLSearchParams(search);
  return q.get("trees")!=="classic" && (!compatibility || (q.get("debug")==="1" && q.get("trees")==="pilot"));
}
export type BroadleafSection = {
  id:string;
  trees:readonly HoaHungTree[];
  fallbacks:readonly T.Object3D[];
};

export function selectHoaHungTreeLods(trees: readonly HoaHungTree[], x:number,z:number, lightweight:boolean,
  previous: readonly Tier[] = []): Tier[] {
  const ranked = trees.map((tree,i) => ({i,d2:(tree.x-x)**2+(tree.z-z)**2})).sort((a,b) => {
    const keep=(e:typeof a) => e.d2 - (previous[e.i] === "near" ? 110 : 0);
    return keep(a)-keep(b)||a.i-b.i;
  });
  const result = trees.map(():Tier => "far");
  if (lightweight) return result;
  let near = 0, mid = 0;
  for (const {i,d2} of ranked) {
    if (near < 1 && d2 <= (previous[i] === "near" ? 26 : 22)**2) {result[i]="near";near++;}
    else if (mid < 2 && d2 <= (previous[i] === "mid" ? 55 : 49)**2) {result[i]="mid";mid++;}
  }
  return result;
}

type Variant = {meshes: {batch:T.InstancedMesh;local:T.Matrix4}[]; triangles:number};
export function buildHoaHungTreeBatches(asset: Pick<GLTF,"scenes">, trees: readonly HoaHungTree[], lightweight:boolean) {
  if (!trees.length || trees.length > HOA_HUNG_TREE_LIMIT) throw new Error("Invalid Hòa Hưng tree batch size");
  const group = new T.Group();
  group.name = "hoa-hung-broadleaf-pilot";
  const byLevel = {} as Record<Tier,Variant>;
  const tallBox = new T.Box3(), all = new T.Box3();
  for (const level of LOD) {
    const scene = asset.scenes.find(s => s.name === level);
    if (!scene) throw new Error("Incomplete broadleaf tree LODs");
    scene.updateMatrixWorld(true);
    all.union(tallBox.setFromObject(scene));
  }
  const size = all.getSize(new T.Vector3());
  const maxX=Math.max(Math.abs(all.min.x),Math.abs(all.max.x));
  const maxZ=Math.max(Math.abs(all.min.z),Math.abs(all.max.z));
  if (!(size.y > 1 && maxX > .25 && maxZ > .25)) throw new Error("Invalid broadleaf tree bounds");
  const transform = trees.map(({x,y,z,scale,heightM,halfX,halfZ,yaw,leanX=0}) => {
    const angle = yaw ?? (((Math.round(x*100) ^ Math.round(z*100)) >>> 0)%628)/100;
    const c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle));
    const sy=(heightM??5.2*scale)/size.y;
    const sx=Math.min(sy,(halfX-Math.abs(leanX))/(c*maxX+s*maxZ));
    const sz=Math.min(sy,halfZ/(s*maxX+c*maxZ));
    const transform=new T.Matrix4().makeScale(sx,sy,sz).multiply(new T.Matrix4().makeRotationY(angle));
    // The native curb canopy grows away from the facade, but the trunk origin stays at the existing root.
    const slope=leanX/size.y;
    transform.elements[4]+=slope;
    return transform.setPosition(x-all.min.y*slope,y-all.min.y*sy,z);
  });
  for (const level of LOD) {
    if (lightweight && level !== "far") {byLevel[level]={meshes:[],triangles:0};continue;}
    const source = asset.scenes.find(s => s.name === level)!;
    const meshes: Variant["meshes"] = [];
    let triangles=0;
    source.traverse(node => {
      if (!(node instanceof T.Mesh)) return;
      const batch = new T.InstancedMesh(node.geometry,node.material,trees.length);
      batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
      batch.name = "hoa-hung-broadleaf-"+level;
      batch.castShadow = !lightweight && level === "near" &&
        (Array.isArray(node.material) ? node.material : [node.material]).every(m => m instanceof T.MeshStandardMaterial && m.alphaTest===0);
      batch.receiveShadow = !lightweight;
      triangles += (node.geometry.index?.count ?? node.geometry.getAttribute("position").count)/3;
      group.add(batch);
      meshes.push({batch,local:node.matrixWorld.clone()});
    });
    if (!meshes.length) throw new Error("Empty Hòa Hưng tree variant");
    byLevel[level]={meshes,triangles};
  }
  let last: readonly Tier[] = [];
  const scratch = new T.Matrix4();
  const apply = (levels: readonly Tier[]) => {
    if (last.length===levels.length && last.every((l,i)=>l===levels[i])) return;
    last = levels;
    let triangles=0, drawCalls=0;
    for (const level of LOD) {
      const variant=byLevel[level];
      for (const {batch,local} of variant.meshes) {
        let count=0;
        for (let i=0;i<levels.length;i++) if (levels[i]===level)
          batch.setMatrixAt(count++,scratch.multiplyMatrices(transform[i],local));
        batch.count=count;
        batch.visible=count>0;
        batch.instanceMatrix.needsUpdate=true;
        if (count) {batch.computeBoundingSphere();drawCalls+=Array.isArray(batch.material)?batch.geometry.groups.length:1;}
      }
      triangles+=(variant.meshes[0]?.batch.count??0)*variant.triangles;
    }
    group.userData.stats={trees:levels.length,triangles,drawCalls};
  };
  apply(trees.map(()=>"far"));
  return {group, apply, dispose() {group.removeFromParent();for (const v of Object.values(byLevel)) for (const {batch} of v.meshes) batch.dispose();}};
}

function disposeAsset(asset: Pick<GLTF,"scenes">) {
  const geos=new Set<T.BufferGeometry>(), mats=new Set<T.Material>(), maps=new Set<T.Texture>(), images=new Set<ImageBitmap>();
  for (const scene of asset.scenes) scene.traverse(node=>{
    if (!(node instanceof T.Mesh)) return;
    geos.add(node.geometry);
    for (const m of Array.isArray(node.material) ? node.material : [node.material]) mats.add(m);
  });
  for (const mat of mats) for (const map of Object.values(mat)) if (map instanceof T.Texture) maps.add(map);
  for (const map of maps) {
    if (typeof ImageBitmap!=="undefined" && map.image instanceof ImageBitmap) images.add(map.image);
    map.dispose();
  }
  for (const i of images) i.close();
  for (const mat of mats) mat.dispose();
  for (const geo of geos) geo.dispose();
}

/** One verified, shared GLB. Only the current corridor submits replacement vegetation. */
export function mountHoaHungTreePilot(
  parent:T.Object3D, sections:readonly BroadleafSection[], lightweight:boolean, stage:StageCityAsset,
  load = () => new GLTFLoader().loadAsync(MODEL),
) {
  const states=sections.filter(s=>s.trees.length).map(s=>({...s,distance2:Infinity,
    levels:[] as Tier[], batch:undefined as ReturnType<typeof buildHoaHungTreeBatches> | undefined}));
  if (!states.length) return;
  type State = typeof states[number];
  let stopped=false, requested=false, published=false;
  let active: State | undefined, nearby: State | undefined;
  let lastX=Infinity,lastZ=Infinity;
  let stageGroup:T.Group | undefined, asset:Pick<GLTF,"scenes"> | undefined;
  const limits=new Map(states.map(s=>[s.id,s.id==="market" ? 53 : SHOW]));
  const show = (state:State, enabled:boolean) => {
    state.fallbacks.forEach(fallback=>{fallback.visible=!enabled;});
    if (state.batch) state.batch.group.visible=enabled;
  };
  const discard = () => {
    for (const state of states) {
      show(state,false);
      state.batch?.dispose();state.batch=undefined;
    }
    stageGroup?.removeFromParent();stageGroup=undefined;
    if (asset) {disposeAsset(asset);asset=undefined;}
    published=false;active=undefined;
  };
  const publish = () => {
    if (stopped || !stageGroup) {discard();return;}
    parent.add(stageGroup);published=true;
    lastX=lastZ=Infinity;
  };
  return {
    update(x:number,z:number) {
      if(stopped || (x-lastX)**2+(z-lastZ)**2<.8**2) return;
      lastX=x;lastZ=z;
      let closest: State | undefined;
      for (const state of states) {
        state.distance2=Infinity;
        for (const tree of state.trees) state.distance2=Math.min(state.distance2,(tree.x-x)**2+(tree.z-z)**2);
        if (!closest || state.distance2<closest.distance2) closest=state;
      }
      nearby=closest && closest.distance2<LOAD**2 ? closest : undefined;
      if (published) {
        const switchTo=closest && closest.distance2<(limits.get(closest.id)??SHOW)**2 ? closest : undefined;
        const retain=active && active.distance2<(active.id==="market" ? 60 : HIDE)**2 && (!switchTo || active.distance2-switchTo.distance2<144);
        const next=retain ? active : switchTo;
        if (next!==active) {
          if (active) show(active,false);
          active=next;
          if (active) show(active,true);
        }
        if (active) {
          active.levels=selectHoaHungTreeLods(active.trees,x,z,lightweight,active.levels);
          active.batch?.apply(active.levels);
        }
      }
      if (stopped || requested || !nearby) return;
      requested=true;
      void load().then(loaded=>{
        if (stopped) {disposeAsset(loaded);return;}
        asset=loaded;
        stageGroup=new T.Group();stageGroup.name="saigon-broadleaf-pilot";
        for (const state of states) {
          state.batch=buildHoaHungTreeBatches(loaded,state.trees,lightweight);
          state.batch.group.name="saigon-broadleaf-"+state.id;
          stageGroup.add(state.batch.group);
          show(state,false);
        }
        stage(stageGroup,publish,discard,()=>Boolean(nearby));
      }).catch(error=>{
        discard();
        if (!stopped) console.warn("[saigon] Keeping classic street trees",error);
      });
    },
    stop() {stopped=true;discard();},
  };
}
