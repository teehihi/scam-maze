import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { streetClips } from "../testbus/openworld/simulation/streetClips";
import { mountFuelAttendant, STATION_ATTENDANT_ASSET } from "./cityFuelAttendants";
import { fuelServiceAt } from "./cityFuelService";
import { mountVisionFuelSeat } from "./cityVisionFuelSeat";
import { cityActorContactShadows } from "./cityActorContact";
import { disposeScene } from "../testbus/openworld/simulation/scene-kit";
import { refitFuelHose, activeFuelPistol, ACTIVE_FUEL_PUMP, findFuelFiller, fuelFillerParts, fuelHosePath, fuelPumpOutlet, makeFuelHose, makeFuelPistol, openFuelFlap, fuelPoseFromTransform, stowedFuelPistol } from "./cityFuelNozzle";
import { fitCityStandingHelmet } from "./cityRiderHelmets";
import { addCrew, findSeat, wheelSpinSigns, type CrewMember } from "../testbus/openworld/simulation/vehicleCrew";
import type { VehicleAgent, VehicleVisualRig } from "../testbus/openworld/traffic/types";
import { CityResidentMotion } from "./cityResidentMotion";
import { beginFuelBoarding, CAR_TO_DOOR, CAR_TO_NOZZLE, fuelSmooth, poseFuelBoarding, reachForFuelPistol, sampleFuelWalk, PCX_TO_FILLER, SCOOTER_TO_SADDLE, type BoardingBlend } from "./cityFuelBoarding";
import { enterFuelTraffic, fuelDepartureBlocked, fuelMergeGap, fuelMovingSolid, planFuelDeparture, type FuelDepartureHost, type FuelDeparturePlan, type FuelVehicle } from "./cityFuelDeparture";
import type { CityRect } from "./cityGen";
import { cityVehicleYawCorrection } from "./cityTraffic";
import { mountStationPcx, PCX_ASSET_YAW, PCX_PUMP, STATION_PCX_ASSET } from "./cityPcxStation";

import { mountVisionFuelGesture, STATION_VISION_ASSET, visionArrival, visionFuelSeat } from "./cityVisionStation";
import { fuelMeterDeciliters } from "./cityFuelQuantities";

type VehicleBay = { x: number; z: number; width: number; length: number; height: number };

export const PECHONIMEX_FUEL_BAYS = {
  // Two vehicles at opposite pumps. Leave a pedestrian aisle between them and
  // keep the entrance, apron, signage and EV chargers outside the footprints.
  car: { x: 1.43, z: 1.04, width: 1.70, length: 4.24, height: 1.47 },
  scooter: { x: -1.76, z: .18, width: .76, length: 1.95, height: 1.14 },
} as const;

/** Customers dismount for fueling; they wait at the door side or next to the
 * scooter, not between the active hose and the dispenser. */
export const PECHONIMEX_CUSTOMERS = {
  car: { x: -.06, z: 1.48, targetX: 2.29, targetZ: -.30, height: 1.70, rig: "npc-yoshida.optimized", phase: .37, helmetStyle: null, seatVariant: 3 },
  scooter: { x: -1.10, z: -.54, targetX: -1.76, targetZ: .18, height: 1.64, rig: "npc-arthur.optimized", phase: 1.67, helmetStyle: 2, seatVariant: 1 },
} as const;

const CAR_PATH = "testbus/ow/models/vehicles/taxi_corolla.glb";

const {x:ACTIVE_PUMP_X,z:ACTIVE_PUMP_Z,side:ACTIVE_PUMP_SIDE}=ACTIVE_FUEL_PUMP;

export function fuelBayRect(bay: VehicleBay): CityRect {
  return { x0: bay.x - bay.width/2, x1: bay.x + bay.width/2, z0: bay.z - bay.length/2, z1: bay.z + bay.length/2 };
}

export function pechonimexFuelLiters(elapsed: number): number {
  return fuelMeterDeciliters("corolla",fuelServiceAt("corolla",elapsed).pumped)/10;
}

type Customer = {
  actor:T.Group; model:T.Object3D; motion:CityResidentMotion; boarding:BoardingBlend|null;
};
type ForecourtVehicle = {
  rig:VehicleVisualRig; crew:CrewMember|null; seatModel:T.Object3D|null; door:T.Object3D|null;
  doorYaw:number; solid:CityRect; release:()=>void; plan:FuelDeparturePlan|null;
  progress:number; phase:"standing"|"approach"|"waiting"|"merge"|"traffic"; speed:number;
  agent:VehicleAgent|null; identity:FuelVehicle|"vision"; bay:VehicleBay;
};
type Gun = {
  item:T.Group; hose:T.Mesh<T.TubeGeometry>; handle:T.Vector3; last:number; grip:T.Vector3; initial:ReturnType<typeof activeFuelPistol>;
  flap:ReturnType<typeof openFuelFlap>; cap:T.Mesh; ring:T.Mesh; outlet:T.Vector3;
};

