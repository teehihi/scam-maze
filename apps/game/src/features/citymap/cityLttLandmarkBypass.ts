import type { City, CityProp, CityRect, CityStreet } from "./cityGen";

export const LTT_NORTH_STUB = "ltt-landmark-north-stub";
export const LTT_NORTH_LINK = "ltt-landmark-north-link";
export const LTT_SOUTH_LINK = "ltt-landmark-west-link";
export const LTT_WEST_JOIN_Z = -306;
export const LTT_WEST_JOIN_HALF_WIDTH = 6;
export const hasLttLandmarkBypass = (city:Pick<City,"streets">) => city.streets.some(s=>s.id===LTT_SOUTH_LINK);
export const LTT_WEST_JOIN = { x: -6.4, z: LTT_WEST_JOIN_Z };
const NORTH_LINK_Z = -420;
const NGUYEN_TRAI_X = -100;

type Layout = Pick<City,"streets"|"buildings"|"props"|"pois"|"water"> & {
  protectedBounds: readonly CityRect[];
  propBounds: (prop:CityProp)=>CityRect;
};
const overlap=(a:CityRect,b:CityRect)=>
  Math.min(a.x1,b.x1)-Math.max(a.x0,b.x0)>1e-5 &&
  Math.min(a.z1,b.z1)-Math.max(a.z0,b.z0)>1e-5;
const reserve=(a:number,b:number,z:number,half:number):CityRect=>
  ({x0:a-half,x1:b+half,z0:z-half,z1:z+half});

export function planLttLandmarkBypass(input:Layout) {
  const {streets,buildings,props,pois,water,protectedBounds,propBounds}=input;
  const ltt=streets.find(s=>s.id==="st-x-0");
  const nt=streets.find(s=>s.id==="st-x--100");
  if(ltt?.points.length!==2 || ltt.points[0][0]!==0 || ltt.points[0][1]!==-470 ||
      ltt.points[1][0]!==0 || !nt || nt.widthM!==12.8 ||
      nt.points.length!==2 || !nt.points.every(([x])=>x===NGUYEN_TRAI_X))return;

  // The last metres of the lower connector are a dedicated junction opening
  // through the west sidewalk, not a license to cut any other protected lot.
  const lower=reserve(NGUYEN_TRAI_X,-19.5,LTT_WEST_JOIN_Z,7.85);
  lower.x1=-19.5;
  const upper=reserve(NGUYEN_TRAI_X,0,NORTH_LINK_Z,8.05);
  const roads=[lower,upper];
  const collides=(r:CityRect)=>roads.some(a=>overlap(a,r));
  if([...protectedBounds,...water].some(collides))return;
  const affected=buildings.filter(collides);
  // Only ordinary generated buildings may be released. Never release a site,
  // park, anchored building, authored lot, or a venue.
  if(affected.some(b=>!/^bd-\d+$/.test(b.id)||b.anchor||b.walkable||b.kind==="neighborhood-construction"))return;
  if(pois.some(p=>p.tier==="venue"&&collides({x0:p.x-.5,x1:p.x+.5,z0:p.z-.5,z1:p.z+.5})))return;
  const remove=new Set(affected.map(b=>b.id));
  const links:CityStreet[]=[
    {...ltt,id:LTT_NORTH_STUB,points:[ltt.points[0],[0,NORTH_LINK_Z]]},
    {id:LTT_NORTH_LINK,name:"Lý Thái Tổ · đường vòng Landmark phía bắc",klass:"street",widthM:12.8,points:[[NGUYEN_TRAI_X,NORTH_LINK_Z],[0,NORTH_LINK_Z]]},
    {id:LTT_SOUTH_LINK,name:"Lý Thái Tổ · đường nối bến sông",klass:"street",widthM:12,points:[[NGUYEN_TRAI_X,LTT_WEST_JOIN_Z],[LTT_WEST_JOIN.x,LTT_WEST_JOIN_Z]]},
  ];
  return {
    streets:[...streets.map(s=>s===ltt?{...s,points:[[0,-312] as [number,number],s.points[1]]}:s),...links],
    buildings:buildings.filter(b=>!remove.has(b.id)),
    pois:pois.filter(p=>p.tier==="venue"||!collides({x0:p.x-.05,x1:p.x+.05,z0:p.z-.05,z1:p.z+.05})),
    props:props.filter(p=>!roads.some(r=>p.x>r.x0-2&&p.x<r.x1+2&&p.z>r.z0-2&&p.z<r.z1+2&&overlap(propBounds(p),r))),
  };
}
