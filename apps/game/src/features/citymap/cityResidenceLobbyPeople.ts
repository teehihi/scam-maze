import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { clone as cloneSkeleton } from "three/addons/utils/SkeletonUtils.js";
import { disposeScene } from "../testbus/openworld/simulation/scene-kit";
import { upgradeHumanMaterials } from "../testbus/openworld/simulation/humanRealism";

const FOOT=.174;
const VISITOR_HEIGHT=1.68;
const VISITOR_SPEED=.79;
const ASSETS=`${import.meta.env.BASE_URL}assets/`;
export const RECEPTION_STAFF_POINT={ x:7.42,z:4.99 } as const;
const WAIT_POINT={x:7.40,z:7.99};
const WAIT_VECTOR=new T.Vector3(WAIT_POINT.x,FOOT,WAIT_POINT.z);
const DESK_VECTOR=new T.Vector3(RECEPTION_STAFF_POINT.x,FOOT,RECEPTION_STAFF_POINT.z);
const PATH=[
  WAIT_POINT,{x:9.13,z:8.77},{x:8.57,z:10.27},{x:5.25,z:11.06},
  {x:3.65,z:13.13},{x:3.50,z:10.60},{x:4.35,z:8.49},{x:6.15,z:8.19},
] as const;
const VISITOR_ROUTE=new T.CatmullRomCurve3(PATH.map(({x,z})=>new T.Vector3(x,FOOT,z)),true,"centripetal");
export function lobbyVisitorSpot(progress:number) {
  return VISITOR_ROUTE.getPointAt(T.MathUtils.euclideanModulo(progress,1));
}
const ROUTE_LENGTH=VISITOR_ROUTE.getLength();

type Person="receptionist"|"resident";
const FILES={
  receptionist:"saigon/showroom/vinfast-sales.glb",
  resident:"testbus/ow/models/juno3.optimized.glb",
} as const;
type Template={ scene:T.Group;idle:T.AnimationClip;motion:T.AnimationClip;size:T.Vector3;box:T.Box3 };
type Actor={model:T.Group;rig:T.Object3D;mixer:T.AnimationMixer;idle:T.AnimationAction;motion:T.AnimationAction};
type Slot={layer:T.Group;index:number;desk?:Actor;visitor?:Actor;active:boolean;distance:number;hold:number};
const settleWeight=(actor:Actor,to:number,dt:number)=>{
  const value=T.MathUtils.damp(actor.motion.getEffectiveWeight(),to,6,dt);
  actor.motion.setEffectiveWeight(value);
  actor.idle.setEffectiveWeight(1-value);
  actor.mixer.update(dt);
};

