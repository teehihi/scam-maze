import type { City, CityBuilding, CityProp, CityRect, CityStreet } from "./cityGen";

export const BUI_THI_XUAN_ID = "st-x-120";
export const BUI_THI_XUAN_WIDTH = 12.8;
export const BUI_THI_XUAN_BANK_WALK = .88;
type Point = [number, number];
type Polygon = readonly Point[];
const BANK_PATH: readonly Point[] = [
  [120, -370], [114.2, -319], [111.65, -309], [111.65, -288],
  [122, -268], [122, -237], [120, -232],
];
const EPS = .001;

type Input = Pick<City, "streets" | "water" | "buildings" | "pois" | "props"> & {
  protectedBounds: readonly CityRect[];
  propBounds: (p: CityProp) => CityRect;
};

const untouched = ([[x0,z0],[x1,z1]]: Point[]) =>
  Math.abs(x0-120)<EPS && Math.abs(x1-120)<EPS && z0 <= -430 && z1 >= 260;

export function isBuiThiXuanBank(street: Pick<CityStreet, "id"|"points">): boolean {
  return street.id === BUI_THI_XUAN_ID && street.points.length === BANK_PATH.length + 2;
}

export function polygonsFor(points: readonly Point[], half: number): Polygon[] {
  const sides = points.slice(1).map((b,i) => {
    const a=points[i],dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
    const nx=-dz/length*half,nz=dx/length*half;
    return [[a[0]+nx,a[1]+nz],[b[0]+nx,b[1]+nz],[b[0]-nx,b[1]-nz],[a[0]-nx,a[1]-nz]] as Point[];
  });
  const wedges = sides.slice(1).flatMap((n,i) => [
    [points[i+1],sides[i][1],n[0]], [points[i+1],sides[i][2],n[3]],
  ]);
  return [...sides,...wedges];
}

/** Exact swept strips at the two corners; a square AABB margin would falsely block the dry S bend. */
export function hitsRect(poly: Polygon,r: CityRect): boolean {
  const box: Polygon=[[r.x0,r.z0],[r.x1,r.z0],[r.x1,r.z1],[r.x0,r.z1]];
  const axes: Point[]=[[1,0],[0,1],...poly.map(([x,z],i) => {
    const [u,v]=poly[(i+1)%poly.length];return [v-z,x-u] as Point;
  })];
  return axes.every(([a,b]) => {
    if(a===0&&b===0)return true;
    const p=poly.map(([x,z])=>a*x+b*z),q=box.map(([x,z])=>a*x+b*z);
    return Math.min(Math.max(...p),Math.max(...q))-Math.max(Math.min(...p),Math.min(...q))>EPS;
  });
}
const immutableBuilding=(b: CityBuilding)=>!/^bd-\d+$/.test(b.id)||b.anchor||b.walkable||b.on==="court";

/** Keep the nominal 12.8 m carriageway through the former wet/clipped sector.
 * Landward envelope is strict: the optional local alignment never moves a
 * native, protected or named site; only intersecting ordinary generated lots
 * and decorations may be released after both sidewalk bands are surveyed. */
export function planBuiThiXuanBank({streets,water,buildings,pois,props,protectedBounds,propBounds}:Input) {
  const bui = streets.find(s=>s.id===BUI_THI_XUAN_ID);
  const canal = water.find(w=>w.id==="thi-nghe");
  if(!bui||bui.klass!=="street"||bui.widthM!==BUI_THI_XUAN_WIDTH||bui.points.length!==2||!untouched(bui.points)
    ||!canal||canal.x0!==120||canal.z0!==-312||canal.z1!==-288)return;
  const envelope=polygonsFor(BANK_PATH,BUI_THI_XUAN_WIDTH/2+BUI_THI_XUAN_BANK_WALK+.01);
  const near=(r:CityRect)=>r.x1>100&&r.x0<132&&r.z1>-372&&r.z0<-230;
  const hits=(r:CityRect)=>near(r)&&envelope.some(p=>hitsRect(p,r));
  // Conservatively keep a nearby backup world unchanged if the survey drifts.
  if([...water,...protectedBounds].some(hits))return;
  const displaced=buildings.filter(hits);
  const associated=new Set(displaced.map(b=>b.poi).filter(Boolean));
  if(displaced.length>26||displaced.some(immutableBuilding)||
    pois.some(p=>p.tier==="venue"&&(associated.has(p.id)||hits({x0:p.x-.5,x1:p.x+.5,z0:p.z-.5,z1:p.z+.5}))))return;
  const released=new Set(displaced.map(b=>b.id));
  const alignment={ ...bui,points:[bui.points[0],...BANK_PATH,bui.points[1]] };
  return {
    streets:streets.map(s=>s===bui?alignment:s),
    buildings:buildings.filter(b=>!released.has(b.id)),
    pois:pois.filter(p=>!associated.has(p.id)),
    props:props.filter(p=>p.x<98||p.x>134||p.z< -374||p.z> -228||!hits(propBounds(p))),
  };
}
