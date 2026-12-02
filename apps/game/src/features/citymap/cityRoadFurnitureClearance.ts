import type { City, CityProp, CityRect } from "./cityGen";
import type { CitySurface, SurfacePoint } from "./citySurface";
import { sidewalkWidthOf } from "./roadSpec";

type XY = { x: number; z: number };
type Segment = CitySurface["segments"][number];
const CELL = 32;
const EPS = .001;
export const boundsAt = (x:number,z:number,r:number):CityRect=>({x0:x-r,x1:x+r,z0:z-r,z1:z+r});
export const overlaps = (a:CityRect,b:CityRect) =>
  Math.min(a.x1,b.x1)-Math.max(a.x0,b.x0)>EPS && Math.min(a.z1,b.z1)-Math.max(a.z0,b.z0)>EPS;

export function makeClearanceIndex<T extends CityRect>(initial:readonly T[]=[]){
  const cells=new Map<string,T[]>();
  function visit(bounds:CityRect,fn:(key:string)=>boolean) {
    for(let x=Math.floor(bounds.x0/CELL);x<=Math.floor(bounds.x1/CELL);x++)
      for(let z=Math.floor(bounds.z0/CELL);z<=Math.floor(bounds.z1/CELL);z++)
        if(fn(`${x}:${z}`))return true;
    return false;
  }
  const add=(rect:T)=>{visit(rect,key=>{
    const bucket=cells.get(key);
    if(bucket)bucket.push(rect); else cells.set(key,[rect]);
    return false;
  });};
  for(const rect of initial)add(rect);
  const query=(bounds:CityRect)=>{
    const found=new Set<T>();
    visit(bounds,key=>{
      for(const r of cells.get(key)??[])if(overlaps(bounds,r))found.add(r);
      return false;
    });
    return [...found];
  };
  const hits=(bounds:CityRect,test?:(candidate:T)=>boolean)=>visit(bounds,key=>
    (cells.get(key)??[]).some(r=>overlaps(bounds,r)&&(!test||test(r))));
  const at=(x:number,z:number)=>(cells.get(`${Math.floor(x/CELL)}:${Math.floor(z/CELL)}`)??[])
    .filter(r=>x>=r.x0-EPS&&x<=r.x1+EPS&&z>=r.z0-EPS&&z<=r.z1+EPS);
  return {add,query,hits,at};
}

const fitBounds=(points:readonly SurfacePoint[]):CityRect=>{
  const xs=points.map(p=>p[0]),zs=points.map(p=>p[1]);
  return {x0:Math.min(...xs),x1:Math.max(...xs),z0:Math.min(...zs),z1:Math.max(...zs)};
};

const segmentBounds=(s:Segment,padding:number):CityRect=>({
  x0:Math.min(s.a[0],s.b[0])-padding,x1:Math.max(s.a[0],s.b[0])+padding,
  z0:Math.min(s.a[1],s.b[1])-padding,z1:Math.max(s.a[1],s.b[1])+padding,
});

/** Junction work is spatially bounded by the same road segments used for asphalt. */
export function makeRoadMouthIndex(segments:readonly Segment[]){
  const index=makeClearanceIndex(segments.map(s=>({
    ...segmentBounds(s,s.street.widthM/2+Math.max(3.6,sidewalkWidthOf(s.street)+2)),s,
  })));
  return {
    cuts(s:Segment, extra?:(other:Segment)=>number):Array<[number,number]> {
      const {street,a,ux,uz,length}=s;
      const half=street.widthM*.5;
      const cuts:Array<[number,number]>=[];
      for(const {s:o} of index.query(segmentBounds(s,half))) {
        if(o.street===street)continue;
        const den=ux*o.uz-uz*o.ux;
        if(Math.abs(den)<.15)continue;
        const dx=o.a[0]-a[0],dz=o.a[1]-a[1];
        const t=(dx*o.uz-dz*o.ux)/den,u=(dx*uz-dz*ux)/den;
        if(t < -o.street.widthM || t > length+o.street.widthM || u < -half || u > o.length+half)continue;
        const reach=(o.street.widthM*.5+(extra?.(o)??Math.max(3.6,sidewalkWidthOf(o.street)+2)))/Math.abs(den);
        cuts.push([t-reach,t+reach]);
      }
      return cuts;
    },
  };
}

