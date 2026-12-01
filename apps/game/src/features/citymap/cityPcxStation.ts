import * as T from "three";
import { refitFuelHose, pcxFuelHoseCurve, fuelFillerParts, fuelPistolPose, fuelPoseFromTransform, fuelPumpOutlet, makePcxFuelHose, makeFuelPistol, stowedFuelPistol } from "./cityFuelNozzle";
import { fuelSmooth } from "./cityFuelBoarding";
import type { SeatSpec } from "../testbus/openworld/simulation/vehicleCrew";

export const STATION_PCX_ASSET = "saigon/scooters/pcx-dlx-station.glb";
export const PCX_PUMP = {x:-3.72,z:.07,side:1} as const;
export const isPcxPumpSocket=(x:number,z:number,side:number)=>x===PCX_PUMP.x&&Math.abs(z-PCX_PUMP.z)<1e-5&&side===PCX_PUMP.side;
export const PCX_NOZZLE_DEPTH=.036;
export const PCX_ASSET_YAW=-Math.PI/2;
const point=(x:number,y:number,z:number)=>new T.Vector3(x,y,z);

/** Resample the contributor's clip exactly; scrub in reverse to latch the seat. */
export function pcxSeatRotation(clip:T.AnimationClip,fraction:number) {
  const track=clip.tracks.find(t=>t.name.endsWith(".quaternion"));
  if(!track)return null;
  const lookup=track.createInterpolant();
  const key=lookup.evaluate(clip.duration*T.MathUtils.clamp(fraction,0,1));
  return new T.Quaternion(key[0],key[1],key[2],key[3]).normalize();
}

export function mountStationPcx(scene:T.Object3D,animations:T.AnimationClip[],chassis:T.Object3D,frame:T.Object3D,software:boolean) {
  const seatHinge=scene.getObjectByName("pcx_seat_hinge"), cover=scene.getObjectByName("pcx_fuel_cover");
  const clip=animations.find(a=>a.name==="PCX_Seat_Open");
  if(!seatHinge||!cover||!clip||!seatHinge.parent)return null;
  frame.updateWorldMatrix(true,true);
  const fromSource=(x:number,y:number,z:number)=>chassis.worldToLocal(seatHinge.parent!.localToWorld(point(x,y,z)));
  // Factory model landmarks (source +X is forward).
  const handL=fromSource(.265,1.002,-.294),handR=fromSource(.265,1.002,.280);
  const seatSurface=fromSource(-.235,.739,-.0105);
  const seat:SeatSpec={
    seatSurface,pelvis:seatSurface.clone().add(point(0,.081,0)),forward:point(0,0,1),right:point(-1,0,0),
    handL,handR,gripAxisL:point(1,0,0),gripAxisR:point(-1,0,0),
    gripRadius:.017,footL:fromSource(.158,.321,-.182),footR:fromSource(.158,.321,.161),kneeHalfWidth:.151,torsoLean:.175,
  };

  // The animated under-seat bin is independent of the center-tunnel fuel door.
  const aabb=new T.Box3().setFromObject(cover,true);
  const center=chassis.worldToLocal(aabb.getCenter(new T.Vector3()));
  const high=chassis.worldToLocal(aabb.max.clone());
  const hinge=new T.Group();
  hinge.name="pcx-fuel-door-hinge";
  hinge.position.set(center.x,center.y+.001,high.z-.006);
  chassis.add(hinge);
  hinge.attach(cover);
  const mouthLocal=point(center.x,high.y-.039,center.z-.004);
  const mouth=frame.worldToLocal(chassis.localToWorld(mouthLocal.clone()));
  const normal=point(0,1,0);
  // The metal tip's last segment goes vertically into the tunnel filler, never the luggage bin.
  // Turn the handle toward the dispenser, without moving the tip or tilting the spout.
  const pose=fuelPistolPose(mouth.clone().addScaledVector(normal,-PCX_NOZZLE_DEPTH),Math.PI,Math.PI/2);
  const dock=stowedFuelPistol(PCX_PUMP.x,PCX_PUMP.z,PCX_PUMP.side);
  const outlet=fuelPumpOutlet(PCX_PUMP.x,PCX_PUMP.z,PCX_PUMP.side);

  const metal=new T.MeshStandardMaterial({color:"#abb6bb",metalness:.6,roughness:.39});
  const rubber=new T.MeshStandardMaterial({color:"#242729",roughness:.79});
  const red=new T.MeshStandardMaterial({color:"#ba302a",metalness:.055,roughness:.4});
  const {red:shell,steel,black}=makeFuelPistol();
  const nozzle=new T.Group();
  nozzle.name="pechonimex-pcx-fuel-pistol";
  nozzle.add(new T.Mesh(shell,red),new T.Mesh(steel,metal),new T.Mesh(black,rubber));
  nozzle.applyMatrix4(dock.matrix);
  nozzle.userData.filler=mouth.toArray();
  nozzle.userData.spoutTip=dock.tip.toArray();
  nozzle.userData.state="stowed";
  const hose = new T.Mesh(makePcxFuelHose(outlet,dock,0,software),rubber);
  hose.name="pechonimex-pcx-fuel-hose";
  const {seat:seal,rim}=fuelFillerParts(mouth,normal);
  const sealMesh=new T.Mesh(seal,rubber), rimMesh=new T.Mesh(rim,metal);
  frame.add(nozzle,hose,sealMesh,rimMesh);

  const p0=new T.Vector3(), p1=new T.Vector3(), q0=new T.Quaternion(),q1=new T.Quaternion(),scale=new T.Vector3();
  pose.matrix.decompose(p0,q0,scale);dock.matrix.decompose(p1,q1,scale);
  let last=-1, currentGrip=dock.grip;
  function setNozzle(fraction:number) {
    const n=T.MathUtils.clamp(fraction,0,1);
    if(n===last)return currentGrip;
    last=n;
    const t=1-n;
    const lift=fuelSmooth(t/.25),move=fuelSmooth((t-.25)/.75);
    const p=p0.clone().add(point(0,.126*lift,0)).lerp(p1,move);
    p.z-=.07*Math.sin(move*Math.PI);
    const q=q0.clone().slerp(q1,move);
    const current=fuelPoseFromTransform(p,q);
    nozzle.position.copy(p);nozzle.quaternion.copy(q);
    nozzle.userData.spoutTip=current.tip.toArray();
    nozzle.userData.state=n===1?"fueling":n===0?"stowed":"moving";
    refitFuelHose(hose.geometry,pcxFuelHoseCurve(outlet,current,1-move));
    currentGrip=current.grip;
    return currentGrip;
  }
  function setCap(fraction:number) {
    hinge.rotation.x=1.19*fraction;
    sealMesh.visible=rimMesh.visible=fraction>.15;
    hinge.userData.openBy=fraction>0?"customer":null;
  }
  setCap(0);
  const capGrip=frame.worldToLocal(chassis.localToWorld(point(center.x,high.y,center.z-.045)));

  // Render wheels on aligned per-wheel axles; the source model is +X forward
  // and its unmodified wheel groups spin about source Z, not world X.
  const wheels=["pcx_wheel_front","pcx_wheel_rear"].flatMap((name,i)=>{
    const source=scene.getObjectByName(name);
    if(!source)return [];
    const axle=new T.Group();
    axle.name=i===0?"wheel_front":"wheel_rear";
    axle.position.copy(chassis.worldToLocal(source.getWorldPosition(new T.Vector3())));
    chassis.add(axle);
    axle.attach(source);
    return [axle];
  });

  return {seat,wheels,capGrip,setCap,setNozzle,clearPump(){nozzle.visible=hose.visible=false;}};
}
