import * as T from "three";
import { sampleEdge } from "../testbus/openworld/traffic/roadGraph";
import type { SaigonTrafficManager } from "../testbus/openworld/traffic";
import type { RoadEdge, VehicleVisualRig } from "../testbus/openworld/traffic/types";
import type { CityRect } from "./cityGen";
import type { CitySurface } from "./citySurface";

export type FuelVehicle = "car" | "scooter";
type Point = { x:number; z:number };

export interface FuelDepartureHost {
  traffic: SaigonTrafficManager;
  trafficParent: T.Object3D;
  player: () => Point;
  solids?: () => readonly CityRect[];
  onSurface: CitySurface["onSurface"];
}
type Merge = {
  edge: RoadEdge; s: number; lane: 0 | 1; lateral: number; x: number; z: number;
};
export type FuelDeparturePlan = { approach: T.LineCurve3; merge: T.CubicBezierCurve3; target: Merge };

const vec = (x:number,z:number)=>new T.Vector3(x,0,z);

/** Merge into the near westbound carriageway; never cross four lanes or jump to a graph portal. */
export function planFuelDeparture(origin:Point, x:number,z:number,edges:Iterable<RoadEdge>, paved:FuelDepartureHost["onSurface"],halfWidth=.84):FuelDeparturePlan|null {
  const centerX=origin.x+x;
  const choices:Merge[]=[];
  for(const edge of edges) {
    if(edge.tx>-.999||edge.start.z>-76.6||edge.start.z< -83||!/^(CTY_|D32_E_WB)/.test(edge.id))continue;
    for(const lane of [1,0] as const) {
      const lateral=edge.carLaneOffsets[lane];
      if(lateral===undefined)continue;
      for(const run of [4.4,5.0,3.8,3.35,3.05,5.7,6.3]) {
        const s=(centerX-run-edge.start.x)/edge.tx;
        if (s<1||s>edge.length-1.1)continue;
        const p=sampleEdge(edge,s,lateral);
        if (![0,-1,1].every(side=>paved(p.x,p.z+side*(halfWidth+.10),"asphalt")))continue;
        choices.push({edge,s,lane,lateral,x:p.x,z:p.z});
      }
      if(choices.some(c=>c.edge===edge))break;
    }
  }
  choices.sort((a,b)=>Math.abs(centerX-4.4-a.x)-Math.abs(centerX-4.4-b.x) || b.lane-a.lane);
  const target=choices[0];
  if(!target)return null;
  // Both cars roll straight down the gap between the pump islands. Only bend once the
  // rear bumper clears the apron, yielding there before traversing the public sidewalk.
  const corner=vec(x,8.12);
  const end=vec(target.x-origin.x,target.z-origin.z);
  if(end.z<corner.z+4.1||end.z>corner.z+9.2)return null;
  const lead=(end.z-corner.z)*.60, sweep=Math.abs(end.x-x)*.60;
  const merge=new T.CubicBezierCurve3(corner,vec(x,corner.z+lead),vec(end.x+sweep,end.z),end);
  return { approach:new T.LineCurve3(vec(x,z),corner),merge,target };
}

export function fuelVehicleOccupied(x:number,z:number,yaw:number,halfLength:number,halfWidth:number,other:Point,pad:number) {
  const dx=other.x-x,dz=other.z-z;
  return Math.abs(dx*Math.sin(yaw)+dz*Math.cos(yaw))<halfLength+pad &&
    Math.abs(dx*Math.cos(yaw)-dz*Math.sin(yaw))<halfWidth+pad;
}

function overlapObb(x:number,z:number,yaw:number,hl:number,hw:number,p:Point,otherYaw:number,otherL:number,otherW:number) {
  const ax=Math.sin(yaw),az=Math.cos(yaw),bx=Math.sin(otherYaw),bz=Math.cos(otherYaw);
  const dx=p.x-x,dz=p.z-z;
  const forward=Math.abs(ax*bx+az*bz), across=Math.abs(ax*bz-az*bx);
  return Math.abs(dx*ax+dz*az)<hl+otherL*forward+otherW*across &&
    Math.abs(dx*az-dz*ax)<hw+otherL*across+otherW*forward &&
    Math.abs(dx*bx+dz*bz)<otherL+hl*forward+hw*across &&
    Math.abs(dx*bz-dz*bx)<otherW+hl*across+hw*forward;
}

export function fuelDepartureBlocked(host:FuelDepartureHost,x:number,z:number,yaw:number,halfLength:number,halfWidth:number,ignoreSolid?:CityRect) {
  const hit=(other:Point,pad:number)=>fuelVehicleOccupied(x,z,yaw,halfLength,halfWidth,other,pad);
  if(hit(host.player(),.48))return true;
  if(host.traffic.pedestrians.agents.some(p=>hit(p,p.radius+.27)))return true;
  if(host.solids?.().some(r=>r!==ignoreSolid && r.x0<x+3 && r.x1>x-3 && r.z0<z+3 && r.z1>z-3 &&
    overlapObb(x,z,yaw,halfLength,halfWidth,{x:(r.x0+r.x1)/2,z:(r.z0+r.z1)/2},0,(r.z1-r.z0)/2,(r.x1-r.x0)/2))) return true;
  return host.traffic.vehicles.some(v=>overlapObb(x,z,yaw,halfLength,halfWidth,v,v.yaw,v.halfLength+.27,v.halfWidth+.20));
}

export function fuelMergeGap(host:FuelDepartureHost,plan:FuelDeparturePlan,origin:Point,ignoreSolid?:CityRect,halfLength=2.18,halfWidth=.91) {
  for(let i=0;i<=12;i++){
    const t=i/12,p=plan.merge.getPointAt(t),q=plan.merge.getTangentAt(t);
    if(fuelDepartureBlocked(host,origin.x+p.x,origin.z+p.z,Math.atan2(q.x,q.z),halfLength,halfWidth,ignoreSolid))return false;
  }
  const {x,z}=plan.target;
  // Reserve gaps both in front and behind the planned merge; cars downstream are harmless.
  return !host.traffic.vehicles.some(v=>Math.abs(v.z-z)<1.85 && v.x>x-6 && v.x<x+Math.max(16,v.speed*4.8));
}

export function fuelMovingSolid(p:T.Vector3,yaw:number,origin:Point,halfLength:number,halfWidth:number):CityRect {
  const w=Math.abs(Math.sin(yaw))*halfLength+Math.abs(Math.cos(yaw))*halfWidth;
  const d=Math.abs(Math.cos(yaw))*halfLength+Math.abs(Math.sin(yaw))*halfWidth;
  const x=origin.x+p.x,z=origin.z+p.z;
  return {x0:x-w,x1:x+w,z0:z-d,z1:z+d};
}

export function enterFuelTraffic(host:FuelDepartureHost,plan:FuelDeparturePlan,rig:VehicleVisualRig,kind:FuelVehicle,width:number,length:number,identity:string=kind) {
  const {edge,s,lane,lateral}=plan.target;
  host.trafficParent.attach(rig.root);
  return host.traffic.spawnVehicle({
    id:`pechonimex-departure-${identity}`,category:kind==="car"?"car":"moto",edgeId:edge.id,s,laneIndex:lane,latOffset:lateral,
    speed:2.7,halfWidth:width/2,halfLength:length/2,rig,
  });
}