/** One scenic fuel cycle ends with the same actors driving through the yield-controlled exit. */
export function mountPechonimexFuel(station: T.Group, software: boolean, register: (r: CityRect) => void|(()=>void), departure?:FuelDepartureHost) {
  const group = new T.Group();
  group.name = "pechonimex-fuel-customers";
  station.add(group);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const base = import.meta.env.BASE_URL;
  const contact = cityActorContactShadows();
  const customers:Partial<Record<FuelVehicle,Customer>>={};
  const vehicles:Partial<Record<FuelVehicle,ForecourtVehicle>>={};
  let gun:Gun|null=null;
  let pcx:ReturnType<typeof mountStationPcx>=null;
  let visionSaddle:ReturnType<typeof mountVisionFuelSeat>=null;
  let attendantSource:T.Object3D|null=null;
  const staff:Partial<Record<FuelVehicle,NonNullable<ReturnType<typeof mountFuelAttendant>>>>={};
  let vision:ForecourtVehicle|null=null,visionCallClock=0,visionRequested=false;
  let visionPath:T.CurvePath<T.Vector3>|null=null,visionProgress=0,visionParked=0,visionElapsed=0;
  let visionActor:Customer|null=null,visionGesture:ReturnType<typeof mountVisionFuelGesture>|null=null;
  let pcxElapsed=0;
  let pcxStandingRetired=false;
  let started=false,disposed=false,elapsed=0;
  let carPumping=0,pcxPumping=0;
  let carFlapSecured=false;
  let visionServiceTime=0;
  const worldOrigin=station.position;
  const floor=.012;
  function createFuelDisplay(x:number,z:number,name:string) {
    const screen=document.createElement("canvas");screen.width=384;screen.height=57;
    const pen=screen.getContext("2d")!;
    const map=new T.CanvasTexture(screen);map.colorSpace=T.SRGBColorSpace;
    const display=new T.MeshStandardMaterial({map,emissiveMap:map,emissive:"#b9ffd2",emissiveIntensity:.16,roughness:.8});
    const panel=new T.PlaneGeometry(.747,.150);
    const front=new T.Mesh(panel,display),back=new T.Mesh(panel,display);
    front.position.set(x,1.519,z+.300);
    back.position.set(x,1.519,z-.301);back.rotation.y=Math.PI;
    front.name=name;front.visible=back.visible=false;
    group.add(front,back);
    let previous=-1;
    return {
      show(){front.visible=back.visible=true;},
      update(next:number,night:number){
        display.emissiveIntensity=.16+night*.42;
        if(previous===next)return;
        previous=next;
        pen.fillStyle="#a7bc97";pen.fillRect(0,0,screen.width,screen.height);
        pen.fillStyle="#16271c";pen.font="600 30px monospace";pen.textBaseline="middle";
        pen.fillText(`LÍT    ${(next/10).toFixed(1).padStart(4,"0")}`,13,screen.height/2);
        map.needsUpdate=true;front.userData.liters=next/10;
      },
    };
  }
  const carDisplay=createFuelDisplay(ACTIVE_PUMP_X,ACTIVE_PUMP_Z,"pechonimex-corolla-meter");
  const scooterDisplay=createFuelDisplay(PCX_PUMP.x,PCX_PUMP.z,"pechonimex-scooter-meter");
  let loadedVisionCrew=false;
  async function loadAttendants() {
    const {scene}=await loader.loadAsync(base+"assets/"+STATION_ATTENDANT_ASSET);
    if(disposed){disposeScene(scene);return;}
    attendantSource=scene;
    for(const side of ["car","scooter"] as const){
      const worker=mountFuelAttendant(scene,group,side,software);
      if(!worker)continue;
      contact.attach(worker.actor,.59,.68);
      staff[side]=worker;
    }
  }
  async function loadCustomer(key: keyof typeof PECHONIMEX_CUSTOMERS, isVision=false) {
    const p = PECHONIMEX_CUSTOMERS[key];
    const { scene, animations } = await loader.loadAsync(base+"assets/testbus/ow/models/"+p.rig+".glb");
    try {
      const clips=await streetClips(p.rig,scene,animations);
      if (disposed || !clips.idle || !scene.getObjectByProperty("isSkinnedMesh", true)) { disposeScene(scene); return; }
      const bounds = new T.Box3().setFromObject(scene, true);
      const size = bounds.getSize(new T.Vector3());
      if (size.y < .01) { disposeScene(scene); return; }
      const center = bounds.getCenter(new T.Vector3()), scale = p.height / size.y;
      scene.scale.multiplyScalar(scale);
      scene.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
      scene.traverse(o => { if (o instanceof T.Mesh) o.receiveShadow = !software; });

      const actor = new T.Group();
      actor.name = "pechonimex-"+(isVision?"vision":key)+"-customer";
      actor.userData.forecourtRole = "customer";
      actor.position.set(p.x, .013, p.z);
      actor.rotation.y = Math.atan2(p.targetX-p.x, p.targetZ-p.z);
      actor.add(scene);
      if (p.helmetStyle!==null && !fitCityStandingHelmet(scene,p.helmetStyle)) { disposeScene(scene); return; }
      actor.userData.rig=p.rig;
      contact.attach(actor, .62, .68);
      const mixer = new T.AnimationMixer(scene);
      const motion=new CityResidentMotion(mixer,clips.walk,clips.idle,clips.walkSpeedAt(p.height),p.phase%1);
      mixer.update(0);
      group.add(actor);
      const customer={actor,model:scene,motion,boarding:null};
      if(!isVision)customers[key]=customer;
      else {
        actor.visible=false;
        actor.position.set(-1.10,.013,-.07);
        actor.rotation.y=-Math.PI/2;
        visionActor=customer;
      }
    } catch (error) {
      disposeScene(scene);
      throw error;
    }
  }

  async function loadVehicle(key: keyof typeof PECHONIMEX_FUEL_BAYS, path: string) {
    let scene: T.Group, animations:T.AnimationClip[];
    try { ({ scene,animations } = await loader.loadAsync(base+"assets/"+path)); }
    catch (error) {
      if (!disposed) console.warn("[saigon] fuel station vehicle unavailable", key, error);
      return;
    }
    if (disposed) { disposeScene(scene); return; }
    const isVision=path===STATION_VISION_ASSET;
    const bay = isVision?{...PECHONIMEX_FUEL_BAYS.scooter,width:.74,length:1.87,height:1.08}:PECHONIMEX_FUEL_BAYS[key];
    if (key==="car") scene.rotation.y += cityVehicleYawCorrection(scene, "car");
    else if(!isVision)scene.rotation.y += PCX_ASSET_YAW;
    const aligned = new T.Group();
    aligned.add(scene);
    const bounds = new T.Box3().setFromObject(aligned, true);
    const size = bounds.getSize(new T.Vector3()), center = bounds.getCenter(new T.Vector3());
    if (Math.min(size.x, size.y, size.z)<.05) { disposeScene(aligned); return; }
    const wrapper = new T.Group();
    wrapper.name = "pechonimex-fueling-"+(isVision?"vision":key);
    aligned.position.set(-center.x, -bounds.min.y, -center.z);
    const chassis=new T.Group();
    const scaleFrame=new T.Group();
    scaleFrame.scale.set((bay.width-.04)/size.x, bay.height/size.y, (bay.length-.04)/size.z);
    scaleFrame.add(aligned);
    chassis.add(scaleFrame);
    wrapper.position.set(bay.x,floor,bay.z);
    wrapper.add(chassis);
    wrapper.traverse(o => {
      if (o instanceof T.Mesh) { o.castShadow = !software; o.receiveShadow = !software; }
    });
    group.add(wrapper);
    const solid=fuelMovingSolid(wrapper.position,0,worldOrigin,bay.length/2,bay.width/2);
    let release:ReturnType<typeof register>=undefined;
    if(!isVision)release=register(solid);
    if(key==="scooter"&&!isVision){
      pcx=mountStationPcx(scene,animations,chassis,group,software);
      if(pcx)scooterDisplay.show();
    }
    const wheels:T.Object3D[]=pcx && key==="scooter"&&!isVision?pcx.wheels:[];
    if(key==="car"||isVision)scene.traverse(n=>{ if(/^wheel_(?:fl|fr|rl|rr|front|rear)$/i.test(n.name))wheels.push(n); });
    const sign=wheelSpinSigns(chassis,wheels,new T.Vector3(0,0,1));
    const rig:VehicleVisualRig={root:wrapper,chassis,wheelRadius:key==="car"?.30:isVision?.208:.248,wheels:wheels.map((node,i)=>({
      node,sign:sign[i],isFront:/(?:fl|fr|front)$/i.test(node.name),baseYaw:node.rotation.y,
    }))};
    const door=key==="car"?scene.getObjectByName("door_FL")??null:null;
    const unit:ForecourtVehicle={rig,crew:null,seatModel:null,door,doorYaw:door?.rotation.y??0,
      solid,release:typeof release==="function"?release:()=>undefined,plan:null,progress:0,phase:"standing",speed:0,agent:null,identity:isVision?"vision":key,bay};
    if(isVision){
      visionSaddle=mountVisionFuelSeat(scene,chassis);
      wrapper.visible=false;vision=unit;
    }else vehicles[key]=unit;
    void loadCustomer(key,isVision).catch(error => { if (!disposed) console.warn("[saigon] fuel station customer unavailable", key, error); });
    if(departure) {
      const seat=key==="car"?findSeat(chassis,scene,"car"):isVision?visionFuelSeat():pcx?.seat;
      if(seat)void addCrew(chassis,seat,key==="car"?"car":"moto",PECHONIMEX_CUSTOMERS[key].seatVariant,()=>disposed)
        .then(crew=>{
          if(!crew||disposed)return;
          const model=crew.root.children[0];
          if(PECHONIMEX_CUSTOMERS[key].helmetStyle!==null) fitCityStandingHelmet(model,PECHONIMEX_CUSTOMERS[key].helmetStyle);
          crew.root.visible=false;
          unit.crew=crew;unit.seatModel=model;
          rig.crewRoot=crew.root;
          rig.crewHead=model.getObjectByName("head");
          rig.crewHeadRestQ=rig.crewHead?.quaternion.clone();
          if(isVision)loadedVisionCrew=true;
        }).catch(error=>{if(!disposed)console.warn("[saigon] fuel station seated character unavailable",key,error);});
    }
    if (key !== "car") return;

    const filler=findFuelFiller(wrapper,group,.91,bay.z-1.37);
    if (!filler) return;
    const pose=activeFuelPistol(filler);
    const nozzle=new T.Group();
    nozzle.name="pechonimex-active-fuel-pistol";
    const dock=stowedFuelPistol(ACTIVE_PUMP_X,ACTIVE_PUMP_Z,ACTIVE_PUMP_SIDE);
    nozzle.applyMatrix4(dock.matrix);
    nozzle.userData.spoutTip=dock.tip.toArray();
    nozzle.userData.hoseSocket=dock.hoseEnd.toArray();
    nozzle.userData.filler=filler.contact.toArray();
    const parts=makeFuelPistol();
    const rubber=new T.MeshStandardMaterial({color:"#202325",roughness:.78});
    const steel=new T.MeshStandardMaterial({color:"#aab3b8",roughness:.34,metalness:.59});
    const painted=new T.MeshStandardMaterial({color:"#be302b",roughness:.39,metalness:.055});
    nozzle.add(new T.Mesh(parts.red,painted),new T.Mesh(parts.steel,steel),new T.Mesh(parts.black,rubber));
    const {seat,rim}=fuelFillerParts(filler.contact,filler.normal);
    const outlet=fuelPumpOutlet(ACTIVE_PUMP_X,ACTIVE_PUMP_Z,ACTIVE_PUMP_SIDE);
    const hosePath=fuelHosePath(outlet,dock,new T.Vector3(ACTIVE_PUMP_SIDE,0,0),false);
    const hose=new T.Mesh(makeFuelHose(hosePath,software),rubber);
    hose.name="pechonimex-active-fuel-hose";
    hose.userData.start=hosePath[0].toArray();
    hose.userData.end=hosePath.at(-1)!.toArray();
    const fuelFlap=openFuelFlap(filler,group,rubber);
    if(fuelFlap) {
      fuelFlap.door.rotation.y=0;
      fuelFlap.pocket.visible=false;
      group.add(fuelFlap.pocket,fuelFlap.door);
    }
    const cap=new T.Mesh(seat,rubber), ring=new T.Mesh(rim,steel);
    cap.visible=ring.visible=false;
    group.add(nozzle,hose,cap,ring);
    gun={item:nozzle,hose,initial:pose,flap:fuelFlap,cap,ring,outlet,handle:filler.contact.clone().add(new T.Vector3(.014,.025,.06)),last:-1,grip:dock.grip};
    carDisplay.show();
  }

  function walk(customer:Customer,curve:T.Curve<T.Vector3>,at:number,dt:number) {
    const p=sampleFuelWalk(curve,at), d=p.position.distanceTo(customer.actor.position);
    customer.actor.position.copy(p.position);
    customer.actor.rotation.y+=Math.atan2(Math.sin(p.yaw-customer.actor.rotation.y),Math.cos(p.yaw-customer.actor.rotation.y))*Math.min(1,dt*9);
    customer.motion.update(dt,d);
  }

  function board(customer:Customer,unit:ForecourtVehicle,t:number) {
    if(!unit.seatModel||!unit.crew)return;
    customer.boarding??=beginFuelBoarding(customer.model,unit.seatModel,group);
    poseFuelBoarding(customer.boarding,unit.seatModel,t);
    const boarded=t>=1;
    customer.actor.visible=!boarded;
    unit.crew.root.visible=boarded;
    unit.rig.root.userData.boarded=boarded;
    const patch=customer.actor.getObjectByName("saigon-actor-ground-contact");
    if(patch)patch.visible=t<.26;
  }

  function setCarNozzle(part:Gun, fraction:number) {
    if(fraction===part.last)return part.grip;
    part.last=fraction;
    const t=1-fraction;
    const from=new T.Vector3(),q1=new T.Quaternion(),discard=new T.Vector3();
    const to=from.clone(),q2=q1.clone();
    const dock=stowedFuelPistol(ACTIVE_PUMP_X,ACTIVE_PUMP_Z,ACTIVE_PUMP_SIDE);
    part.initial.matrix.decompose(from,q1,discard);dock.matrix.decompose(to,q2,discard);
    const grab= fuelSmooth(t/.22), u=fuelSmooth((t-.22)/.78);
    const a=new T.Vector3(1,0,0).applyQuaternion(q1);
    const p=from.addScaledVector(a,.12*grab).lerp(to,u);
    p.z+=.105*Math.sin(u*Math.PI);
    const q=q1.slerp(q2,u), pose=fuelPoseFromTransform(p,q);
    part.item.position.copy(p);part.item.quaternion.copy(q);
    part.item.userData.stowed=fraction===0;
    part.item.userData.spoutTip=pose.tip.toArray();
    part.item.userData.hoseSocket=pose.hoseEnd.toArray();
    const line=fuelHosePath(part.outlet,pose,new T.Vector3(ACTIVE_PUMP_SIDE,0,0),t<.70);
    refitFuelHose(part.hose.geometry,new T.CatmullRomCurve3(line,false,"centripetal"));
    part.hose.userData.end=pose.hoseEnd.toArray();
    return part.grip=pose.grip;
  }

  function setCarCap(part:Gun, fraction:number) {
    if(part.flap) {
      part.flap.door.rotation.y=1.44*fraction;
      part.flap.door.userData.openBy=fraction>0?"customer":null;
      part.flap.pocket.visible=fraction>.12;
    }
    part.cap.visible=part.ring.visible=fraction>.25;
  }

  function customerLidReach(customer:Customer, target:T.Vector3, time:number, service:ReturnType<typeof fuelServiceAt>,step:number) {
    const opening=time>=service.walk&&time<=service.open;
    const closing=time>=service.docked&&time<=service.closed;
    const phase=opening?(time-service.walk)/(service.open-service.walk):closing?(time-service.docked)/(service.closed-service.docked):0;
    if(opening||closing) faceAndReach(customer,target,.94*Math.sin(Math.PI*phase),step);
    else customer.motion.update(step,0);
  }

  function rollout(kind:FuelVehicle,unit:ForecourtVehicle,dt:number) {
    if(!departure||unit.phase==="traffic")return;
    const bay=unit.bay;
    unit.plan??=planFuelDeparture(worldOrigin,bay.x,bay.z,departure.traffic.graph.edges.values(),departure.onSurface,bay.width/2);
    const plan=unit.plan;
    if(!plan){unit.rig.root.userData.departure="no-safe-merge";return;}
    if(unit.phase==="standing")unit.phase="approach";
    if(unit.phase==="waiting"){
      if(!fuelMergeGap(departure,plan,worldOrigin,unit.solid,bay.length/2,bay.width/2))return;
      unit.phase="merge";unit.progress=0;
    }
    const curve=unit.phase==="merge"?plan.merge:plan.approach;
    const length=curve.getLength(), hLength=bay.length/2,hWidth=bay.width/2;
    const t0=curve.getTangentAt(unit.progress/length);
    const want=unit.phase==="merge"?2.7:Math.min(2.2,Math.sqrt(Math.max(0,length-unit.progress)*2.7)+.20);
    unit.speed=T.MathUtils.damp(unit.speed,want,2.8,dt);
    const next=Math.min(length,unit.progress+dt*unit.speed);
    const p1=curve.getPointAt(next/length), t1=curve.getTangentAt(next/length);
    const yaw=Math.atan2(t1.x,t1.z);
    if(fuelDepartureBlocked(departure,worldOrigin.x+p1.x,worldOrigin.z+p1.z,yaw,hLength,hWidth,unit.solid)){
      unit.speed=0;unit.rig.root.userData.departure="yielding";return;
    }
    unit.rig.root.userData.departure=unit.phase;
    const roll=(next-unit.progress)/unit.rig.wheelRadius;
    const steer=Math.atan2(t1.x,t1.z)-Math.atan2(t0.x,t0.z);
    for(const wheel of unit.rig.wheels){
      wheel.node.rotation.x+=wheel.sign*roll;
      if(wheel.isFront)wheel.node.rotation.y=wheel.baseYaw+T.MathUtils.clamp(steer/Math.max(.02,next-unit.progress)*1.6,-.52,.52);
    }
    unit.progress=next;
    unit.rig.root.position.set(p1.x,floor-(floor+worldOrigin.y)*fuelSmooth((p1.z-12.45)/1.15),p1.z);
    unit.rig.root.rotation.y=yaw;
    Object.assign(unit.solid,fuelMovingSolid(p1,yaw,worldOrigin,hLength,hWidth));
    if(next<length-1e-4)return;
    if(unit.phase==="approach"){unit.phase="waiting";unit.speed=0;return;}
    unit.agent=enterFuelTraffic(departure,plan,unit.rig,kind,bay.width,bay.length,unit.identity);
    unit.release();unit.phase="traffic";unit.rig.root.userData.departure="traffic";
  }

  function faceAndReach(customer:Customer,grip:T.Vector3,strength:number,step:number){
    customer.motion.update(step,0);
    const aim=Math.atan2(grip.x-customer.actor.position.x,grip.z-customer.actor.position.z);
    customer.actor.rotation.y+=Math.atan2(Math.sin(aim-customer.actor.rotation.y),Math.cos(aim-customer.actor.rotation.y))*Math.min(1,step*8);
    reachForFuelPistol(customer.model,group.localToWorld(grip.clone()),strength);
  }

  function tickCar(step:number,distance:number) {
    const car=customers.car, unit=vehicles.car, worker=staff.car;
    if(!worker||!car||!unit?.crew||!unit.door||!gun||!departure||unit.phase==="traffic"||(elapsed===0&&distance>54)) {
      worker?.pose(distance>70?0:step);
      return;
    }
    elapsed+=step;
    const t=fuelServiceAt("corolla",elapsed);
    carPumping=t.pumped;
    if(elapsed<t.walk) walk(car,CAR_TO_NOZZLE,elapsed/t.walk,step);
    if(elapsed<t.closed) {
      if(elapsed>=t.walk) customerLidReach(car,gun.handle,elapsed,t,step);
      setCarCap(gun,t.lid);
      const grip=setCarNozzle(gun,t.pistol);
      if(elapsed>=t.open-3&&elapsed<t.open)worker.prepare(step);
      else worker.pose(step,t.employeeOwnsNozzle?grip:undefined,t.employeeOwnsNozzle?"corolla":undefined,1,t.meterGlance);
      return;
    }
    worker.pose(step);
    if(!carFlapSecured){
      setCarNozzle(gun,0);setCarCap(gun,0);
      if(gun.flap) unit.rig.chassis.attach(gun.flap.door);
      carFlapSecured=true;
    }
    const after=elapsed-t.closed;
    if(after<1.25) walk(car,CAR_TO_DOOR,after/1.25,step);
    if(after>=1.25&&after<=4) {
      const open=fuelSmooth((after-1.25)/.60)*(1-fuelSmooth((after-3.24)/.65));
      unit.door.rotation.y=unit.doorYaw-1.05*open;
    }
    if(after>=1.9&&!unit.rig.root.userData.boarded)board(car,unit,(after-1.9)/1.34);
    if(after>=4){unit.door.rotation.y=unit.doorYaw;rollout("car",unit,step);}
  }

  function tickPcx(step:number,distance:number) {
    const moto=customers.scooter,bike=vehicles.scooter,worker=staff.scooter;
    if(!departure||!moto||!bike?.crew||!pcx||!worker||bike.phase==="traffic"||(pcxElapsed===0&&distance>54)){
      if(!visionGesture&&visionParked===0)worker?.pose(distance>70?0:step);
      return;
    }
    pcxElapsed+=step;
    const t=fuelServiceAt("pcx",pcxElapsed);
    pcxPumping=t.pumped;
    if(pcxElapsed<t.walk)walk(moto,PCX_TO_FILLER,pcxElapsed/t.walk,step);
    if(pcxElapsed<t.closed){
      if(pcxElapsed>=t.walk)customerLidReach(moto,pcx.capGrip,pcxElapsed,t,step);
      pcx.setCap(t.lid);
      const grip=pcx.setNozzle(t.pistol);
      if(pcxElapsed<t.open)worker.prepare(step);
      else worker.pose(step,t.employeeOwnsNozzle?grip:undefined,t.employeeOwnsNozzle?"pcx":undefined,1,t.meterGlance);
      return;
    }
    worker.pose(step);
    pcx.setNozzle(0);pcx.setCap(0);
    const after=pcxElapsed-t.closed;
    if(after<1.10)walk(moto,SCOOTER_TO_SADDLE,after/1.10,step);
    if(after>=1.10&&!bike.rig.root.userData.boarded)board(moto,bike,(after-1.10)/1.30);
    if(after>=2.8)rollout("scooter",bike,step);
  }

  function tickVision(step:number,distance:number){
    if(!departure||vehicles.scooter?.phase!=="traffic"||vehicles.car?.phase!=="traffic")return;
    if(!visionRequested){
      if(distance>60)return;
      visionCallClock+=step;
      // Wait until both outbound vehicles have cleared the shared drive.
      if(visionCallClock<10)return;
      visionRequested=true;void loadVehicle("scooter",STATION_VISION_ASSET);
    }
    const unit=vision,moto=visionActor,saddle=visionSaddle,worker=staff.scooter;
    if(!unit||!moto||!saddle||!worker||!loadedVisionCrew||!unit.crew||unit.phase==="traffic"){
      if(visionGesture)worker?.pose(distance>70?0:step);
      return;
    }
    const {bay}=unit;
    if(!visionPath){
      unit.plan=planFuelDeparture(worldOrigin,bay.x,bay.z,departure.traffic.graph.edges.values(),departure.onSurface,bay.width/2);
      if(!unit.plan)return;
      const laneZ=unit.plan.target.z-worldOrigin.z,entryX=3.2;
      visionPath=visionArrival(bay,laneZ,entryX);
      const start=visionPath.getPointAt(0);
      if(!departure.onSurface(worldOrigin.x+start.x,worldOrigin.z+start.z,"asphalt")){
        visionPath=null;return;
      }
      const x=worldOrigin.x+start.x,z=worldOrigin.z+start.z;
      if(fuelDepartureBlocked(departure,x,z,-Math.PI/2,bay.length/2,bay.width/2)){
        visionPath=null;return;
      }

      unit.rig.root.visible=unit.crew.root.visible=true;
      // Only one station rider: remove the left stall's old standing duplicate.
      if(!pcxStandingRetired&&customers.scooter){
        const old=customers.scooter;
        old.motion.mixer.stopAllAction();
        old.actor.getObjectByName("saigon-actor-ground-contact")?.removeFromParent();
        old.actor.removeFromParent();disposeScene(old.actor);
        delete customers.scooter;pcxStandingRetired=true;
      }
      unit.rig.root.userData.arrival="approaching";
      const release=register(unit.solid);
      if(typeof release==="function")unit.release=release;
      Object.assign(unit.solid,fuelMovingSolid(start,-Math.PI/2,worldOrigin,bay.length/2,bay.width/2));
      unit.rig.root.position.set(start.x,-worldOrigin.y,start.z);
      unit.rig.root.rotation.y=-Math.PI/2;
    }
    if(visionParked===0){
      const len=visionPath.getLength();
      const p0=visionPath.getPointAt(visionProgress/len);
      const targetSpeed=p0.z>11?3.70:p0.z>4?2.75:Math.min(1.45,.3+(len-visionProgress)*1.5);
      const next=Math.min(len,visionProgress+step*targetSpeed);
      const pos=visionPath.getPointAt(next/len),dir=visionPath.getTangentAt(next/len);
      const yaw=Math.atan2(dir.x,dir.z);
      if(fuelDepartureBlocked(departure,worldOrigin.x+pos.x,worldOrigin.z+pos.z,yaw,bay.length/2,bay.width/2,unit.solid))return;
      const delta=(next-visionProgress)/unit.rig.wheelRadius;
      for(const wheel of unit.rig.wheels)wheel.node.rotation.x+=wheel.sign*delta;
      unit.rig.root.position.set(pos.x,floor-(floor+worldOrigin.y)*fuelSmooth((pos.z-12.45)/1.15),pos.z);
      unit.rig.root.rotation.y=yaw;
      Object.assign(unit.solid,fuelMovingSolid(pos,yaw,worldOrigin,bay.length/2,bay.width/2));
      visionProgress=next;
      if(next<len-1e-4)return;
      unit.rig.root.userData.arrival="parked";
      visionParked=.00001;
    }
    visionParked+=step;
    if(visionParked<1.15){
      board(moto,unit,1-visionParked/1.15);
      worker.prepare(step);
      return;
    }
    if(moto.boarding&&visionServiceTime===0){
      poseFuelBoarding(moto.boarding,unit.seatModel!,0);
      moto.boarding=null;
      unit.crew.root.visible=false;
      moto.actor.visible=true;
    }
    const stationPoint=(p:T.Vector3)=>group.worldToLocal(unit.rig.chassis.localToWorld(p.clone()));
    if(!visionGesture){
      pcx?.clearPump();
      visionGesture=mountVisionFuelGesture(group,stationPoint(saddle.fill),software);
    }
    visionServiceTime+=step;
    const t=fuelServiceAt("vision",visionServiceTime);
    visionElapsed=t.pumped;
    if(visionServiceTime<t.closed){
      saddle.setOpen(t.lid);
      unit.rig.root.userData.saddleOpenedBy=t.lid>0?"customer":null;
      customerLidReach(moto,stationPoint(saddle.grip),visionServiceTime,t,step);
      const grip=visionGesture.at(t.pistol);
      if(visionServiceTime<t.open)worker.prepare(step);
      else worker.pose(step,t.employeeOwnsNozzle?grip:undefined,t.employeeOwnsNozzle?"vision":undefined,1,t.meterGlance);
      unit.rig.root.userData.arrival=visionServiceTime<t.open?"opening-saddle":
        visionServiceTime<t.inserted?"drawing-hose":visionServiceTime<t.complete?"fueling":"return-nozzle";
      return;
    }
    saddle.setOpen(0);
    unit.rig.root.userData.saddleOpenedBy=null;
    visionGesture.at(0);
    worker.pose(step);
    const after=visionServiceTime-t.closed;
    if(!unit.rig.root.userData.boarded)board(moto,unit,after/1.22);
    if(after>=1.55)rollout("scooter",unit,step);
  }

  return {
    update(night: number, cameraX?: number, cameraZ?: number, dt = 0) {
      if (!started && cameraX !== undefined && cameraZ !== undefined &&
          Math.hypot(cameraX-station.position.x,cameraZ-station.position.z)<72) {
        started = true;
        void loadAttendants().catch(error=>{if(!disposed)console.warn("[saigon] station attendant unavailable",error);});
        void loadVehicle("car", CAR_PATH);
        void loadVehicle("scooter", STATION_PCX_ASSET);
      }
      const step = T.MathUtils.clamp(dt,0,.12);
      const distance = cameraX !== undefined && cameraZ !== undefined
        ? Math.hypot(cameraX-station.position.x,cameraZ-station.position.z) : Infinity;
      tickCar(step,distance);
      tickPcx(step,distance);
      tickVision(step,distance);
      if(gun){
        const next=fuelMeterDeciliters("corolla",carPumping);
        carDisplay.update(next,night);
        group.userData.dispensedLiters=next/10;
      }
      if(pcx)scooterDisplay.update(visionGesture?fuelMeterDeciliters("vision",visionElapsed):fuelMeterDeciliters("pcx",pcxPumping),night);
    },
    dispose() {
      disposed = true;
      for (const { actor, motion } of [...Object.values(customers),...(visionActor?[visionActor]:[])]) {
        motion.mixer.stopAllAction();
        // Contact resources belong to the pool, not to the individual customer.
        actor.getObjectByName("saigon-actor-ground-contact")?.removeFromParent();
      }
      for(const unit of [...Object.values(vehicles),...(vision?[vision]:[])]){
        unit.release();
        if(unit.agent){unit.agent.rig=null;disposeScene(unit.rig.root);unit.rig.root.removeFromParent();}
      }
      for(const worker of Object.values(staff)) {
        worker.actor.getObjectByName("saigon-actor-ground-contact")?.removeFromParent();
        worker.actor.traverse(o=>{if(o instanceof T.SkinnedMesh)o.skeleton.dispose();});
      }
      if(attendantSource && Object.keys(staff).length===0)disposeScene(attendantSource);
      disposeScene(group);
      contact.dispose();
      group.removeFromParent();
    },
  };
}
