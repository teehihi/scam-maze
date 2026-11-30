import * as T from "three";

const point=(x:number,z:number)=>new T.Vector3(x,.013,z);
export const CAR_TO_NOZZLE = path([[-.06,1.48],[-.16,3.62],[2.57,3.62],[2.57,.10]]);
export const CAR_TO_DOOR = path([[2.57,.10],[2.59,1.12]]);
export const PCX_TO_FILLER = path([[-1.10,-.54],[-1.05,.33]]);
export const SCOOTER_TO_SADDLE = path([[-1.05,.33],[-1.10,.02]]);
export const VISION_TO_PUMP = path([[-1.1,-.07],[-1.10,-.98],[-2.33,-.98],[-2.37,-.19]]);
export const VISION_TO_SADDLE = path([[-2.37,-.19],[-2.33,-.98],[-1.10,-.98],[-1.10,-.07]]);
export const FUEL_STOW_START = 8.7;
export const FUEL_STOW_END = 10.85;
export const CAR_DOOR_START = 12.15;
export const CAR_BOARD_START = 12.9;
export const CAR_BOARD_END = 14.34;
export const CAR_ROLL_START = 15.05;

function path(raw:number[][]) {
  const result=new T.CurvePath<T.Vector3>();
  const pts=raw.map(([x,z])=>point(x,z));
  let last=pts[0];
  for(let i=1;i<pts.length-1;i++){
    const c=pts[i], a=c.clone().lerp(last,Math.min(.12,.18/c.distanceTo(last)));
    const b=c.clone().lerp(pts[i+1],Math.min(.12,.18/c.distanceTo(pts[i+1])));
    result.add(new T.LineCurve3(last,a)); result.add(new T.QuadraticBezierCurve3(a,c,b));last=b;
  }
  result.add(new T.LineCurve3(last,pts[pts.length-1]));
  return result;
}

export function fuelSmooth(t:number) {
  const x=T.MathUtils.clamp(t,0,1);
  return x*x*(3-2*x);
}

export function sampleFuelWalk(curve:T.Curve<T.Vector3>,t:number) {
  const u=T.MathUtils.clamp(t,0,1);
  const tangent=curve.getTangentAt(u);
  return {position:curve.getPointAt(u),yaw:Math.atan2(tangent.x,tangent.z)};
}

export type BoardingBlend = {
  source:T.Object3D;
  frame:T.Object3D;
  from:T.Matrix4;
  original:{bone:T.Bone; from:T.Quaternion; to:T.Quaternion}[];
};

/** Merge the original character into the real seated clone's already fitted ergonomics. */
export function beginFuelBoarding(source:T.Object3D,target:T.Object3D,frame:T.Object3D):BoardingBlend {
  frame.updateWorldMatrix(true,true);
  const toLocal=frame.matrixWorld.clone().invert();
  const from=toLocal.multiply(source.matrixWorld.clone());
  const original:BoardingBlend["original"]=[];
  source.traverse(o=>{
    if(!(o instanceof T.Bone))return;
    const other=target.getObjectByName(o.name);
    if(other instanceof T.Bone)original.push({bone:o,from:o.quaternion.clone(),to:other.quaternion.clone()});
  });
  return {source,frame,from,original};
}

export function poseFuelBoarding(state:BoardingBlend,target:T.Object3D,t:number) {
  const u=fuelSmooth(t);
  target.updateWorldMatrix(true,true);
  const inverseParent=state.source.parent!.matrixWorld.clone().invert();
  const from=inverseParent.clone().multiply(state.frame.matrixWorld).multiply(state.from);
  const to=inverseParent.multiply(target.matrixWorld);
  const p=new T.Vector3(),q=new T.Quaternion(),s=new T.Vector3(),p2=p.clone(),q2=q.clone(),s2=s.clone();
  from.decompose(p,q,s); to.decompose(p2,q2,s2);
  state.source.position.copy(p.lerp(p2,u));
  state.source.quaternion.copy(q.slerp(q2,u));
  state.source.scale.copy(s.lerp(s2,u));
  for(const item of state.original)item.bone.quaternion.copy(item.from).slerp(item.to,u);
}

/** Mostly elbows, with a limited shoulder turn to keep the pistol in the right hand while returning it. */
export function reachForFuelPistol(rig:T.Object3D,target:T.Vector3,weight:number) {
  const upper=rig.getObjectByName("upperarm_r"), fore=rig.getObjectByName("lowerarm_r"), hand=rig.getObjectByName("hand_r");
  if(!upper||!fore||!hand||weight<=0)return;
  for(let i=0;i<3;i++) for(const bone of [fore,upper]) {
    bone.updateWorldMatrix(true,true);
    const origin=bone.getWorldPosition(new T.Vector3()), inverse=bone.parent!.getWorldQuaternion(new T.Quaternion()).invert();
    const reach=hand.getWorldPosition(new T.Vector3()).sub(origin).applyQuaternion(inverse).normalize();
    const desired=target.clone().sub(origin).applyQuaternion(inverse).normalize();
    const turn=new T.Quaternion().setFromUnitVectors(reach,desired);
    const fraction=Math.min(.75,.32/Math.max(.1,turn.angleTo(new T.Quaternion())));
    bone.quaternion.premultiply(new T.Quaternion().slerp(turn,weight*fraction));
  }
}
