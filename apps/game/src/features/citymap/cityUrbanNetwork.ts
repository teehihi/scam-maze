import { THD_OLD_STREET_ID, THD_WEST_END_X } from "../testbus/openworld/world/tranHungDaoLink";
import type { CityRect, CityStreet } from "./cityGen";
import { CITY_STREET_SURFACE_CAP_M, urbanRoadProfile } from "./roadSpec";

type V=readonly [x:number,z:number];
export type StreetEndKind="junction"|"map-edge"|"authored-handoff"|"planned-terminus"|"pedestrian-handoff"|"unresolved";
export interface UrbanRoadArm {streetId:string; angle:number; x:number; z:number}
export interface UrbanJunction {
  id:string; at:V; arms:UrbanRoadArm[];
  kind:"T"|"Y"|"X"|"bend"|"complex";
  radius:number;
}
interface Segment {
  id:string; street:CityStreet; a:V;b:V;tx:number;tz:number;length:number;half:number;bounds:CityRect;
}
interface Zone { type:"asphalt"|"sidewalk"|"junction"; bounds:CityRect; segment?:Segment; half?:number; junction?:UrbanJunction }
const EPS=1e-6;
const cross=(ax:number,az:number,bx:number,bz:number)=>ax*bz-az*bx;
const overlaps=(a:CityRect,b:CityRect)=>a.x0<b.x1-EPS&&a.x1>b.x0+EPS&&a.z0<b.z1-EPS&&a.z1>b.z0+EPS;
const bbox=(a:V,b:V,r=0):CityRect=>({x0:Math.min(a[0],b[0])-r,x1:Math.max(a[0],b[0])+r,z0:Math.min(a[1],b[1])-r,z1:Math.max(a[1],b[1])+r});
const snap=(v:number)=>Math.round(v*100)/100;
const nodeKey=(x:number,z:number)=>`${snap(x)}:${snap(z)}`;
const inside=(r:CityRect,p:V,margin=0)=>p[0]>=r.x0-margin&&p[0]<=r.x1+margin&&p[1]>=r.z0-margin&&p[1]<=r.z1+margin;

function makeIndex<E extends {bounds:CityRect}>(items:readonly E[],size=32){
  const cells=new Map<string,E[]>();
  const visit=(r:CityRect,fn:(key:string)=>void)=>{
    for(let x=Math.floor(r.x0/size);x<=Math.floor(r.x1/size);x++)
      for(let z=Math.floor(r.z0/size);z<=Math.floor(r.z1/size);z++)fn(`${x}:${z}`);
  };
  for(const item of items)visit(item.bounds,key=>{
    const list=cells.get(key);
    if(list)list.push(item);else cells.set(key,[item]);
  });
  return (r:CityRect)=>{
    const found=new Set<E>();
    visit(r,key=>{for(const e of cells.get(key)??[])if(overlaps(r,e.bounds))found.add(e);});
    return found;
  };
}

/** SAT for a rectangular street band and an axis-aligned footprint. */
function stripHits(r:CityRect,s:Segment,half:number){
  const cx=(r.x0+r.x1)/2,cz=(r.z0+r.z1)/2,rx=(r.x1-r.x0)/2,rz=(r.z1-r.z0)/2;
  const mx=(s.a[0]+s.b[0])/2,mz=(s.a[1]+s.b[1])/2;
  const x=cx-mx,z=cz-mz,L=s.length/2+CITY_STREET_SURFACE_CAP_M;
  const dx=Math.abs(s.tx),dz=Math.abs(s.tz);
  return Math.abs(x)<rx+L*dx+half*dz-EPS && Math.abs(z)<rz+L*dz+half*dx-EPS
    && Math.abs(x*s.tx+z*s.tz)<L+rx*dx+rz*dz-EPS
    && Math.abs(x*s.tz-z*s.tx)<half+rx*dz+rz*dx-EPS;
}

