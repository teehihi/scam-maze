import * as T from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { fuelSmooth } from "./cityFuelBoarding";

export const STATION_ATTENDANT_ASSET = "saigon/people/pechonimex-attendant.glb";
const vertical = new T.Vector3(0, 1, 0);
const xAxis = new T.Vector3(1, 0, 0);
type Side = "l" | "r";
type Arm = { upper: T.Bone; fore: T.Bone; hand: T.Bone; palm: T.Bone };
const at = (node: T.Object3D) => node.getWorldPosition(new T.Vector3());

function aim(bone: T.Bone, child: T.Bone, target: T.Vector3) {
  const origin = at(bone);
  const parentInverse = bone.parent!.getWorldQuaternion(new T.Quaternion()).invert();
  const from = at(child).sub(origin).normalize().applyQuaternion(parentInverse);
  const to = target.clone().sub(origin).normalize().applyQuaternion(parentInverse);
  if (to.lengthSq() > .9) bone.quaternion.premultiply(new T.Quaternion().setFromUnitVectors(from, to));
}

/** An analytic elbow, with its pole below and to the side, stays stable as the
 * same hand follows the hose between socket and filler. No authored NPC rig is reused. */
function poseArm(arm: Arm, palmGoal: T.Vector3, actorSide: T.Vector3) {
  const shoulder = at(arm.upper);
  const upper = shoulder.distanceTo(at(arm.fore));
  const forearm = at(arm.fore).distanceTo(at(arm.hand));
  const palm = at(arm.hand).distanceTo(at(arm.palm));
  const axis = palmGoal.clone().sub(shoulder);
  const distance = T.MathUtils.clamp(axis.length() - palm, .095, upper + forearm - .004);
  axis.normalize();
  const wrist = shoulder.clone().addScaledVector(axis, distance);
  const adjacent = (distance * distance + upper * upper - forearm * forearm) / (2 * distance);
  const opposite = Math.sqrt(Math.max(0, upper * upper - adjacent * adjacent));
  const pole = actorSide.clone().multiplyScalar(.32).addScaledVector(vertical,-1);
  pole.addScaledVector(axis, -pole.dot(axis));
  if (pole.lengthSq() < .02) pole.copy(actorSide).addScaledVector(axis,-actorSide.dot(axis));
  const elbow = shoulder.clone().addScaledVector(axis, adjacent).addScaledVector(pole.normalize(), opposite);
  aim(arm.upper, arm.fore, elbow);
  aim(arm.fore, arm.hand, wrist);
  aim(arm.hand, arm.palm, palmGoal);
}

export function mountFuelAttendant(source: T.Object3D, parent: T.Object3D, side: "car" | "scooter", software: boolean) {
  const model = clone(source);
  const actor = new T.Group();
  actor.name = `pechonimex-${side}-attendant`;
  actor.userData.forecourtRole = "attendant";
  actor.add(model);
  const get = (name: string) => model.getObjectByName(name) as T.Bone | undefined;
  const arms = Object.fromEntries((["l","r"] as const).map(s=>[s,{
    upper:get("upperarm_"+s),fore:get("lowerarm_"+s),hand:get("hand_"+s),palm:get("palm_"+s),
  }])) as Record<Side,Arm>;
  if (Object.values(arms).some(a=>Object.values(a).some(b=>!(b instanceof T.Bone)))) return null;
  const rest = new Map<T.Bone,T.Quaternion>();
  model.traverse(node => {
    if (node instanceof T.Bone) rest.set(node,node.quaternion.clone());
    if (node instanceof T.Mesh) { node.castShadow=!software; node.receiveShadow=!software; }
  });
  // Stand offset from the pump's service face, not in the customer's mounting path.
  const parked = side==="car" ? new T.Vector3(2.75,.014,-.74) : new T.Vector3(-2.59,.014,.52);
  actor.position.copy(parked);
  parent.add(actor);
  let phase = side==="car" ? .4 : 1.4;
  let first = true;
  function pose(dt:number, grip?:T.Vector3, visit?:string, hold=1) {
    if(!first&&dt<=0)return;
    phase+=dt;
    const next=parked.clone();
    if (grip) {
      const scooter=side==="scooter";
      // Track along the aisle. Put the nozzle in front of the right shoulder
      // rather than pulling a fixed arm diagonally through the vehicle.
      next.x=grip.x+(scooter?-.29:.29);
      next.z=grip.z+(scooter?.30:-.30);
    }
    const previous=actor.position.clone();
    if (first) { actor.position.copy(next); first=false; }
    else actor.position.lerp(next,1-Math.exp(-dt*(grip?15:5.5)));
    const yaw=grip?Math.atan2(grip.x-actor.position.x,grip.z-actor.position.z):(side==="car"?-1.05:1.9);
    actor.rotation.y+=Math.atan2(Math.sin(yaw-actor.rotation.y),Math.cos(yaw-actor.rotation.y))*(dt?Math.min(1,dt*12):1);
    for (const [bone,q] of rest) bone.quaternion.copy(q);
    const velocity=dt?previous.distanceTo(actor.position)/dt:0;
    const stride=Math.min(.38,velocity*.29);
    for (const [s,sign] of [["l",1],["r",-1]] as const) {
      const swing=Math.sin(phase*10)*sign;
      get("thigh_"+s)?.quaternion.multiply(new T.Quaternion().setFromAxisAngle(xAxis,swing*stride));
      get("shin_"+s)?.quaternion.multiply(new T.Quaternion().setFromAxisAngle(xAxis,Math.max(0,swing)*stride*.55));
    }
    const worldQ=actor.getWorldQuaternion(new T.Quaternion());
    const local=(x:number,y:number,z:number)=>actor.localToWorld(new T.Vector3(x,y,z));
    if(grip) {
      const spine=get("spine"), neck=get("neck");
      // The lower scooter filler needs a natural lean, not a stretched arm or sunken feet.
      const lean=T.MathUtils.clamp((1.20-grip.y)*.67,.035,.29)*hold;
      if(spine&&neck) {
        const tip=at(neck).add(new T.Vector3(0,-lean*.53,lean).applyQuaternion(worldQ));
        aim(spine,neck,tip);
      }
    }
    for (const [s,sign] of [["l",1],["r",-1]] as const) {
      const target=local(sign*.228,.83,.025+(s==="l"?1:-1)*Math.sin(phase*6)*stride*.17);
      if (s==="r"&&grip) target.lerp(parent.localToWorld(grip.clone()),fuelSmooth(hold));
      poseArm(arms[s],target,new T.Vector3(sign,0,0).applyQuaternion(worldQ));
    }
    actor.userData.serving=visit??null;
    if(grip) actor.userData.gripError=at(arms.r.palm).distanceTo(parent.localToWorld(grip.clone()));
  }
  pose(0);
  return {actor,pose};
}