export function createResidenceLobbyPeople(software:boolean) {
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const cache=new Map<Person,Promise<Template|undefined>>();
  const assets=new Set<T.Group>();
  const slots:Slot[]=[];
  const center=new T.Vector3(), local=new T.Vector3(), next=new T.Vector3(), world=new T.Vector3();
  let disposed=false;
  function template(kind:Person) {
    const cached=cache.get(kind);if(cached)return cached;
    const pending=loader.loadAsync(ASSETS+FILES[kind]).then(({scene,animations})=>{
      if(disposed){disposeScene(scene);return;}
      const idle=animations.find(a=>/^idle$/i.test(a.name));
      const motion=animations.find(a=>(kind==="receptionist"?/^talk$/i:/^walk$/i).test(a.name));
      if(!idle||!motion||!scene.getObjectByProperty("isSkinnedMesh",true)) {
        disposeScene(scene);throw new Error(`Missing lobby NPC animation: ${kind}`);
      }
      upgradeHumanMaterials(scene);
      scene.traverse(node=>{
        if(node instanceof T.Mesh){node.castShadow=false;node.receiveShadow=!software;}
      });
      const box=new T.Box3().setFromObject(scene),size=box.getSize(new T.Vector3());
      assets.add(scene);
      return {scene,idle,motion,size,box};
    }).catch(error=>{if(!disposed)console.warn("[residence] Lobby NPC unavailable",error);return undefined;});
    cache.set(kind,pending);return pending;
  }
  function mount(slot:Slot,kind:Person) {
    void template(kind).then(asset=>{
      if(!asset||disposed)return;
      const model=new T.Group(), rig=cloneSkeleton(asset.scene);
      model.name=`residence-lobby-${kind}`;
      if(kind==="resident") {
        if(asset.size.y>.001)model.scale.setScalar(VISITOR_HEIGHT/asset.size.y);
        asset.box.getCenter(center);
        rig.position.set(-center.x,-asset.box.min.y,-center.z);
        model.position.copy(lobbyVisitorSpot(slot.distance/ROUTE_LENGTH));
      } else {
        model.position.set(RECEPTION_STAFF_POINT.x,FOOT,RECEPTION_STAFF_POINT.z);
      }
      model.rotation.y=kind==="receptionist"?.02:Math.PI;
      model.add(rig);slot.layer.add(model);
      const mixer=new T.AnimationMixer(rig);
      const idle=mixer.clipAction(asset.idle).play(), motion=mixer.clipAction(asset.motion).play();
      idle.time=slot.index*.66;
      motion.setEffectiveWeight(0);
      if(kind==="resident")motion.setEffectiveTimeScale(VISITOR_SPEED/(1.359*VISITOR_HEIGHT/1.7));
      mixer.update(0);
      const actor={model,rig,mixer,idle,motion};
      if(kind==="receptionist") slot.desk=actor;
      else slot.visitor=actor;
    });
  }
  let elapsed=0;
  return {
    register(floor:T.Object3D,index:number) {
      const layer=new T.Group();layer.name="residence-lobby-people";floor.add(layer);
      slots.push({layer,index,active:false,distance:index?ROUTE_LENGTH*.77:2.8,hold:0});
    },
    update(dt:number,camera:T.Vector3) {
      if(disposed)return;
      elapsed+=dt;
      for(const slot of slots) {
        slot.layer.getWorldPosition(world);
        local.copy(camera).sub(world);
        const near=local.y<5 && local.y>-.3 && Math.abs(local.x)<24 && local.z>-8 && local.z<27;
        slot.layer.visible=near;
        if(!near)continue;
        if(!slot.active){slot.active=true;mount(slot,"receptionist");mount(slot,"resident");}
        const visitor=slot.visitor;
        const byDesk=Boolean(visitor && visitor.model.position.distanceToSquared(WAIT_VECTOR)<1.1);
        if(slot.desk) settleWeight(slot.desk,byDesk && (elapsed+slot.index*3)%9<2.5?.55:0,dt);
        if(!visitor)continue;
        const { model }=visitor;
        const blocked=Math.hypot(local.x-model.position.x,local.z-model.position.z)<.92;
        const before=slot.distance;
        if(slot.hold>0)slot.hold=Math.max(0,slot.hold-dt);
        else if(!blocked)slot.distance+=VISITOR_SPEED*dt;
        if(slot.distance>=ROUTE_LENGTH){slot.distance-=ROUTE_LENGTH;slot.hold=3.6;}
        const walking=before!==slot.distance&&slot.hold===0;
        if(walking || slot.hold>0) {
          model.position.copy(lobbyVisitorSpot(slot.distance/ROUTE_LENGTH));
          next.copy(slot.hold>0?DESK_VECTOR
            :lobbyVisitorSpot(slot.distance/ROUTE_LENGTH+.012));
          const yaw=Math.atan2(next.x-model.position.x,next.z-model.position.z);
          model.rotation.y+=Math.atan2(Math.sin(yaw-model.rotation.y),Math.cos(yaw-model.rotation.y))*(1-Math.exp(-dt*7));
        }
        settleWeight(visitor,walking?1:0,dt);
      }
    },
    dispose() {
      disposed=true;
      for(const slot of slots) {
        for(const actor of [slot.desk,slot.visitor])if(actor){
          actor.mixer.stopAllAction();actor.mixer.uncacheRoot(actor.rig);
          actor.rig.traverse(object=>{if(object instanceof T.SkinnedMesh)object.skeleton.dispose();});
        }
        slot.layer.removeFromParent();
      }
      for(const scene of assets)disposeScene(scene);
      slots.length=0;assets.clear();cache.clear();
    },
  };
}
