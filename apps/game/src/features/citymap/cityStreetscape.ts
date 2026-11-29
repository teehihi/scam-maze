import type { City, CityRect } from "./cityGen";
import type { Part } from "./cityMesh";
import type { CitySurface } from "./citySurface";
import { CITY_AVENUE_WIDTH, D32_EAST_LINK_ID, D32_PED_CROSSING_X, sidewalkWidthOf } from "./roadSpec";

const boundsAt = (x: number, z: number, r: number): CityRect => ({ x0: x-r, x1:x+r, z0:z-r, z1:z+r });
const overlaps = (a: CityRect, b: CityRect) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;

/** Expansion-only detail. Paint and kerbs are sampled against the visible surface, not a bounding box. */
export function buildCityStreetscape(city: City, surface: CitySurface) {
  const paint: Part[] = [], kerbs: Part[] = [], furniture: Part[] = [], solids: CityRect[] = [];
  const bins: Array<{x:number;z:number;yaw:number;bounds:CityRect}> = [];
  const batterySites: Array<{x:number;z:number;yaw:number}> = [];
  const shadeTrees: Array<{x:number;z:number;scale:number}> = [];
  const existingTrees = city.props.filter((p)=>p.kind==="tree");
  const propClearance = city.props.map((p) => boundsAt(p.x, p.z, p.kind === "moto" || p.kind === "stall" ? 1.8 : 0.85));
  for (const s of surface.segments) {
    const {street, a, ux, uz, length} = s;
    if (street.klass === "bridge" || length < 3) continue;
    const half = street.widthM/2;
    const ry = -Math.atan2(uz, ux);
    const xy = (t: number, d: number) => ({ x: a[0] + ux*t - uz*d, z: a[1] + uz*t + ux*d });
    const has = (t: number, d: number, type: "asphalt" | "sidewalk") => {
      const {x,z} = xy(t,d);
      return surface.onSurface(x,z,type);
    };
    // Cut all through markings on the full mouth of intersecting streets (including alleys).
    const mouths: Array<[number,number]> = [];
    for (const o of surface.segments) {
      if (o.street === street) continue;
      const den = ux*o.uz - uz*o.ux;
      if (Math.abs(den)<0.15) continue;
      const dx = o.a[0]-a[0], dz = o.a[1]-a[1];
      const t = (dx*o.uz-dz*o.ux)/den, u = (dx*uz-dz*ux)/den;
      if (t< -o.street.widthM || t>length+o.street.widthM || u< -half || u>o.length+half) continue;
      const reach = (o.street.widthM/2 + Math.max(3.6, sidewalkWidthOf(o.street)+2)) / Math.abs(den);
      mouths.push([t-reach,t+reach]);
    }
    if (street.id===D32_EAST_LINK_ID) {
      const t=(D32_PED_CROSSING_X-a[0])/ux;
      if(t>0&&t<length)mouths.push([t-3.5,t+3.5]);
    }
    const clear = (t: number, radius: number) => !mouths.some(([lo,hi]) => t+radius>lo && t-radius<hi);
    const piece = (list: Part[], from: number, to: number, d: number, width: number, y: number, height: number, color: string) =>
      list.push({ ...xy((from+to)/2,d), y, sy:height, sx:to-from, sz:width, ry, color });
    function runs(ok: (m: number, radius: number) => boolean, draw: (from:number,to:number)=>void) {
      let begin: number | null = null;
      const flush = (end: number) => { if (begin!==null && end-begin>0.1) draw(begin,end); begin=null; };
      for(let t=0;t<length-0.001;) {
        const next=Math.min(length,t+0.75);
        if(ok((t+next)/2,(next-t)/2)){ if(begin===null) begin=t; }
        else flush(t);
        t=next;
      }
      flush(length);
    }
    const sample = (m: number, r: number, test: (t:number)=>boolean) =>
      [m-r+0.005,m,m+r-0.005].every(test);
    function solidLine(d:number,width:number,color:string) {
      runs((m,r)=>clear(m,r) && sample(m,r,t=>has(t,d-width/2,"asphalt") && has(t,d+width/2,"asphalt")),
        (l,h)=>piece(paint,l,h,d,width,0.011,0.004,color));
    }
    const survey = street.id === D32_EAST_LINK_ID;
    const fourLanes = survey || street.widthM >= CITY_AVENUE_WIDTH-1e-6;
    const dash = (d:number) => {
      for(let m=2.4;m+1.25<length;m+=6) {
        if(clear(m,1.25) && sample(m,1.25,t=>has(t,d-0.07,"asphalt") && has(t,d+0.07,"asphalt")))
          piece(paint,m-1.25,m+1.25,d,0.14,0.012,0.004,"#dedbd0");
      }
    };
    if (street.klass !== "alley") {
      if (fourLanes) {
        for (const side of [-1,1]) {
          solidLine(side*(survey?0.15:0.83),0.12,"#d9b75d");
          dash(side*street.widthM/4);
        }
      } else if(street.widthM >= 6) dash(0);
      for (const side of [-1,1]) solidLine(side*(half-0.34),0.11,"#d9d6c6");
    }
    for (const side of [-1,1]) {
      runs((m,r)=>sample(m,r,t=>has(t,side*(half-0.04),"asphalt") &&
          has(t,side*(half+0.12),"sidewalk") && !has(t,side*(half+0.13),"asphalt")),
        (l,h)=>piece(kerbs,l,h,side*(half+0.08),0.16,0.006,0.164,"#a5a093"));
      const walk = sidewalkWidthOf(street);
      if (walk<1.55) continue;
      if (survey) {
        for (let t=side===1?12:19;t<length-13;t+=18) {
          const candidates=[t,t+2.5,t-2.5,t+5,t-5];
          for (const at of candidates) {
            if(at<7||at>length-11) continue;
            const p=xy(at,side*(half+.92));
            const bed=boundsAt(p.x,p.z,.59);
            if(!clear(at,4.5)||!surface.onSidewalkFootprint(bed)||surface.intersectsReservation(bed)
              ||propClearance.some((r)=>overlaps(r,bed))
              ||shadeTrees.some((tree)=>Math.hypot(tree.x-p.x,tree.z-p.z)<11)
              ||existingTrees.some((tree)=>Math.hypot(tree.x-p.x,tree.z-p.z)<4.8)
              ||city.buildings.some((b)=>!b.walkable&&overlaps(b,bed))) continue;
            shadeTrees.push({...p,scale:1.45+((shadeTrees.length+2)%4)*.13});
            solids.push(boundsAt(p.x,p.z,.24));
            furniture.push({...p,y:.173,sx:1.1,sy:.025,sz:1.1,ry,color:"#4f4232"});
            break;
          }
        }
      }
      for(let t=side===1?15:29;t<length-8;t+=41) {
        const p = xy(t,side*(half+0.34));
        const b = boundsAt(p.x,p.z,0.27);
        if (!clear(t,4) || !surface.onSidewalkFootprint(b) || surface.intersectsReservation(b) ||
          solids.some((other)=>overlaps(other,b)) || bins.some((bin)=>overlaps(bin.bounds,b)) || propClearance.some((other)=>overlaps(other,b)) ||
          city.buildings.some((house)=>!house.walkable && overlaps(house,b))) continue;
        bins.push({...p,yaw:ry,bounds:b});
      }
      if (survey && side===1 && !batterySites.length) {
        for (let t=39;t<length-18;t+=7) {
          const p=xy(t,side*(half+walk-1.14));
          const bed=boundsAt(p.x,p.z,.95);
          if(!clear(t,5)||!surface.onSidewalkFootprint(bed)||surface.intersectsReservation(bed)
            ||propClearance.some((r)=>overlaps(r,bed))||solids.some((r)=>overlaps(r,bed))
            ||bins.some((bin)=>overlaps(bin.bounds,bed))
            ||city.buildings.some((b)=>!b.walkable&&overlaps(b,bed))) continue;
          // The GLB doors face local -Z. Point that face toward the clear,
          // curb-side approach (the opposite direction of the sidewalk normal).
          batterySites.push({ ...p, yaw: Math.atan2(-uz * side, ux * side) });
          break;
        }
      }
    }
  }
  return {paint,kerbs,furniture,solids,shadeTrees,bins,batterySites};
}
