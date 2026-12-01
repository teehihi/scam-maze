import * as T from "three";
import type { CityRect } from "./cityGen";

export type PoolPoint=readonly [x:number,z:number];
export type PoolBasin=CityRect & {radius:number;points?:readonly PoolPoint[]};
type Cubic=readonly [PoolPoint,PoolPoint,PoolPoint];

function basin(points:readonly PoolPoint[]):PoolBasin{
  const xs=points.map(p=>p[0]),zs=points.map(p=>p[1]);
  return {x0:Math.min(...xs),x1:Math.max(...xs),z0:Math.min(...zs),z1:Math.max(...zs),radius:0,points};
}

/** Authored banks with metre-scale controls; one contour drives the water, stone and collision. */
export function sculptPool(start:PoolPoint,curves:readonly Cubic[]):PoolBasin{
  const points:PoolPoint[]=[start];
  let a=start;
  for(const [b,c,d] of curves){
    const n=Math.max(6,Math.ceil((Math.hypot(a[0]-b[0],a[1]-b[1])+Math.hypot(b[0]-c[0],b[1]-c[1])
      +Math.hypot(c[0]-d[0],c[1]-d[1]))/.47));
    for(let i=1;i<=n;i++){
      const t=i/n,u=1-t;
      points.push([u**3*a[0]+3*u*u*t*b[0]+3*u*t*t*c[0]+t**3*d[0],
        u**3*a[1]+3*u*u*t*b[1]+3*u*t*t*c[1]+t**3*d[1]]);
    }
    a=d;
  }
  points.pop();
  return basin(points);
}
export function growPoolOutline(r:PoolBasin, offset:number):PoolBasin {
  if(!r.points) return {x0:r.x0-offset,x1:r.x1+offset,z0:r.z0-offset,z1:r.z1+offset,radius:Math.max(0,r.radius+offset)};
  const poly=r.points,n=poly.length;
  const winding=Math.sign(poly.reduce((sum,[x,z],i)=>{
    const b=poly[(i+1)%n];return sum+x*b[1]-b[0]*z;
  },0))||1;
  const normal=(a:PoolPoint,b:PoolPoint)=>{
    const dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz)||1;
    return [winding*dz/l,-winding*dx/l] as const;
  };
  return basin(poly.map((p,i)=>{
    const a=normal(poly[(i+n-1)%n],p),b=normal(p,poly[(i+1)%n]);
    const factor=offset/Math.max(.60,1+a[0]*b[0]+a[1]*b[1]);
    return [p[0]+(a[0]+b[0])*factor,p[1]+(a[1]+b[1])*factor];
  }));
}

// Shape-space y maps to negative world z when laid flat.
export function tracePoolOutline<P extends T.Path>(path:P,r:PoolBasin):P {
  if(r.points){
    r.points.forEach(([x,z],i)=>i?path.lineTo(x,-z):path.moveTo(x,-z));
    path.closePath();return path;
  }
  const {x0:a,x1:b,radius:t}=r, c=-r.z1,d=-r.z0;
  path.moveTo(a+t,c);
  path.lineTo(b-t,c); if(t)path.absarc(b-t,c+t,t,-Math.PI/2,0,false);
  path.lineTo(b,d-t); if(t)path.absarc(b-t,d-t,t,0,Math.PI/2,false);
  path.lineTo(a+t,d); if(t)path.absarc(a+t,d-t,t,Math.PI/2,Math.PI,false);
  path.lineTo(a,c+t); if(t)path.absarc(a+t,c+t,t,Math.PI,Math.PI*1.5,false);
  path.closePath();
  return path;
}
export function poolOutlineShape(r:PoolBasin,holes:readonly PoolBasin[]=[]){
  const shape=tracePoolOutline(new T.Shape(),r);
  for(const h of holes)shape.holes.push(tracePoolOutline(new T.Path(),h));
  return shape;
}
export function poolOutlineRing(outer:PoolBasin,inner:PoolBasin) {
  const shape=poolOutlineShape(outer);
  shape.holes.push(tracePoolOutline(new T.Path(),inner));
  return shape;
}
export function poolGroundGeometry(shape:T.Shape, meters=1) {
  const g=new T.ShapeGeometry(shape,8).rotateX(-Math.PI/2);
  if(meters!==1){
    const uv=g.getAttribute("uv");
    for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)/meters,uv.getY(i)/meters);
  }
  return g;
}

export function poolSpanAt(r:PoolBasin,z:number):[number,number]{
  const zz=T.MathUtils.clamp(z,r.z0+.00001,r.z1-.00001);
  if(!r.points){
    const k=Math.min(zz-r.z0,r.z1-zz),radius=r.radius;
    const inset=k>=radius?0:radius-Math.sqrt(Math.max(0,radius*radius-(radius-k)**2));
    return [r.x0+inset,r.x1-inset];
  }
  const hits:number[]=[];
  for(const [i,a] of r.points.entries()){
    const b=r.points[(i+1)%r.points.length];
    if((a[1]>zz)===(b[1]>zz))continue;
    hits.push(a[0]+(b[0]-a[0])*(zz-a[1])/(b[1]-a[1]));
  }
  return hits.length?[Math.min(...hits),Math.max(...hits)]:[r.x0,r.x1];
}
export function roundPoolPlanter(x:number,z:number,radius:number):PoolBasin{
  return basin(Array.from({length:40},(_,i)=>{
    const t=i*Math.PI/20;
    return [x+Math.cos(t)*radius,z+Math.sin(t)*radius];
  }));
}

