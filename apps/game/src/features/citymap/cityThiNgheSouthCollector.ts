import type { City, CityBuilding, CityPoi, CityProp, CityRect, CityStreet } from "./cityGen";
import { sidewalkWidthOf } from "./roadSpec";
import { THI_NGHE_BRIDGE_ID } from "./cityThiNgheBridge";

export const THI_NGHE_COLLECTOR_ID = "st-z--279-thi-nghe-south";
export const THI_NGHE_COLLECTOR_NAME = "Đường bờ nam Thị Nghè";
export const THI_NGHE_COLLECTOR_Z = -279;
export const THI_NGHE_SOUTH_SPURS = ["st-x-267", "st-x-400", "st-x-660"] as const;
export const THI_NGHE_SOUTH_ALLEYS = ["hem-v-348--227-39","hem-v-474--184-43","hem-v-624--175-46"] as const;
const WIDTH = 8;
const LANDING_RADIUS = 9;
const EPS = .001;
const near = (a:number,b:number) => Math.abs(a-b)<EPS;
const overlap = (a:CityRect,b:CityRect) =>
  Math.min(a.x1,b.x1)-Math.max(a.x0,b.x0)>EPS &&
  Math.min(a.z1,b.z1)-Math.max(a.z0,b.z0)>EPS;
const has = (r:CityRect,x:number,z:number) => x>=r.x0 && x<=r.x1 && z>=r.z0 && z<=r.z1;

type Input = Pick<City,"streets"|"water"|"buildings"|"pois"|"props"> & {
  protectedBounds:readonly CityRect[];
  propBounds:(prop:CityProp)=>CityRect;
};

/** Surveyed dry south-bank reserve. Preserve all water and authored intersections;
 * release only ordinary generated frontage that actually occupies the new reserve. */
export function planThiNgheSouthCollector(input:Input) {
  const { streets, water, buildings, pois, props, protectedBounds, propBounds } = input;
  const canal=water.find(w=>w.id==="thi-nghe");
  if(!canal || !near(canal.z1,-288) || streets.some(s=>s.id===THI_NGHE_COLLECTOR_ID))return;
  const st=(id:string)=>streets.find(s=>s.id===id);
  const spurs=THI_NGHE_SOUTH_SPURS.flatMap(id=>st(id)??[]);
  if(spurs.length!==3||spurs.some(s=>{
    const [a,b]=s.points;
    return s.points.length!==2||s.insideBlock||!near(a[0],b[0])||!near(a[1],canal.z1)||b[1]<=THI_NGHE_COLLECTOR_Z+35;
  }))return;
  const bridge=st(THI_NGHE_BRIDGE_ID);
  if(!bridge||bridge.klass!=="bridge"||bridge.points.length!==2)return;
  const [ba,bb]=bridge.points;
  const x0=spurs[0].points[0][0],x1=spurs[2].points[0][0],z=THI_NGHE_COLLECTOR_Z;
  if(!near(ba[0],bb[0])||ba[1]>=canal.z0||bb[1]<=z+35||ba[0]<=spurs[1].points[0][0]||
    ba[0]>=x1||x0<canal.x0+LANDING_RADIUS||x1>canal.x1-LANDING_RADIUS)return;
  const road:CityStreet={id:THI_NGHE_COLLECTOR_ID,name:THI_NGHE_COLLECTOR_NAME,klass:"street",widthM:WIDTH,points:[[x0,z],[x1,z]]};
  const half=WIDTH/2+sidewalkWidthOf(road);
  const reserve:CityRect[]=[
    {x0:x0-.1,x1:x1+.1,z0:z-half,z1:z+half},
    ...[...spurs,bridge].map(s=>({x0:s.points[0][0]-LANDING_RADIUS,x1:s.points[0][0]+LANDING_RADIUS,
      z0:z-LANDING_RADIUS,z1:z+LANDING_RADIUS})),
  ];
  const isProtected=(r:CityRect)=>[...water,...protectedBounds].some(b=>overlap(b,r));
  if(reserve.some(isProtected))return;
  const hits=(b:CityRect)=>reserve.some(r=>overlap(b,r));
  const protectedBuilding=(b:CityBuilding)=>!/^bd-\d+$/.test(b.id)||!!b.anchor||!!b.walkable||b.on==="court";
  const venueHit=(r:CityRect)=>pois.some((p:CityPoi)=>p.tier==="venue"&&has(r,p.x,p.z));
  const displaced=buildings.filter(hits);
  const associated=new Set(displaced.map(b=>b.poi).filter(Boolean));
  if(displaced.length>22||displaced.some(protectedBuilding)||reserve.some(venueHit)||
    pois.some(p=>p.tier==="venue"&&associated.has(p.id)))return;
  const replacements=new Map<string,CityStreet>(spurs.map(s=>[s.id,{...s,points:[[s.points[0][0],z],s.points[1]]}]));
  for(const id of THI_NGHE_SOUTH_ALLEYS){
    const alley=st(id);
    if(!alley||alley.klass!=="alley"||!alley.insideBlock||alley.points.length!==2)continue;
    const [a,b]=alley.points;
    if(!near(a[0],b[0])||a[0]<=x0+12||a[0]>=x1-12||a[1]<=z||a[1]>z+9||b[1]<=a[1]+12)continue;
    const w=alley.widthM/2+sidewalkWidthOf(alley)+.1;
    const branch={x0:a[0]-w,x1:a[0]+w,z0:z,z1:a[1]+.15};
    if(isProtected(branch)||venueHit(branch)||buildings.some(r=>overlap(branch,r)&&!displaced.includes(r)))continue;
    reserve.push(branch);
    replacements.set(id,{...alley,points:[[a[0],z],b]});
  }
  const released=new Set(displaced.map(b=>b.id));
  return {streets:[...streets.map(s=>replacements.get(s.id)??s),road],
    buildings:buildings.filter(b=>!released.has(b.id)),
    pois:pois.filter(p=>!associated.has(p.id)),
    props:props.filter(p=>!hits(propBounds(p)))};
}
