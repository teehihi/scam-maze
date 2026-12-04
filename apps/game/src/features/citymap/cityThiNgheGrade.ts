import type { City, CityRect } from "./cityGen";
import type { CitySurface, SurfacePoint } from "./citySurface";
import { planThiNgheBridgeMedian, THI_NGHE_BRIDGE_ID, THI_NGHE_DECK } from "./cityThiNgheBridge";
import { CURB_HEIGHT } from "../testbus/openworld/simulation/boarding";

export const THI_NGHE_GRADE_CENTER_Z=-300;
export const THI_NGHE_GRADE_RADIUS=15.2;
export const THI_NGHE_GRADE_RISE=.36;
export const THI_NGHE_ASPHALT_BASE=.001;
const DIVISIONS=76; // .4 m sections, <= .16 mm height interpolation error.
const INNER_FLAT=1.4, OUTER_FLAT=8;
const Z0=THI_NGHE_GRADE_CENTER_Z-THI_NGHE_GRADE_RADIUS;
const Z1=THI_NGHE_GRADE_CENTER_Z+THI_NGHE_GRADE_RADIUS;
const cuts=Array.from({length:DIVISIONS+1},(_,i)=>Z0+(Z1-Z0)*i/DIVISIONS);
const EPS=1e-7;

export function thiNgheDeckGrade(z:number) {
  const d=z-THI_NGHE_GRADE_CENTER_Z;
  return Math.abs(d)>=THI_NGHE_GRADE_RADIUS ? 0 :
    THI_NGHE_GRADE_RISE*.5*(1+Math.cos(Math.PI*d/THI_NGHE_GRADE_RADIUS));
}

export function thiNgheDeckSlope(z:number) {
  const d=z-THI_NGHE_GRADE_CENTER_Z;
  return Math.abs(d)>=THI_NGHE_GRADE_RADIUS ? 0 :
    -THI_NGHE_GRADE_RISE*Math.PI/(2*THI_NGHE_GRADE_RADIUS)*Math.sin(Math.PI*d/THI_NGHE_GRADE_RADIUS);
}

export function thiNgheGradeAt(x:number,z:number) {
  return x<THI_NGHE_DECK.x0-EPS||x>THI_NGHE_DECK.x1+EPS?0:thiNgheDeckGrade(z);
}

export function hasThiNgheGrade(city:Pick<City,"streets"|"decks">) {
  const crossing=planThiNgheBridgeMedian(city);
  const bridge=city.streets.find(s=>s.id===THI_NGHE_BRIDGE_ID);
  return !!(crossing&&bridge&&Math.min(...bridge.points.map(p=>p[1]))<Z0&&
    Math.max(...bridge.points.map(p=>p[1]))>Z1);
}

/** Avoid sampling tires for the rest of the city; allow for the longest vehicle's axle
 * still being on the ramp when its root crosses the nominal start/end. */
export function thiNgheVehicleFloor(x:number,z:number):number|undefined {
  if(x<THI_NGHE_DECK.x0||x>THI_NGHE_DECK.x1||z<Z0-6||z>Z1+6)return;
  return thiNgheDeckGrade(z);
}

const smooth=(v:number)=> {
  v=Math.max(0,Math.min(1,v));
  return v*v*(3-2*v);
};

/** Keep this exact to actual paved surfaces, never to the adjacent water/empty ground.
 * The old eastern-city asphalt inherited a curb-height player fallback. On flat outer
 * landings gradually return to that legacy player baseline, instead of a virtual 16 cm step. */
export function thiNgheWalkerFloor(surface:Pick<CitySurface,"onSurface">,x:number,z:number,
  legacy?:number,settleLegacy=true):number|undefined {
  const distance=Math.abs(z-THI_NGHE_GRADE_CENTER_Z);
  const offset=distance-THI_NGHE_GRADE_RADIUS;
  const {x0,x1}=THI_NGHE_DECK;
  if(offset>=OUTER_FLAT||x<x0||x>x1)return;
  if(surface.onSurface(x,z,"sidewalk"))return CURB_HEIGHT+thiNgheDeckGrade(z);
  if(!surface.onSurface(x,z))return;
  const y=THI_NGHE_ASPHALT_BASE+thiNgheDeckGrade(z);
  if(!settleLegacy||offset<=INNER_FLAT)return y;
  const longitudinal=1-smooth((offset-INNER_FLAT)/(OUTER_FLAT-INNER_FLAT));
  const lateral=smooth(Math.min(x-x0,x1-x)/1.6);
  const base=legacy??CURB_HEIGHT;
  return base+(y-base)*longitudinal*lateral;
}

export type ThiNgheSlice={ points:readonly SurfacePoint[]; raised:boolean };

function split<T>(poly:readonly T[], coord:(p:T)=>number,cut:number,mix:(a:T,b:T,t:number)=>T):[T[],T[]]{
  const left:T[]=[],right:T[]=[];
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length];
    const u=coord(a)-cut,v=coord(b)-cut;
    if(u<=EPS)left.push(a);
    if(u>=-EPS)right.push(a);
    if(u < -EPS && v > EPS || u > EPS && v < -EPS){
      const knot=mix(a,b,u/(u-v));
      left.push(knot);right.push(knot);
    }
  }
  return [left,right];
}

/** Slice only geometry crossing this exact ramp; other tile polygons keep their original vertices. */
export function cutThiNgheStrips<T>(poly:readonly T[],zAt:(p:T)=>number,mix:(a:T,b:T,t:number)=>T):T[][] {
  const zs=poly.map(zAt),lo=Math.min(...zs),hi=Math.max(...zs);
  if(hi<Z0||lo>Z1||hi-lo<EPS)return [poly.slice()];
  let rest=poly.slice();
  const out:T[][]=[];
  for(const z of cuts){
    if(z<=lo+EPS||z>=hi-EPS)continue;
    const [prev,next]=split(rest,zAt,z,mix);
    if(prev.length>=3)out.push(prev);
    rest=next;
  }
  if(rest.length>=3)out.push(rest);
  return out;
}

export function splitThiNghePavement(poly:readonly SurfacePoint[]):ThiNgheSlice[]|undefined {
  const {x0,x1}=THI_NGHE_DECK;
  // Reject cold city tiles without arrays, splitting or closures.
  if(poly.every(p=>p[0]<x0)||poly.every(p=>p[0]>x1)||poly.every(p=>p[1]<=Z0)||poly.every(p=>p[1]>=Z1))return;
  const mix=(a:SurfacePoint,b:SurfacePoint,t:number):SurfacePoint=>
    [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
  const [west,inner]=split(poly,p=>p[0],x0,mix);
  const [middle,east]=split(inner,p=>p[0],x1,mix);
  return [
    ...[west,east].filter(p=>p.length>=3).map(points=>({points,raised:false})),
    ...cutThiNgheStrips(middle,p=>p[1],mix).filter(p=>p.length>=3).map(points=>({points,raised:true})),
  ];
}

export function hitsThiNgheGrade({x0,x1,z0,z1}:CityRect) {
  return z0<Z1&&z1>Z0&&x0<THI_NGHE_DECK.x1&&x1>THI_NGHE_DECK.x0;
}