/** Conservative strips bounded by actual curved banks for the existing rectangle solids. */
export function poolBankSolidStrips(r:PoolBasin):CityRect[] {
  if(!r.points&&!r.radius)return [{x0:r.x0,x1:r.x1,z0:r.z0,z1:r.z1}];
  const slices=Math.ceil((r.z1-r.z0)/.62),step=(r.z1-r.z0)/slices;
  return Array.from({length:slices},(_,i)=>{
    const z0=r.z0+i*step,z1=z0+step;
    const samples=[poolSpanAt(r,z0),poolSpanAt(r,(z0+z1)*.5),poolSpanAt(r,z1)];
    for(const [x,z] of r.points??[])if(z>z0&&z<z1)samples.push([x,x]);
    return {x0:Math.min(...samples.map(p=>p[0])),x1:Math.max(...samples.map(p=>p[1])),z0,z1};
  });
}

/** Pull the outer west bank in at the shallow entry so the stair grows out of
 * the paving, rather than occupying a long bridge over the deep-water seam. */
export function poolEntryBank(main:PoolBasin,shallow:PoolBasin,z:number){
  if(!main.points)return main;
  const middleX=(main.x0+main.x1)*.5;
  return basin(main.points.map(([x,at])=>{
    const blend=1-T.MathUtils.smoothstep(Math.abs(at-z),.83,2.65);
    if(x>middleX||blend<=0)return [x,at];
    const gap=poolSpanAt(shallow,at)[0]-x-.29;
    return [x+blend*Math.max(0,gap),at];
  }));
}

/** Outline of a coping band with a joint in the west bank, rather than a slab over a closed rim. */
export function poolWestOpenRing(outer:PoolBasin,inner:PoolBasin,minZ:number,maxZ:number){
  const longBank=(r:PoolBasin)=>{
    const points=r.points;
    if(!points)throw Error("A west opening requires an authored pool contour.");
    const westCut=(at:number)=>{
      const hits=points.flatMap(([x,z],i)=>{
        const [nextX,nextZ]=points[(i+1)%points.length];
        if((z>at)===(nextZ>at))return [];
        return [{i,x:T.MathUtils.lerp(x,nextX,(at-z)/(nextZ-z)),descending:nextZ<z}];
      });
      return hits.reduce((a,b)=>a.x<b.x?a:b);
    };
    const lo=westCut(minZ),hi=westCut(maxZ);
    const start=lo.descending?lo:hi,end=lo.descending?hi:lo;
    const bank:PoolPoint[]=[[start.x,lo.descending?minZ:maxZ]];
    for(let i=(start.i+1)%points.length;i!==(end.i+1)%points.length;i=(i+1)%points.length)bank.push(points[i]);
    bank.push([end.x,lo.descending?maxZ:minZ]);
    return bank;
  };
  const path=new T.Shape();
  [...longBank(outer),...longBank(inner).reverse()].forEach(([x,z],i)=>i?path.lineTo(x,-z):path.moveTo(x,-z));
  path.closePath();
  return path;
}

export type PoolEntryStairPlan={
  z:number;halfWidth:number;bow:number;
  treads:readonly {edge:number;y:number}[];
};

export function poolEntryStairs(main:PoolBasin,kids:PoolBasin,plan:PoolEntryStairPlan){
  const positions:number[]=[],uvs:number[]=[],stone:number[]=[],nosing:number[]=[];
  const across=20;
  const mainEdge=(offset:number)=>(z:number)=>poolSpanAt(main,z)[0]+offset;
  const kidsEdge=(offset:number)=>(z:number,s:number)=>poolSpanAt(kids,z)[0]+offset+plan.bow*(1-s*s);
  type Edge=(z:number,s:number)=>number;
  // Each strip owns its vertices; horizontal treads and vertical risers have
  // distinct normals. The dark tile nosings share one material group.
  const strip=(a:Edge,ay:number,b:Edge,by:number,trim=false)=>{
    const start=positions.length/3,out=trim?nosing:stone;
    for(let j=0;j<=across;j++){
      const s=j/across*2-1,z=plan.z+s*plan.halfWidth;
      for(const [f,y] of [[a,ay],[b,by]] as const){
        const x=f(z,s);positions.push(x,y,z);uvs.push(x/5.7,(ay===by?-z:y)/5.7);
      }
      if(j>0){
        const k=start+j*2;
        out.push(k-2,k,k+1,k-2,k+1,k-1);
      }
    }
  };
  const [landing,...submerged]=plan.treads;
  const deck=mainEdge(-.24);
  strip(deck,.191,deck,landing.y);
  strip(deck,landing.y,kidsEdge(landing.edge),landing.y);
  let previous=landing;
  for(const tread of submerged){
    strip(kidsEdge(previous.edge),previous.y,kidsEdge(previous.edge),tread.y);
    strip(kidsEdge(previous.edge),tread.y,kidsEdge(tread.edge-.034),tread.y);
    strip(kidsEdge(tread.edge-.034),tread.y,kidsEdge(tread.edge),tread.y,true);
    previous=tread;
  }
  strip(kidsEdge(previous.edge),previous.y,kidsEdge(previous.edge),previous.y-.060);
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  g.setAttribute("uv",new T.Float32BufferAttribute(uvs,2));
  g.setIndex([...stone,...nosing]);g.addGroup(0,stone.length,0);g.addGroup(stone.length,nosing.length,1);
  g.computeVertexNormals();
  return g;
}