export function buildUrbanStreetPlan(streets:readonly CityStreet[],options:{
  frame?:CityRect;
  authored?:readonly CityRect[];
  plannedTerminus?:ReadonlySet<string>;
}={}) {
  const segments:Segment[]=[];
  for(const street of streets) for(const [i,b] of street.points.slice(1).entries()){
    const a=street.points[i],dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
    if(length<.15)continue;
    const half=street.widthM/2;
    segments.push({id:`${street.id}/${i}`,a,b,tx:dx/length,tz:dz/length,length,half,street,bounds:bbox(a,b,half+urbanRoadProfile(street).sidewalkM)});
  }
  const nearby=makeIndex(segments);
  const junctionMap=new Map<string,{at:V; arms:UrbanRoadArm[]; radii:number[]; roads:Set<string>}>();
  for(const a of segments)for(const b of nearby(a.bounds)){
    if(a.id>=b.id)continue;
    const den=cross(a.tx,a.tz,b.tx,b.tz);
    if(Math.abs(den)<.08)continue;
    const dx=b.a[0]-a.a[0],dz=b.a[1]-a.a[1];
    const s=cross(dx,dz,b.tx,b.tz)/den,t=cross(dx,dz,a.tx,a.tz)/den;
    if(s<-.08||s>a.length+.08||t<-.08||t>b.length+.08)continue;
    const at:V=[a.a[0]+a.tx*s,a.a[1]+a.tz*s],key=nodeKey(...at);
    const entry=junctionMap.get(key)??{at,arms:[],radii:[],roads:new Set<string>()};
    for(const [seg,along] of [[a,s],[b,t]] as const){
      const profile=urbanRoadProfile(seg.street);
      entry.radii.push(Math.min(9,Math.max(seg.half+.28,profile.designTurnM*.72)));
      entry.roads.add(seg.street.id);
      for(const dir of [-1,1]){
        if((dir<0?along:seg.length-along)<.12)continue;
        const x=seg.tx*dir,z=seg.tz*dir;
        if(!entry.arms.some(arm=>arm.x*x+arm.z*z>.999&&arm.streetId===seg.street.id))
          entry.arms.push({streetId:seg.street.id,angle:Math.atan2(z,x),x,z});
      }
    }
    junctionMap.set(key,entry);
  }
  const junctions:UrbanJunction[]=[];
  for(const [id,j] of junctionMap){
    const arms=j.arms.sort((a,b)=>a.angle-b.angle);
    const opposite=arms.some((a,i)=>arms.slice(i+1).some(b=>a.x*b.x+a.z*b.z<-.98));
    const kind=arms.length===4?"X":arms.length===3?(opposite?"T":"Y"):arms.length===2?"bend":"complex";
    junctions.push({id,at:j.at,arms,kind,radius:Math.max(...j.radii)});
  }
  const zones:Zone[]=segments.flatMap(s=>[
    {type:"asphalt",bounds:s.bounds,segment:s,half:s.half},
    {type:"sidewalk",bounds:s.bounds,segment:s,half:s.half+urbanRoadProfile(s.street).sidewalkM},
  ]);
  for(const j of junctions) {
    if(j.arms.length<2)continue;
    const [x,z]=j.at;
    // Authored junctions have their own geometry and are read-only in this plan.
    if(options.authored?.some(r=>inside(r,j.at)))continue;
    zones.push({type:"junction",bounds:{x0:x-j.radius,x1:x+j.radius,z0:z-j.radius,z1:z+j.radius},junction:j});
  }
  const nearZones=makeIndex(zones);
  const clearance=(r:CityRect,types:readonly Zone["type"][]=["asphalt","sidewalk","junction"])=>{
    for(const z of nearZones(r)){
      if(!types.includes(z.type))continue;
      if(z.segment&&stripHits(r,z.segment,z.half!))return z.type;
      if(z.junction) {
        const [x,v]=z.junction.at;
        const dx=Math.max(r.x0-x,x-r.x1,0),dz=Math.max(r.z0-v,v-r.z1,0);
        if(dx*dx+dz*dz<z.junction.radius**2-EPS)return "junction";
      }
    }
    return null;
  };
  const shoulderStarts=new Set(streets.flatMap(s=>s.pedestrianOnly&&s.pedestrianShoulder
    ? [`${s.pedestrianShoulder.streetId}:${s.pedestrianShoulder.end}`]:[]));
  const ends=streets.flatMap(street=>(["start","end"] as const).map(end=>{
    const at=street.points[end==="start"?0:street.points.length-1];
    const r=bbox(at,at,.81);
    const joins=[...nearby(r)].filter(o=>{
      if(o.street===street)return false;
      const x=at[0]-o.a[0],z=at[1]-o.a[1];
      const t=Math.max(0,Math.min(o.length,x*o.tx+z*o.tz));
      return Math.hypot(x-o.tx*t,z-o.tz*t)<.8;
    });
    const f=options.frame;
    const edge=f&&Math.min(Math.abs(at[0]-f.x0),Math.abs(at[0]-f.x1),Math.abs(at[1]-f.z0),Math.abs(at[1]-f.z1))<1;
    const intentionalWestCap = street.id===THD_OLD_STREET_ID && end==="end" && Math.abs(at[0]-THD_WEST_END_X)<EPS;
    const through=joins.some(o=>!street.pedestrianOnly&&!o.street.pedestrianOnly);
    const throughFoot=joins.length>0||shoulderStarts.has(`${street.id}:${end}`)||
      end==="start"&&street.pedestrianOnly&&street.pedestrianShoulder;
    const kind:StreetEndKind = through?"junction":throughFoot?"pedestrian-handoff":intentionalWestCap||street.pavedTermini?.includes(end)?"planned-terminus":
      options.authored?.some(a=>inside(a,at,2))?"authored-handoff":edge?"map-edge":
      options.plannedTerminus?.has(`${street.id}:${end}`)?"planned-terminus":"unresolved";
    return {streetId:street.id,end,at,kind};
  }));
  return {segments,junctions,ends,clearance};
}

export type UrbanStreetPlan=ReturnType<typeof buildUrbanStreetPlan>;
