import * as T from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { fuelSmooth } from "./cityFuelBoarding";
import { ACTIVE_FUEL_PUMP, FUEL_DISPENSER_WIDTH, stowedFuelPistol } from "./cityFuelNozzle";
import { PCX_PUMP } from "./cityPcxStation";
import { fuelIslandStepHeight } from "./cityFuelIsland";

export const STATION_ATTENDANT_ASSET = "saigon/people/pechonimex-attendant.glb";
// The nozzle docks almost flush with the housing. Both sockets face the central
// aisle, so the body (including the shoulder/cap sweep while turning to return)
// stays on that side. A narrower pelvis-only clearance clipped the uniform at
// the end of the PCX and Vision visits even when their roots cleared the pump.
export const ATTENDANT_BODY_RADIUS = .48;
export const attendantAisleEdge = (side:"car"|"scooter") => {
  const pump = side==="car" ? ACTIVE_FUEL_PUMP : PCX_PUMP;
  return pump.x + pump.side * (FUEL_DISPENSER_WIDTH/2 + ATTENDANT_BODY_RADIUS);
};
const vertical = new T.Vector3(0, 1, 0);
const xAxis = new T.Vector3(1, 0, 0);
type Side = "l" | "r";
type Arm = { upper: T.Bone; fore: T.Bone; hand: T.Bone; palm: T.Bone };
type Leg = { upper:T.Bone; lower:T.Bone; foot:T.Bone; flat:T.Quaternion };
const at = (node: T.Object3D) => node.getWorldPosition(new T.Vector3());
const forward = new T.Vector3(0,0,1);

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

