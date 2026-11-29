import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { VehicleAgent } from "../testbus/openworld/traffic/types";

const MODEL_URL=`${import.meta.env.BASE_URL}assets/saigon/helmets/retro-scooter-helmet.glb`;
export const CITY_RIDER_HELMET="saigon-rider-helmet";
const STORY_RIDER=/(?:grab|long[-_ ]?q?9|baothu|bao[-_ ]?thu)/i;
const EXISTING_GEAR=/(?:helmet|crashhat|mubaohiem|nonbaohiem)/i;
const HEAD=/^(?:mixamorig[:_]?|bip[_ ]?)?head$/i;
const COLORS=["#4a6672","#dcddd1","#73605b","#626466"] as const;

type HelmetAgent=Pick<VehicleAgent,"category"|"id"|"rig">;

export function cityRiderHelmetHead(agent:HelmetAgent) {
  if(agent.category!=="moto"||STORY_RIDER.test(agent.id)||!agent.rig) return null;
  const {rig}=agent;
  let hasHelmet=false;
  rig.root.traverse(o=>{
    if(STORY_RIDER.test(o.name)||EXISTING_GEAR.test(o.name))hasHelmet=true;
  });
  if(hasHelmet)return null;
  const crew=rig.crewRoot??rig.root.getObjectByName("VehicleCrew");
  if(!crew)return null;
  const head=rig.crewHead??crew.getObjectsByProperty("isBone",true).find(o=>HEAD.test(o.name));
  return head?.parent ? {head,crew}:null;
}

function materialGeometries(source:T.Object3D) {
  const parts:T.BufferGeometry[]=[];
  source.updateMatrixWorld(true);
  source.traverse(o=>{
    if(!(o instanceof T.Mesh)||!(o.material instanceof T.MeshStandardMaterial))return;
    const geometry=o.geometry.index?o.geometry.toNonIndexed():o.geometry;
    const position=geometry.getAttribute("position"), normal=geometry.getAttribute("normal");
    const c=o.material.color;
    const coat=/^Paint_/.test(o.material.name);
    const packed = new T.BufferGeometry();
    const p=new Float32Array(position.count*3),n=new Float32Array(position.count*3),t=new Float32Array(position.count*3);
    const matrixNormal=new T.Matrix3().getNormalMatrix(o.matrixWorld), v=new T.Vector3();
    for(let i=0;i<position.count;i++){
      v.fromBufferAttribute(position,i).applyMatrix4(o.matrixWorld).toArray(p,i*3);
      v.fromBufferAttribute(normal,i).applyNormalMatrix(matrixNormal).toArray(n,i*3);
      c.toArray(t,i*3);
    }
    packed.setAttribute("position",new T.BufferAttribute(p,3));
    packed.setAttribute("normal",new T.BufferAttribute(n,3));
    packed.setAttribute("color",new T.BufferAttribute(t,3));
    // Keep the upholstery dark when changing the painted shell color.
    packed.setAttribute("coat",new T.BufferAttribute(new Float32Array(position.count).fill(coat?1:0),1));
    parts.push(packed);
    if(geometry!==o.geometry)geometry.dispose();
  });
  const geometry=mergeGeometries(parts);
  parts.forEach(p=>p.dispose());
  if(!geometry)return [];
  const mask=geometry.getAttribute("coat"); geometry.deleteAttribute("coat");
  return COLORS.map(value=>{
    const tint=new T.Color(value), colored=geometry.clone();
    const color=colored.getAttribute("color");
    for(let i=0;i<color.count;i++)if(mask.getX(i)){
      const luminance=color.getX(i)*.2126+color.getY(i)*.7152+color.getZ(i)*.0722;
      const factor=.49+.61*luminance;
      color.setXYZ(i,tint.r*factor,tint.g*factor,tint.b*factor);
    }
    return colored;
  }).map((part,i,a)=>{ if(i===a.length-1)geometry.dispose();return part;});
}

