import type { CityRect, CityStreet } from "./cityGen";
import { CITY_STREET_SURFACE_CAP_M, sidewalkWidthOf } from "./roadSpec";

type Span = { lo:number; hi:number };
type Axis = { vertical:boolean; at:number; lo:number; hi:number; flipped:boolean };
const EPS=.001;

function axisOf(street:CityStreet):Axis|undefined {
  if(street.points.length!==2)return;
  const [[x,z],[bx,bz]]=street.points;
  if(Math.abs(x-bx)<EPS && Math.abs(z-bz)>EPS)
    return {vertical:true,at:x,lo:Math.min(z,bz),hi:Math.max(z,bz),flipped:z>bz};
  if(Math.abs(z-bz)<EPS && Math.abs(x-bx)>EPS)
    return {vertical:false,at:z,lo:Math.min(x,bx),hi:Math.max(x,bx),flipped:x>bx};
}
function cuts(axis:Axis,half:number,rects:readonly CityRect[],padding=0):Span[]{
  return rects.flatMap(r=>{
    const [side0,side1,from,to]=axis.vertical?[r.x0,r.x1,r.z0,r.z1]:[r.z0,r.z1,r.x0,r.x1];
    if(side1<=axis.at-half+EPS || side0>=axis.at+half-EPS)return [];
    const lo=Math.max(axis.lo,from-padding),hi=Math.min(axis.hi,to+padding);
    return hi-lo>EPS?[{lo,hi}]:[];
  }).sort((a,b)=>a.lo-b.lo);
}

function complement(axis:Axis,blocked:readonly Span[]):Span[]{
  const out:Span[]=[];
  let cursor=axis.lo;
  for (const cut of blocked) {
    if(cut.lo>cursor+EPS)out.push({lo:cursor,hi:cut.lo});
    cursor=Math.max(cursor,cut.hi);
  }
  if(cursor<axis.hi-EPS)out.push({lo:cursor,hi:axis.hi});
  return out;
}

/**
 * Retire invalid generated spans without regenerating previously placed,
 * potentially story-visible lots. Do not read names as IDs or assume a
 * reservation is a building. Only real solid intersections activate pruning;
 * an authored reserve is then used to bound the surviving road pieces.
 */
export function retireBlockedRoadSpans(streets:readonly CityStreet[],options:{
  physicalSolids:readonly CityRect[];
  authoredBounds:readonly CityRect[];
  protectedIds:ReadonlySet<string>;
}){
  const considered=new Map<string,{ street:CityStreet; axis:Axis; remaining:Span[] }>();
  for(const street of streets){
    const generatedLocalAlley = street.klass === "alley" && Boolean(street.insideBlock) && /^hem-[hv]-/.test(street.id);
    const generatedOrdinaryRoad = /^st-[xz]-/.test(street.id) &&
      street.klass !== "bridge" && street.klass !== "alley" && !street.insideBlock;
    if ((!generatedLocalAlley && !generatedOrdinaryRoad) || options.protectedIds.has(street.id)) continue;
    const axis=axisOf(street);
    if(!axis)continue;
    if(!cuts(axis,street.widthM/2,options.physicalSolids).length)continue;
    const walk=sidewalkWidthOf(street);
    const exclusions=cuts(axis,street.widthM/2+walk,[...options.physicalSolids,...options.authoredBounds],walk+CITY_STREET_SURFACE_CAP_M+.35);
    considered.set(street.id,{street,axis,remaining:complement(axis,exclusions)});
  }
  // A surviving piece must join a real perpendicular non-affected public road;
  // an alley or another rejected strip would not justify keeping an orphan.
  const neighbors=streets.flatMap(st=>{
    if(considered.has(st.id)||st.klass==="alley"||st.klass==="bridge"||st.insideBlock)return [];
    const axis=axisOf(st);
    return axis?[axis]:[];
  });
  const replacements=new Map<string,CityStreet[]>();
  const report:{streetId:string; name:string; removedM:number; kept:number}[]=[];
  for(const [id,{street,axis,remaining}] of considered){
    const walk=sidewalkWidthOf(street);
    const minUsableLength = street.klass === "alley" ? Math.max(10, 2 * street.widthM + walk) : Math.max(24, 2 * street.widthM + walk);
    const survivors=remaining.filter(({lo,hi})=>hi-lo>=minUsableLength&&neighbors.some(n=>{
      return n.vertical!==axis.vertical && n.at>=lo-EPS && n.at<=hi+EPS &&
        axis.at>=n.lo-EPS && axis.at<=n.hi+EPS &&
        !options.authoredBounds.some(r=>{
          const x=axis.vertical?axis.at:n.at,z=axis.vertical?n.at:axis.at;
          return x>r.x0&&x<r.x1&&z>r.z0&&z<r.z1;
        });
    }));
    const parts=(axis.flipped?survivors.toReversed():survivors).map(({lo,hi},index):CityStreet=>{
      const head=axis.flipped?hi:lo,tail=axis.flipped?lo:hi;
      const p=(v:number):[number,number]=>axis.vertical?[axis.at,v]:[v,axis.at];
      const naturalHead=axis.flipped?axis.hi:axis.lo,naturalTail=axis.flipped?axis.lo:axis.hi;
      return {...street,id:index===0?id:`${id}-clear-${index+1}`,points:[p(head),p(tail)],
        pavedTermini:[...(Math.abs(head-naturalHead)>EPS?["start" as const]:[]),...(Math.abs(tail-naturalTail)>EPS?["end" as const]:[])]};
    });
    replacements.set(id,parts);
    report.push({streetId:id,name:street.name,removedM:Math.round((axis.hi-axis.lo-survivors.reduce((sum,v)=>sum+v.hi-v.lo,0))*10)/10,kept:parts.length});
  }
  const remapProp=(streetId:string|undefined,x:number,z:number)=>{
    if(!streetId||!replacements.has(streetId))return streetId;
    const axis=considered.get(streetId)!.axis,v=axis.vertical?z:x;
    return replacements.get(streetId)!.find(part=>{
      const a=axisOf(part)!;
      return v>a.lo+1.65&&v<a.hi-1.65;
    })?.id;
  };
  return {streets:streets.flatMap(street=>replacements.get(street.id)??[street]),report,remapProp};
}