function poseIslandStep(leg:Leg, frame:T.Object3D, yaw:number, actorWorld:T.Quaternion) {
  const foot=at(leg.foot);
  const target=frame.worldToLocal(foot.clone());
  const deck=fuelIslandStepHeight(target.x,target.z,yaw);
  if(deck<.02)return;
  // The measured lowest sole of this rig sits 11.35 cm below the ankle.
  // Preserve a swing's original height if it already clears the actual deck.
  target.y=Math.max(target.y,deck+.114);
  frame.localToWorld(target);

  const hip=at(leg.upper), knee=at(leg.lower);
  const thigh=hip.distanceTo(knee), calf=knee.distanceTo(foot);
  const axis=target.clone().sub(hip);
  const length=T.MathUtils.clamp(axis.length(),.05,thigh+calf-.001);
  axis.normalize();
  const toKnee=(length*length+thigh*thigh-calf*calf)/(2*length);
  const kneeOut=Math.sqrt(Math.max(0,thigh*thigh-toKnee*toKnee));
  // Keep the knee bent in the direction the worker faces, not into the pump.
  const bend=forward.clone().applyQuaternion(actorWorld);
  bend.addScaledVector(axis,-bend.dot(axis)).normalize();
  const kneeTarget=hip.clone().addScaledVector(axis,toKnee).addScaledVector(bend,kneeOut);
  const ankleTarget=hip.clone().addScaledVector(axis,length);
  aim(leg.upper,leg.lower,kneeTarget);
  aim(leg.lower,leg.foot,ankleTarget);
  // Avoid an exaggerated toe dip during the step-up and preserve the boot's
  // original orientation relative to the character, level with the concrete.
  leg.foot.quaternion.copy(leg.foot.parent!.getWorldQuaternion(new T.Quaternion()).invert())
    .multiply(actorWorld).multiply(leg.flat);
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
  const legs=(["l","r"] as const).flatMap(s=>{
    const upper=get("thigh_"+s),lower=get("shin_"+s),foot=get("foot_"+s);
    return upper&&lower&&foot ? [{ upper,lower,foot,flat:foot.getWorldQuaternion(new T.Quaternion()) }] : [];
  });
  const head=get("head");
  const meter=side==="car"?ACTIVE_FUEL_PUMP:PCX_PUMP;
  const dock=stowedFuelPistol(meter.x,meter.z,meter.side).grip;
  const gaze=new T.Vector3(), gazeAxis=new T.Vector3(), parentInverse=new T.Quaternion(), gazeRotation=new T.Quaternion();
  const rest = new Map<T.Bone,T.Quaternion>();
  model.traverse(node => {
    if (node instanceof T.Bone) rest.set(node,node.quaternion.clone());
    if (node instanceof T.Mesh) { node.castShadow=!software; node.receiveShadow=!software; }
  });
  // Wait on level concrete beyond the short end of each island, clear of
  // the raised deck and the customer/vehicle path. The rest pose must not
  // ask the curb solver to keep both knees bent indefinitely.
  const parked = side==="car" ? new T.Vector3(2.675,.014,-4.04) : new T.Vector3(-2.64,.014,1.82);
  const aisleEdge = attendantAisleEdge(side);
  const faceAisle = (x:number) => side==="car" ? Math.min(x,aisleEdge) : Math.max(x,aisleEdge);
  parked.x=faceAisle(parked.x);
  const parkedYaw = side==="car" ? -1.05 : 1.29;
  const yawDelta = (yaw:number) => Math.atan2(Math.sin(yaw-actor.rotation.y),Math.cos(yaw-actor.rotation.y));
  const previous = new T.Vector3();
  const next = new T.Vector3();
  actor.position.copy(parked);
  parent.add(actor);
  let phase = side==="car" ? .4 : 1.4;
  let first = true;
  let settled = false;
  function pose(dt:number, grip?:T.Vector3, visit?:string, hold=1, meterGlance=0, preparing=false) {
    // The attendant has no animated idle shift. Don't rebuild the entire IK
    // hierarchy each frame after the actor has safely walked back to rest.
    const returning=!grip&&!preparing;
    if(!first&&(dt<=0||(returning&&settled)))return;
    phase+=dt;
    next.copy(parked);
    const workPoint=grip??(preparing?dock:undefined);
    if (workPoint) {
      const scooter=side==="scooter";
      // Track along the aisle. Put the nozzle in front of the right shoulder
      // rather than pulling a fixed arm diagonally through the vehicle.
      next.x=faceAisle(workPoint.x+(scooter?-.29:.29));
      next.z=workPoint.z+(scooter?.30:-.30);
    }
    previous.copy(actor.position);
    const gap=actor.position.distanceTo(next);
    const walkYaw=Math.atan2(next.x-actor.position.x,next.z-actor.position.z);
    if (first) { actor.position.copy(next); first=false; }
    else {
      // In service, follow the moving nozzle precisely. Without the nozzle
      // in hand, walk to or from the apron at a bounded pedestrian speed.
      actor.position.lerp(next,grip?1-Math.exp(-dt*15):Math.min(1,dt*1.62/Math.max(.001,gap)));
      // Clamp the actual pose too; not just its target. A reattached or
      // externally displaced actor must never begin a return inside a pump.
      actor.position.x=faceAisle(actor.position.x);
    }
    const yaw=!grip&&gap>.21?walkYaw:workPoint?
      Math.atan2(workPoint.x-actor.position.x,workPoint.z-actor.position.z):parkedYaw;
    actor.rotation.y+=yawDelta(yaw)*(dt?Math.min(1,dt*12):1);
    settled=returning&&actor.position.distanceToSquared(parked)<1e-6&&Math.abs(yawDelta(parkedYaw))<.01;
    if(settled) {
      actor.position.copy(parked);
      actor.rotation.y=parkedYaw;
    }
    for (const [bone,q] of rest) bone.quaternion.copy(q);
    const velocity=dt&&!settled?previous.distanceTo(actor.position)/dt:0;
    const stride=Math.min(.38,velocity*.29);
    for (const [s,sign] of [["l",1],["r",-1]] as const) {
      const swing=Math.sin(phase*10)*sign;
      get("thigh_"+s)?.quaternion.multiply(new T.Quaternion().setFromAxisAngle(xAxis,swing*stride));
      get("shin_"+s)?.quaternion.multiply(new T.Quaternion().setFromAxisAngle(xAxis,Math.max(0,swing)*stride*.55));
    }
    const worldQ=actor.getWorldQuaternion(new T.Quaternion());
    for(const leg of legs)poseIslandStep(leg,parent,actor.rotation.y,worldQ);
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
      const target=local(sign*(settled?.213:.228),settled?.783:.83,.025+(s==="l"?1:-1)*Math.sin(phase*6)*stride*.17);
      if (s==="r"&&grip) target.lerp(parent.localToWorld(grip.clone()),fuelSmooth(hold));
      poseArm(arms[s],target,new T.Vector3(sign,0,0).applyQuaternion(worldQ));
    }
    // Aim only the head; the spine, hands and feet keep their service pose.
    if(grip&&meterGlance>.001&&head?.parent){
      gaze.set(meter.x,1.519,meter.z+(grip.z>=meter.z?.30:-.30));
      parent.localToWorld(gaze);
      const headAt=at(head);
      gaze.sub(headAt).applyQuaternion(parentInverse.copy(worldQ).invert());
      const yaw=T.MathUtils.clamp(Math.atan2(gaze.x,gaze.z),-1.19,1.19)*meterGlance;
      const lift=grip.y<1.2 ? (.16+(1.2-grip.y)*.27)*meterGlance : .12*meterGlance;
      head.parent.getWorldQuaternion(parentInverse).invert();
      gazeAxis.copy(vertical).applyQuaternion(worldQ).applyQuaternion(parentInverse);
      head.quaternion.premultiply(gazeRotation.setFromAxisAngle(gazeAxis,yaw));
      gazeAxis.copy(xAxis).applyQuaternion(worldQ).applyQuaternion(parentInverse);
      head.quaternion.premultiply(gazeRotation.setFromAxisAngle(gazeAxis,-lift));
    }
    actor.userData.serving=visit??null;
    actor.userData.gripError=grip ? at(arms.r.palm).distanceTo(parent.localToWorld(grip.clone())) : null;
  }
  pose(0);
  return {actor,pose,prepare:(dt:number)=>pose(dt,undefined,undefined,1,0,true)};
}