export type StreetCrossingGeometry={a:XY;b:XY;halfWidth:number};
export interface CrossingLanding extends CityRect {
  readonly endpoint:XY;
  readonly edge:XY;
  readonly ux:number;
  readonly uz:number;
  readonly depth:number;
  readonly halfWidth:number;
  readonly polygon:SurfacePoint[];
}
const rectCorners=(r:CityRect):SurfacePoint[]=>[[r.x0,r.z0],[r.x1,r.z0],[r.x1,r.z1],[r.x0,r.z1]];
const strip=(a:XY,b:XY,halfWidth:number):SurfacePoint[]=>{
  const len=Math.hypot(b.x-a.x,b.z-a.z),nx=-(b.z-a.z)*halfWidth/len,nz=(b.x-a.x)*halfWidth/len;
  return [[a.x+nx,a.z+nz],[a.x-nx,a.z-nz],[b.x-nx,b.z-nz],[b.x+nx,b.z+nz]];
};
const cross=(a:SurfacePoint,b:SurfacePoint,p:SurfacePoint)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
function clipHalfPlane(poly:readonly SurfacePoint[],a:SurfacePoint,b:SurfacePoint,inside=true) {
  const result:SurfacePoint[]=[];
  const side=(p:SurfacePoint)=>(inside?1:-1)*cross(a,b,p);
  for(let i=0;i<poly.length;i++){
    const p=poly[i],q=poly[(i+1)%poly.length],s=side(p),t=side(q);
    if(s>=0)result.push(p);
    if((s<0)!==(t<0)){
      const d=s/(s-t);
      result.push([p[0]+(q[0]-p[0])*d,p[1]+(q[1]-p[1])*d]);
    }
  }
  return result;
}
const polygonArea=(poly:readonly SurfacePoint[])=>Math.abs(poly.reduce((sum,[x,z],i)=>
  sum+x*poly[(i+1)%poly.length][1]-z*poly[(i+1)%poly.length][0],0))*.5;
const clipInside=(p:readonly SurfacePoint[],q:readonly SurfacePoint[])=>
  q.reduce((poly,a,i)=>clipHalfPlane(poly,a,q[(i+1)%q.length]),[...p]);
const polyContains=(polygon:readonly SurfacePoint[],x:number,z:number)=>
  polygon.every((p,i)=>cross(p,polygon[(i+1)%polygon.length],[x,z])>=-EPS);
const polyHitsRect=(polygon:SurfacePoint[],r:CityRect)=>polygonArea(clipInside(rectCorners(r),polygon))>EPS;