function bindHelmet(head:T.Object3D, crew:T.Object3D, geometry:T.BufferGeometry, material:T.Material) {
  crew.updateWorldMatrix(true,true);
  const origin=head.getWorldPosition(new T.Vector3()), orientation=crew.getWorldQuaternion(new T.Quaternion());
  const inverse=orientation.clone().invert();
  const sample:T.Vector3[]=[];
  const p=new T.Vector3();
  crew.traverse(node=>{
    if (!(node instanceof T.SkinnedMesh)) return;
    const index=node.geometry.getAttribute("skinIndex"), weights=node.geometry.getAttribute("skinWeight");
    if(!index||!weights)return;
    const headIndices=new Set<number>();
    node.skeleton.bones.forEach((bone,i)=>{
      let part:T.Object3D|null=bone;
      while(part&&part!==head&&part!==crew)part=part.parent;
      if(part===head)headIndices.add(i);
    });
    node.skeleton.update();
    const stride=Math.max(1,Math.floor(index.count/7800));
    for(let i=0;i<index.count;i+=stride){
      let weight=0;
      for(let j=0;j<Math.min(4,index.itemSize);j++)if(headIndices.has(index.getComponent(i,j)))weight+=weights.getComponent(i,j);
      if(weight<.52)continue;
      node.getVertexPosition(i,p);p.applyMatrix4(node.matrixWorld).sub(origin).applyQuaternion(inverse);
      if(p.y>-.075&&p.y<.30&&Math.abs(p.x)<.18&&Math.abs(p.z)<.24)sample.push(p.clone());
    }
  });
  const bounds=new T.Box3().setFromPoints(sample);
  const usable=sample.length>=12 && bounds.max.y-bounds.min.y>.09;
  const skull=usable ? new T.Box3().setFromPoints(sample.filter(v=>v.y>bounds.min.y+.43*(bounds.max.y-bounds.min.y))) : null;
  const size=skull?skull.getSize(new T.Vector3()):new T.Vector3(.165,.11,.181);
  const center=skull?skull.getCenter(new T.Vector3()):new T.Vector3(0,.08,.032);
  const sx=T.MathUtils.clamp((size.x+.018)/.196,.75,1.16);
  const sy=T.MathUtils.clamp((usable?(bounds.max.y-bounds.min.y):.205)/.221,.79,1.05);
  const sz=T.MathUtils.clamp((size.z+.020)/.214,.76,1.11);
  const top=usable?bounds.max.y:.147;
  const position=new T.Vector3(center.x,top+.027-.245*sy,center.z+.011).applyQuaternion(orientation).add(origin);
  const world=new T.Matrix4().compose(position,orientation,new T.Vector3(sx,sy,sz));
  const helmet=new T.Mesh(geometry,material);
  helmet.name=CITY_RIDER_HELMET;
  head.matrixWorld.clone().invert().multiply(world).decompose(helmet.position,helmet.quaternion,helmet.scale);
  head.add(helmet);
  return helmet;
}

export function mountCityRiderHelmets(vehicles:readonly VehicleAgent[]) {
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const attached:T.Mesh[]=[];
  const checked=new WeakSet<T.Object3D>();
  let variants:T.BufferGeometry[]=[];
  const white=new T.MeshStandardMaterial({color:"#ffffff",vertexColors:true,roughness:.49,metalness:.12});
  let cancelled=false, time=.5;
  void loader.loadAsync(MODEL_URL).then(({scene})=>{
    if(!cancelled)variants=materialGeometries(scene);
    const geometry=new Set<T.BufferGeometry>(),materials=new Set<T.Material>();
    scene.traverse(o=>{if(o instanceof T.Mesh){geometry.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m);}});
    geometry.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());
  }).catch(error=>{if(!cancelled)console.warn("[saigon] Rider helmet loading failed",error);});

  return {
    update(dt:number,x:number,z:number){
      if(!variants.length)return;
      time+=dt;if(time<.18)return; time=0;
      let count=0;
      for(const agent of vehicles){
        if(count>=4)break;
        if(agent.category!=="moto"||Math.hypot(agent.x-x,agent.z-z)>82)continue;
        const rig=agent.rig;
        if(!rig||checked.has(rig.root))continue;
        const target=cityRiderHelmetHead(agent);
        checked.add(rig.root);
        if(!target)continue;
        let tint=0;for(const c of agent.id)tint=(Math.imul(tint,31)+c.charCodeAt(0))>>>0;
        attached.push(bindHelmet(target.head,target.crew,variants[tint%variants.length],white));count++;
      }
    },
    dispose(){
      cancelled=true;
      attached.forEach(h=>h.removeFromParent());variants.forEach(g=>g.dispose());white.dispose();
    },
  };
}
