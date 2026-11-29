import * as T from "three";
import type { VehicleAgent } from "../testbus/openworld/traffic/types";
import { createCityHalfHelmet, HALF_HELMET_CROWN, HALF_HELMET_STYLES } from "./cityHalfHelmetModel";

export const CITY_RIDER_HELMET="saigon-rider-helmet";
const STORY_RIDER=/(?:grab|long[-_ ]?q?9|chu[-_ ]?long|baothu|bao[-_ ]?thu|ninja)/i;
const EXISTING_GEAR=/(?:helmet|crashhat|mubaohiem|nonbaohiem)/i;
const HEAD=/^(?:mixamorig[:_]?|bip[_ ]?)?head$/i;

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

function bindHelmet(head:T.Object3D, crew:T.Object3D, geometry:T.BufferGeometry, material:T.Material) {
  crew.updateWorldMatrix(true,true);
  const origin=head.getWorldPosition(new T.Vector3()), orientation=crew.getWorldQuaternion(new T.Quaternion());
  const inverse=orientation.clone().invert();
  const sample:T.Vector3[]=[];
  const p=new T.Vector3();
  crew.traverse(node=>{
    if (!(node instanceof T.SkinnedMesh)||!node.visible) return;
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
  const sx=T.MathUtils.clamp((size.x+.020)/.202,.75,1.19);
  const sy=T.MathUtils.clamp((usable?(bounds.max.y-bounds.min.y):.205)/.207,.78,1.08);
  const sz=T.MathUtils.clamp((size.z+.026)/.230,.77,1.13);
  const top=usable?bounds.max.y:.147;
  const position=new T.Vector3(center.x,top+.022-HALF_HELMET_CROWN*sy,center.z+.003).applyQuaternion(orientation).add(origin);
  const world=new T.Matrix4().compose(position,orientation,new T.Vector3(sx,sy,sz));
  const helmet=new T.Mesh(geometry,material);
  helmet.name=CITY_RIDER_HELMET;
  head.matrixWorld.clone().invert().multiply(world).decompose(helmet.position,helmet.quaternion,helmet.scale);
  head.add(helmet);
  return helmet;
}

export function mountCityRiderHelmets(vehicles:readonly VehicleAgent[]) {
  const attached:T.Mesh[]=[];
  const tuckedHair=new Set<T.Object3D>();
  const processed=new WeakMap<T.Object3D,T.Object3D>();
  const variants=HALF_HELMET_STYLES.map(s=>createCityHalfHelmet(s.color,s.peak));
  const paint=new T.MeshStandardMaterial({color:"#ffffff",vertexColors:true,roughness:.46,
    metalness:.10,side:T.DoubleSide});
  let time=.5;

  return {
    update(dt:number) {
      time+=dt;if(time<.08)return;time=0;
      let count=0;
      for(const agent of vehicles){
        if(count>=6)break;
        const rig=agent.rig;
        if(agent.category!=="moto"||!rig||STORY_RIDER.test(agent.id))continue;
        const crew=rig.crewRoot??rig.root.getObjectByName("VehicleCrew");
        // Integrated, already helmeted rider models do not have a separate ordinary crew.
        // Do not finalize an empty rig: its crew may arrive during GLB streaming.
        if(!crew||processed.get(rig.root)===crew)continue;
        const target=cityRiderHelmetHead(agent);
        if(!target)continue;
        let tint=0;for(const c of agent.id)tint=(Math.imul(tint,31)+c.charCodeAt(0))>>>0;
        // The mounted models sometimes include a tall, separate short hairstyle. Tuck
        // that mesh under the cap on this rider clone only; leave long hair and pedestrians alone.
        target.crew.traverse(o=>{
          if(o instanceof T.Mesh && o.visible && /(?:^|[_ -])hair[_ -]short/i.test(o.name)) {
            o.visible=false;tuckedHair.add(o);
          }
        });
        attached.push(bindHelmet(target.head,target.crew,variants[tint%variants.length],paint));
        processed.set(rig.root,crew);
        count++;
      }
    },
    dispose() {
      attached.forEach(h=>h.removeFromParent());tuckedHair.forEach(h=>{h.visible=true;});variants.forEach(g=>g.dispose());paint.dispose();
    },
  };
}