// Join the actual painted asphalt edge to the pedestrian endpoint, not a nominal road width.
export function planCrossingLandings(crossings:readonly StreetCrossingGeometry[],surface:Pick<CitySurface,"onSurface">){
  const landings:CrossingLanding[]=[];
  const corridors:Array<CityRect & {polygon:SurfacePoint[]}>=[];
  for(const c of crossings){
    const span=Math.hypot(c.a.x-c.b.x,c.a.z-c.b.z);
    const mid={x:(c.a.x+c.b.x)*.5,z:(c.a.z+c.b.z)*.5};
    if(span<1||c.halfWidth<.2||!surface.onSurface(mid.x,mid.z,"asphalt"))continue;
    const sides:CrossingLanding[]=[];
    for(const [from,to] of [[c.a,c.b],[c.b,c.a]] as const){
      const ux=(from.x-to.x)/span,uz=(from.z-to.z)/span; // Out of the road.
      if(!surface.onSurface(from.x,from.z,"sidewalk"))break;
      const onRoad=(d:number)=>surface.onSurface(from.x-ux*d,from.z-uz*d,"asphalt");
      let road=0;
      while(road<Math.min(span/2,6.0)&&!onRoad(road))road+=.1;
      if(!onRoad(road)||road<.05)break;
      let lo=road-.1,hi=road;
      for(let i=0;i<8;i++){const test=(lo+hi)/2;if(onRoad(test))hi=test;else lo=test;}
      const edge={x:from.x-ux*hi,z:from.z-uz*hi};
      // Landings reserve the ramp, both small shoulders and the path back into the sidewalk.
      const endpoint={x:from.x+ux*.45,z:from.z+uz*.45};
      const halfWidth=c.halfWidth+.16;
      const polygon=strip(edge,endpoint,halfWidth);
      sides.push({...fitBounds(polygon),endpoint,edge,ux,uz,depth:hi+.45,halfWidth,polygon});
    }
    // Do not create a ramp to nowhere, or cut an island for an unusable crossing.
    if(sides.length!==2)continue;
    landings.push(...sides);
    const polygon=strip(sides[0].endpoint,sides[1].endpoint,c.halfWidth+.27);
    corridors.push({...fitBounds(polygon),polygon});
  }
  const index=makeClearanceIndex(landings);
  const roadIndex=makeClearanceIndex(corridors);
  return {
    landings,
    onCrossing:(x:number,z:number)=>roadIndex.at(x,z).some(c=>polyContains(c.polygon,x,z)),
    rampAt(x:number,z:number){
      for(const landing of index.at(x,z)){
        if(!polyContains(landing.polygon,x,z))continue;
        return landingLevel(landing,x,z);
      }
      return undefined;
    },
    hitsLanding:(bounds:CityRect)=>index.hits(bounds,l=>polyHitsRect(l.polygon,bounds)),
    hitsCrossing:(bounds:CityRect)=>roadIndex.hits(bounds,l=>polyHitsRect(l.polygon,bounds)),
    crossingCuts(a:XY,ux:number,uz:number,length:number){
      // Intersections of the segment line and an oriented strip. Unlike a projected AABB,
      // the Liang-Barsky interval below keeps diagonally neighboring medians intact.
      const b={x:a.x+ux*length,z:a.z+uz*length};
      const cuts:Array<[number,number]>=[];
      for(const c of roadIndex.query({
        x0:Math.min(a.x,b.x)-.7,x1:Math.max(a.x,b.x)+.7,
        z0:Math.min(a.z,b.z)-.7,z1:Math.max(a.z,b.z)+.7,
      })){
        let lo=0,hi=length;
        for(let i=0;i<c.polygon.length;i++){
          const p=c.polygon[i],q=c.polygon[(i+1)%c.polygon.length];
          // Extra 0.6 m supports the island's full width even at an oblique crossing.
          const start=cross(p,q,[a.x,a.z])+.6*Math.hypot(q[0]-p[0],q[1]-p[1]);
          const step=cross(p,q,[a.x+ux,a.z+uz])-cross(p,q,[a.x,a.z]);
          if(Math.abs(step)<1e-8){if(start<0)lo=Infinity;continue;}
          const at=-start/step;
          if(step>0)lo=Math.max(lo,at);else hi=Math.min(hi,at);
        }
        if(hi-lo>EPS)cuts.push([lo,hi]);
      }
      return cuts;
    },
    splitSidewalk(poly:readonly SurfacePoint[]){
      let flat:SurfacePoint[][]=[[...poly]];
      const ramps:Array<{poly:SurfacePoint[];landing:CrossingLanding}>=[];
      for(const landing of index.query(fitBounds(poly))){
        const next:SurfacePoint[][]=[];
        for(const piece of flat){
          const inside=clipInside(piece,landing.polygon);
          if(polygonArea(inside)<EPS){next.push(piece);continue;}
          let rest=piece;
          for(let i=0;i<landing.polygon.length;i++){
            const a=landing.polygon[i],b=landing.polygon[(i+1)%landing.polygon.length];
            const outside=clipHalfPlane(rest,a,b,false);
            if(polygonArea(outside)>EPS)next.push(outside);
            rest=clipHalfPlane(rest,a,b);
          }
          ramps.push({poly:inside,landing});
        }
        flat=next;
      }
      return {flat,ramps};
    },
  };
}
export type StreetCrossingClearance=ReturnType<typeof planCrossingLandings>;

