import type { City, CityBuilding, CityProp, CityRect, CityStreet } from "./cityGen";
import { sidewalkWidthOf } from "./roadSpec";
import { THI_NGHE_BRIDGE_ID } from "./cityThiNgheBridge";

export const THI_NGHE_NORTH_ID="st-z--322-thi-nghe-north";
export const THI_NGHE_NORTH_NAME="Đường bờ bắc Thị Nghè";
export const THI_NGHE_NORTH_TRUNK="st-x-322";
export const THI_NGHE_NORTH_ALLEY="hem-v-433--394-53";

type Input=Pick<City,"streets"|"water"|"buildings"|"pois"|"props">&{
  protectedBounds:readonly CityRect[];
  propBounds:(p:CityProp)=>CityRect;
};
const eq=(a:number,b:number)=>Math.abs(a-b)<.001;
const overlap=(a:CityRect,b:CityRect)=>
  Math.min(a.x1,b.x1)-Math.max(a.x0,b.x0)>.001&&Math.min(a.z1,b.z1)-Math.max(a.z0,b.z0)>.001;
const protectedBuilding=(b:CityBuilding)=>!/^bd-\d+$/.test(b.id)||!!b.anchor||!!b.walkable||b.on==="court";

/** Turn the existing north-side road into a landward handoff to the existing bridge.
 * No second crossing or new lots. Keep the northern bridge sidewalk cap. */
export function planThiNgheNorthCollector({streets,water,buildings,pois,props,protectedBounds,propBounds}:Input) {
  const canal=water.find(w=>w.id==="thi-nghe");
  const trunk=streets.find(s=>s.id===THI_NGHE_NORTH_TRUNK);
  const bridge=streets.find(s=>s.id===THI_NGHE_BRIDGE_ID);
  const alley=streets.find(s=>s.id===THI_NGHE_NORTH_ALLEY);
  if(!canal||!eq(canal.z0,-312)||!trunk||!bridge||!alley||
    [trunk,bridge,alley].some(s=>s.points.length!==2)||streets.some(s=>s.id===THI_NGHE_NORTH_ID))return;
  const [[tx,t0],[te,t1]]=trunk.points,[[bx,b0],[be,b1]]=bridge.points,[[ax,a0],[ae,a1]]=alley.points;
  const z=canal.z0-10;
  if(trunk.klass!=="street"||bridge.klass!=="bridge"||alley.klass!=="alley"||
     !eq(tx,te)||!eq(bx,be)||!eq(ax,ae)||!eq(t1,canal.z0)||t0>z-60||b0<z-13||b0>=z-6||
     b1<canal.z1+30||ax<tx+30||ax>bx-30||a0>z-30||a1<z||a1>z+3||
     tx<canal.x0+20||bx>canal.x1-20)return;
  const collector:CityStreet={id:THI_NGHE_NORTH_ID,name:THI_NGHE_NORTH_NAME,widthM:8,klass:"street",points:[[tx,z],[bx,z]]};
  const half=collector.widthM/2+sidewalkWidthOf(collector);
  const margin=9;
  const reserve:CityRect[]=[
    {x0:tx-.1,x1:bx+.1,z0:z-half,z1:z+half},
    ...[tx,bx].map(x=>({x0:x-margin,x1:x+margin,z0:z-margin,z1:z+margin})),
  ];
  const hits=(r:CityRect)=>reserve.some(q=>overlap(r,q));
  if([...water,...protectedBounds].some(hits))return;
  const displaced=buildings.filter(hits);
  const associated=new Set(displaced.map(b=>b.poi).filter(Boolean));
  if(displaced.length>16||displaced.some(protectedBuilding)||pois.some(p=>p.tier==="venue"&&
    (associated.has(p.id)||reserve.some(r=>p.x>=r.x0&&p.x<=r.x1&&p.z>=r.z0&&p.z<=r.z1))))return;
  const released=new Set(displaced.map(b=>b.id));
  return {
    streets:[...streets.map(s=>s===trunk?{...s,points:[s.points[0],[tx,z]] as CityStreet["points"]}:
      s===alley?{...s,points:[s.points[0],[ax,z]] as CityStreet["points"]}:s),collector],
    buildings:buildings.filter(b=>!released.has(b.id)),
    pois:pois.filter(p=>!associated.has(p.id)),
    props:props.filter(p=>!hits(propBounds(p))),
  };
}
