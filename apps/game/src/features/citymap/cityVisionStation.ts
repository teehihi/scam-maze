import * as T from "three";
import { fuelHosePath, fuelPistolPose, fuelPoseFromTransform, fuelPumpOutlet, makeFuelHose, makeFuelPistol, stowedFuelPistol } from "./cityFuelNozzle";
import { fuelSmooth } from "./cityFuelBoarding";
import { PCX_PUMP } from "./cityPcxStation";
import type { SeatSpec } from "../testbus/openworld/simulation/vehicleCrew";

export const STATION_VISION_ASSET="saigon/scooters/vision.glb";
const p=(x:number,y:number,z:number)=>new T.Vector3(x,y,z);

export function visionFuelSeat():SeatSpec {
  return {
    seatSurface:p(0,.696,-.135),pelvis:p(0,.776,-.135),forward:p(0,0,1),right:p(-1,0,0),
    handL:p(.242,.864,.42),handR:p(-.242,.864,.42),gripAxisL:p(1,0,0),gripAxisR:p(-1,0,0),
    gripRadius:.016,footL:p(.118,.245,.22),footR:p(-.118,.245,.22),kneeHalfWidth:.146,torsoLean:.17,
  };
}

/** Take the actual near westbound lane, turn through the empty middle driveway,
 * go around the end of the island and come onto the fuel pad facing out. */
export function visionArrival(bay:{x:number;z:number},laneZ:number,entryX:number) {
  const at=(x:number,z:number)=>p(x,0,z);
  const mid=.32, endZ=-2.18, r=(mid-bay.x)*.5;
  const path=new T.CurvePath<T.Vector3>();
  const add=(a:number[],b:number[])=>path.add(new T.LineCurve3(at(a[0],a[1]),at(b[0],b[1])));
  const arc=(a:number[],o:number[],q:number[],b:number[])=>path.add(new T.CubicBezierCurve3(at(a[0],a[1]),at(o[0],o[1]),at(q[0],q[1]),at(b[0],b[1])));
  add([entryX+17,laneZ],[entryX,laneZ]);
  arc([entryX,laneZ],[mid+2.05,laneZ],[mid,11.65],[mid,8.12]);
  add([mid,8.12],[mid,endZ]);
  const m=(mid+bay.x)/2,low=endZ-r,k=.55228*r;
  arc([mid,endZ],[mid,endZ-k],[m+k,low],[m,low]);
  arc([m,low],[m-k,low],[bay.x,endZ-k],[bay.x,endZ]);
  add([bay.x,endZ],[bay.x,bay.z]);
  return path;
}

/** Vision has a baked closed saddle. Stage the pump beside it without clipping a
 * pretend opening into the mesh; the actor performs the reach and refuel mime. */
export function mountVisionFuelGesture(frame:T.Object3D,bay:{x:number;z:number},software:boolean) {
  const pump=PCX_PUMP;
  const target=fuelPistolPose(p(bay.x-.19,.745,bay.z-.23),Math.PI,.98);
  const dock=stowedFuelPistol(pump.x,pump.z,pump.side);
  const outlet=fuelPumpOutlet(pump.x,pump.z,pump.side);
  const normal=p(pump.side,0,0);
  const {red,black,steel}=makeFuelPistol();
  const metal=new T.MeshStandardMaterial({color:"#abb6bb",metalness:.59,roughness:.39});
  const rubber=new T.MeshStandardMaterial({color:"#242729",roughness:.79});
  const shell=new T.MeshStandardMaterial({color:"#ba302a",metalness:.055,roughness:.4});
  const nozzle=new T.Group();
  nozzle.name="pechonimex-vision-fuel-pistol";
  nozzle.add(new T.Mesh(red,shell),new T.Mesh(steel,metal),new T.Mesh(black,rubber));
  nozzle.applyMatrix4(dock.matrix);
  const hose=new T.Mesh(makeFuelHose(fuelHosePath(outlet,dock,normal,false),software),rubber);
  hose.name="pechonimex-vision-fuel-hose";
  frame.add(nozzle,hose);
  const a=new T.Vector3(),b=new T.Vector3(),qa=new T.Quaternion(),qb=new T.Quaternion(),scale=new T.Vector3();
  dock.matrix.decompose(a,qa,scale);target.matrix.decompose(b,qb,scale);
  let previous=-1;
  return {
    at(fraction:number) {
      const u=fuelSmooth(fraction);
      const v=a.clone().lerp(b,u);v.y+=.12*Math.sin(Math.PI*u);
      const q=qa.clone().slerp(qb,u);
      const now=fuelPoseFromTransform(v,q);
      if(u!==previous){
        previous=u;
        nozzle.position.copy(v);nozzle.quaternion.copy(q);
        nozzle.userData.activeFraction=u;
        hose.geometry.dispose();hose.geometry=makeFuelHose(fuelHosePath(outlet,now,normal,u>.34),software);
      }
      return now.grip;
    },
  };
}