/** Progress from asphalt flush edge (0) to the full pavement height (1). */
export function landingLevel(landing:CrossingLanding,x:number,z:number) {
  const along=((x-landing.edge.x)*landing.ux+(z-landing.edge.z)*landing.uz)/landing.depth;
  return Math.max(0,Math.min(along,1));
}


const PROP_DIMENSIONS = {
  tree:[.50,.50],lamp:[.4,.4],bin:[.65,.65],moto:[.8,1.9],stall:[1.8,1.5],
  sign:[.75,.25],cone:[.35,.35],hoarding:[3,.24],tank:[1.4,1.4],clothes:[1.6,.54],shrine:[.9,.9],
} as const;

export function orientedFurnitureBounds(x:number,z:number,yaw:number,width:number,depth:number):CityRect {
  const c=Math.abs(Math.cos(yaw)),s=Math.abs(Math.sin(yaw));
  const dx=(c*width+s*depth)*.5,dz=(s*width+c*depth)*.5;
  return {x0:x-dx,x1:x+dx,z0:z-dz,z1:z+dz};
}

export function generatedPropFootprint(p:CityProp):CityRect {
  const [width,depth]=PROP_DIMENSIONS[p.kind];
  return orientedFurnitureBounds(p.x,p.z,p.rot,width,depth);
}

/** Geometry is baked and centred by streetFurniture; use that post-load size, not an advertised GLB size. */
export function fitFurnitureFootprint(size:{x:number;z:number},width:number,depth:number,maxScale=1) {
  if(!Number.isFinite(size.x)||!Number.isFinite(size.z)||size.x<=0||size.z<=0)return null;
  return Math.min(maxScale,width/size.x,depth/size.z);
}

export function fitGeneratedPropModel(p:CityProp,size:{x:number;z:number}) {
  const [width,depth]=PROP_DIMENSIONS[p.kind];
  return fitFurnitureFootprint(size,width,depth);
}

export function allowedGeneratedProp(p:CityProp,surface:CitySurface,crossings?:StreetCrossingClearance){
  const foot=generatedPropFootprint(p);
  if(surface.intersectsReservation(foot)||crossings?.hitsLanding(p.kind==="tree"?boundsAt(p.x,p.z,1.2):foot))return false;
  // A courtyard/frontage property doesn't have to be on the public sidewalk, but
  // a kerb-side placement must rest on pavement that actually survived clipping.
  return !p.streetId||surface.onSidewalkFootprint(foot);
}

function nearestOwnedSegment(p:CityProp,candidates:readonly Segment[]){
  let best:{s:Segment;side:number;distance:number;d:number}|undefined;
  for(const s of candidates){
    const dx=p.x-s.a[0],dz=p.z-s.a[1];
    const t=dx*s.ux+dz*s.uz;
    const d=dz*s.ux-dx*s.uz;
    const distance=Math.hypot(t-Math.max(0,Math.min(s.length,t)),d);
    if(!best||distance<best.distance)best={s,side:Math.sign(d)||1,distance,d};
  }
  return best;
}

/** A road-local +Z normal pointing away from the carriageway and into the sidewalk. */
export const sidewalkFacingYaw=(ux:number,uz:number,side:number)=>Math.atan2(-uz*side,ux*side);

export type TreeCrownClearance=Readonly<{halfWidthX:number;halfWidthZ:number}>;
export type PlannedCityProp=CityProp & { treeCrown?:TreeCrownClearance };
// Full layered leaf cards (including maximum jitter/wind) extend roughly 3.4 m at base scale.
export const GENERATED_TREE_CROWN_RADIUS_M=3.4;
const maxTreeRadius=GENERATED_TREE_CROWN_RADIUS_M*1.12;
const treeWidths=[maxTreeRadius,3.1,2.5,2.0,1.55,1.18,.88];
const crownPairs=treeWidths.flatMap(halfWidthX=>treeWidths.map(halfWidthZ=>({halfWidthX,halfWidthZ})))
  .sort((a,b)=>b.halfWidthX*b.halfWidthZ-a.halfWidthX*a.halfWidthZ);

