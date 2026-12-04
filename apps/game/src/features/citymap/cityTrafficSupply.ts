import { sampleEdge } from "../testbus/openworld/traffic/roadGraph";
import type { OBB2D, RoadEdge, VehicleAgent } from "../testbus/openworld/traffic/types";
import { testOBBvsOBB, vehicleToOBB } from "../testbus/openworld/traffic/collisionSystem";

export const CITY_TRAFFIC_BUDGET = {
  compatibility: { total:196, priorityPerDistrict:5, candidatesPerEdge:3 },
  standard: { total:352, priorityPerDistrict:10, candidatesPerEdge:4 },
} as const;

type District = {id:string;x0:number;x1:number;z0:number;z1:number};
export const CITY_TRAFFIC_DISTRICTS: readonly District[] = [
  {id:"binh-tay",x0:-33,x1:32,z0:-192,z1:-70},
  {id:"hoa-hung",x0:-170,x1:-24,z0:5,z1:71},
  {id:"song-xanh",x0:122,x1:270,z0:-33,z1:18},
  {id:"vinfast",x0:129,x1:285,z0:-94,z1:-55},
];

export type CityTrafficCategory = "moto" | "car" | "van";
const SIZE: Record<CityTrafficCategory,{halfWidth:number;halfLength:number}> = {
  moto: {halfWidth:.42,halfLength:1.02},
  car: {halfWidth:.92,halfLength:2.2},
  van: {halfWidth:.98,halfLength:1.95},
};
export const CITY_PICKUP_SIZE = { halfWidth: 1.12, halfLength: 2.68 } as const;
export type CityTrafficSlot = {
  edge:RoadEdge; s:number; latOffset:number; laneIndex:0|1; category:CityTrafficCategory;
  halfWidth:number;halfLength:number; district?:string; bounds:OBB2D;
};

function hash(id:string):number {
  let acc=2166136261;
  for(let i=0;i<id.length;i++) acc=Math.imul(acc^id.charCodeAt(i),16777619);
  return acc>>>0;
}

export function trafficCityCategory(ordinal:number):CityTrafficCategory {
  // Interleave, instead of painting the first 18 streets of each block all-motorcycles.
  const rotated=((ordinal*11)%25+25)%25;
  return rotated<18?"moto":rotated<23?"car":"van";
}

export function cityTrafficSlot(edge:RoadEdge, s:number, category:CityTrafficCategory, sequence:number, district?:string,
  keepClear?: (edge:RoadEdge,s:number)=>boolean, dimensions = SIZE[category]):CityTrafficSlot|undefined {
  const {halfWidth,halfLength}=dimensions;
  if (!edge.carLaneOffsets.length || !edge.outgoingTurns.length || s<halfLength+6 || s>edge.length-halfLength-9 ||
      keepClear?.(edge,s) || (edge.busStopS!==undefined && Math.abs(s-edge.busStopS)<16+halfLength)) return;
  const laneIndex:0|1=edge.carLaneOffsets.length>1 && ((sequence%2===1)||category==="moto")?1:0;
  const [lo,hi]=edge.motoLatRange;
  const latOffset=category==="moto" ? lo+(hi-lo)*(.38+(sequence%5)*.10) : edge.carLaneOffsets[laneIndex];
  if (!Number.isFinite(latOffset) || Math.abs(latOffset)+halfWidth>edge.width/2+.015 ||
    edge.curbObstructions.some(o=>Math.abs(o.s-s)<o.halfLen+halfLength+2 &&
      latOffset+halfWidth+.15>o.latMin && latOffset-halfWidth-.15<o.latMax)) return;
  const p=sampleEdge(edge,s,latOffset);
  const bounds={x:p.x,z:p.z,fx:p.tx,fz:p.tz,rx:p.rx,rz:p.rz,halfWidth,halfLength};
  return {edge,s,latOffset,laneIndex,category,halfWidth,halfLength,district,bounds};
}

/** Only seed ordinary through lanes. Leave mission stops/junction interiors to the native controllers. */
export function cityPriorityCandidates(edges:Iterable<RoadEdge>, eligible:(edge:RoadEdge)=>boolean):Map<string,Array<{edge:RoadEdge;s:number}>> {
  const byDistrict=new Map<string,Array<{edge:RoadEdge;s:number}>>(CITY_TRAFFIC_DISTRICTS.map(d=>[d.id,[]]));
  for(const edge of edges){
    if(edge.length<25 || !edge.outgoingTurns.length || !eligible(edge))continue;
    // Mid-block candidates are evenly spaced even on unevenly split avenues.
    for(const f of [.23,.35,.47,.59,.71,.79]){
      const s=edge.length*f;const p=sampleEdge(edge,s);
      const district=CITY_TRAFFIC_DISTRICTS.find(d=>p.x>=d.x0&&p.x<=d.x1&&p.z>=d.z0&&p.z<=d.z1);
      if(district)byDistrict.get(district.id)!.push({edge,s});
    }
  }
  for(const candidates of byDistrict.values()){
    candidates.sort((a,b)=>hash(a.edge.id+":"+Math.round(a.s))-hash(b.edge.id+":"+Math.round(b.s)));
  }
  return byDistrict;
}

export function spawnSpotClear(slot:CityTrafficSlot, occupied:readonly VehicleAgent[],
  hitsStatic:(box:OBB2D)=>boolean, player?:{x:number;z:number}):boolean {
  const b=slot.bounds;
  if(player&&(b.x-player.x)**2+(b.z-player.z)**2<14**2)return false;
  if(hitsStatic({...b,halfWidth:b.halfWidth+.18,halfLength:b.halfLength+.40}))return false;
  // No per-frame index or long-lived mutable occupancy: this is only called for new spawn attempts.
  for(const v of occupied) {
    if((v.x-b.x)**2+(v.z-b.z)**2>18**2)continue;
    if(testOBBvsOBB(b,vehicleToOBB(v,.28,2.8)).hit)return false;
  }
  return true;
}