export function planGeneratedProps(city:Pick<City,"buildings"|"props"|"water">,surface:CitySurface,options:{
  crossings?:StreetCrossingClearance;
  protectedSolids?:readonly CityRect[];
}={}){
  const byStreet=new Map<string,Segment[]>();
  for(const s of surface.segments){
    const list=byStreet.get(s.street.id);
    if(list)list.push(s);else byStreet.set(s.street.id,[s]);
  }
  const obstacles=makeClearanceIndex([...city.buildings.filter(b=>!b.walkable),...(options.protectedSolids??[]),...city.water]);
  const occupied=makeClearanceIndex<CityRect>();
  const accepted:PlannedCityProp[]=[];
  const expand=(r:CityRect,n:number)=>({x0:r.x0-n,x1:r.x1+n,z0:r.z0-n,z1:r.z1+n});
  for(const prop of city.props){
    const owned=prop.streetId?nearestOwnedSegment(prop,byStreet.get(prop.streetId)??[]):undefined;
    if(prop.streetId&&!owned)continue;
    let rot=prop.rot;
    if(owned){
      const {s,side,d}=owned;
      const walkYaw=sidewalkFacingYaw(s.ux,s.uz,side);
      if(prop.kind==="lamp") rot=walkYaw+Math.PI;
      // Preserve the bike's forward/reverse identity while making its long model axis parallel to the curb.
      if(prop.kind==="moto"){
        const tangent=Math.atan2(s.ux,s.uz);
        rot=tangent+(Math.cos(prop.rot-tangent)<0?Math.PI:0);
      }
      if(prop.kind==="bin"||prop.kind==="stall"||prop.kind==="clothes"){
        // Front toward the accessible half of the pavement, not into the neighbouring facade.
        const deep=Math.abs(d)>s.street.widthM*.5+sidewalkWidthOf(s.street)*.5;
        rot=walkYaw+(deep?Math.PI:0);
      }
    }
    const p=rot===prop.rot?prop:{...prop,rot};
    const foot=generatedPropFootprint(p);
    // Reject cheap spatial-index hits before clipping against surface polygons.
    if(obstacles.hits(expand(foot,.12))||occupied.hits(expand(foot,.09))||!allowedGeneratedProp(p,surface,options.crossings))continue;
    let treeCrown:TreeCrownClearance|undefined;
    if(p.kind==="tree"){
      // Preserve height and the greenery along tight blocks: fit the crown and its
      // branches in X/Z to a free envelope. Keep any natural overhang toward the street.
      const walls=obstacles.query(boundsAt(p.x,p.z,maxTreeRadius))
        .filter(r=>!("heightM" in r)||Number(r.heightM)>2.1);
      for(const pair of crownPairs){
        const x0=p.x-pair.halfWidthX,x1=p.x+pair.halfWidthX,z0=p.z-pair.halfWidthZ,z1=p.z+pair.halfWidthZ;
        // Same EPS overlap test as makeClearanceIndex. Do not allocate a new
        // candidate rectangle/callback for each nearby wall and width pair.
        let blocked=false;
        for(const wall of walls){
          if(Math.min(x1,wall.x1)-Math.max(x0,wall.x0)>EPS&&Math.min(z1,wall.z1)-Math.max(z0,wall.z0)>EPS){
            blocked=true;break;
          }
        }
        if(!blocked){treeCrown=pair;break;}
      }
      if(!treeCrown)continue;
    }
    if(p.kind==="lamp"){
      const dx=Math.sin(rot),dz=Math.cos(rot),hx=p.x+dx*2.1,hz=p.z+dz*2.1;
      // Check the *finished* surface, so a head cannot shine toward an orphaned road strip.
      const arm=orientedFurnitureBounds(p.x+dx*1.05,p.z+dz*1.05,rot,.66,2.55);
      if(!surface.onSurface(hx,hz,"asphalt")||
        obstacles.hits(arm,r=>!("heightM" in r)||Number(r.heightM)>=7.5))continue;
    }
    occupied.add(foot);
    accepted.push(treeCrown?{...p,treeCrown}:p);
  }
  return accepted;
}
