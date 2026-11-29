import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const HALF_HELMET_CROWN = .124;
export const HALF_HELMET_STYLES = [
  { color:"#2c3338", peak:false },
  { color:"#e7e3d5", peak:true },
  { color:"#395461", peak:false },
  { color:"#674438", peak:true },
] as const;

const SEGMENTS=40;
function rim(theta:number,peak:boolean) {
  const front=Math.cos(theta);
  const rear=Math.max(0,-front), brow=Math.max(0,front);
  // The rear shell drops around the back of the skull; the brow remains above the eyes.
  return new T.Vector3(.114*Math.sin(theta),.012+.015*brow-(peak?.029:.020)*rear,
    (.133+.004*brow+.011*rear)*front);
}

function crown(hasPeak:boolean) {
  const pos:number[]=[], indices:number[]=[];
  const rows=14;
  for(let row=0;row<=rows;row++){
    const t=row/rows, radial=Math.sin(t*Math.PI/2)**.68;
    const lift=Math.cos(t*Math.PI/2);
    for(let side=0;side<SEGMENTS;side++){
      const theta=side/SEGMENTS*Math.PI*2, edge=rim(theta,hasPeak);
      const ridge=hasPeak ? .0026*Math.exp(-Math.pow((Math.abs(Math.sin(theta))-.31)*9,2))*Math.sin(t*Math.PI) : 0;
      pos.push(edge.x*radial,edge.y+(HALF_HELMET_CROWN-edge.y)*lift+ridge,(edge.z+.020)*radial-.020);
    }
  }
  for(let row=0;row<rows;row++)for(let side=0;side<SEGMENTS;side++){
    const i=row*SEGMENTS+side,j=row*SEGMENTS+(side+1)%SEGMENTS;
    indices.push(i,i+SEGMENTS,j,j,i+SEGMENTS,j+SEGMENTS);
  }
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(pos,3));g.setIndex(indices);g.computeVertexNormals();
  return g;
}

function shortPeak() {
  const vertices:number[]=[], triangles:number[]=[];
  for(let i=0;i<=24;i++){
    const angle=-1.13+i*2.26/24, inner=rim(angle,true);
    const taper=Math.max(0,Math.cos(angle*Math.PI/2.26))**.86;
    vertices.push(inner.x,inner.y+.007,inner.z-.006,inner.x*1.10,inner.y-.008,inner.z+.035*taper);
    if(i){const k=(i-1)*2;triangles.push(k,k+2,k+1,k+1,k+2,k+3);}
  }
  const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
  g.setIndex(triangles);g.computeVertexNormals();return g;
}

function piece(mesh:T.BufferGeometry,value:string) {
  const g=mesh.index?mesh.toNonIndexed():mesh;
  if(g!==mesh)mesh.dispose();
  g.deleteAttribute("uv");
  const c=new T.Color(value), attr=new Float32Array(g.getAttribute("position").count*3);
  for(let i=0;i<attr.length;i+=3)c.toArray(attr,i);
  g.setAttribute("color",new T.BufferAttribute(attr,3));
  return g;
}
function joined(parts:T.BufferGeometry[]) {
  const m=mergeGeometries(parts);
  parts.forEach(p=>p.dispose());
  if(!m)throw new Error("Could not build fitted half helmet");
  return m;
}

export function createCityHalfHelmet(color:string, withPeak:boolean) {
  const lip=Array.from({length:40},(_,i)=>rim(i/40*Math.PI*2,withPeak));
  const parts=[
    piece(crown(withPeak),color),
    piece(new T.TubeGeometry(new T.CatmullRomCurve3(lip,true),40,.0058,5,true),"#272a2c"),
  ];
  if(withPeak)parts.push(piece(shortPeak(),color));
  // Small rivets where the webbing attaches.
  for(const sign of [-1,1]){
    parts.push(piece(new T.SphereGeometry(.006,7,5).translate(sign*.114,.020,-.018),"#8b8c87"));
  }
  return joined(parts);
}

export type CityHelmetChin = { y:number; z:number };
export function fitCityHelmetChin(points:readonly T.Vector3[], top:number, skullZ:number):CityHelmetChin {
  // Front lower-face vertices, excluding the neck and all points at mouth/nose level.
  const frontJaw=points.filter(p=>p.z>skullZ+.029&&p.y<top-.124);
  const lowest=frontJaw.reduce((low,p)=>Math.min(low,p.y),Infinity);
  if(!Number.isFinite(lowest))return {y:top-.218,z:skullZ+.059};
  const floorY=Math.max(top-.267,Math.min(top-.181,lowest));
  const tip=frontJaw.filter(p=>p.y<floorY+.031&&p.y>floorY-.015)
    .reduce((z,p)=>Math.max(z,p.z),skullZ+.033);
  return {y:floorY-.011,z:tip-.014};
}

/** Build flat webbing and a fused under-jaw bridge in the rider's anatomical frame. */
export function createCityHelmetChinstrap(centerX:number,rimY:number,centerZ:number,sx:number,sz:number,chin:CityHelmetChin) {
  const parts:T.BufferGeometry[]=[];
  function ribbon(path:T.Vector3[]) {
    const curve=new T.CatmullRomCurve3(path);
    const geo=new T.TubeGeometry(curve,10,.0041,4,false);
    parts.push(piece(geo,"#28282a"));
  }
  for(const sign of [-1,1]){
    const x=(w:number)=>centerX+sign*w*sx;
    const joint=new T.Vector3(x(.088),chin.y+.063,chin.z-.026);
    const inner=new T.Vector3(x(.030),chin.y+.002,chin.z);
    ribbon([new T.Vector3(x(.112),rimY+.011,centerZ+.028*sz),
      new T.Vector3(x(.103),rimY-.038,centerZ+.030*sz),joint,inner,new T.Vector3(centerX,chin.y,chin.z-.004)]);
    ribbon([new T.Vector3(x(.105),rimY+.004,centerZ-.058*sz),
      new T.Vector3(x(.096),rimY-.035,centerZ-.036*sz),joint]);
  }
  const clasp=new T.BoxGeometry(.024,.010,.012).translate(centerX+.025*sx,chin.y,chin.z-.004);
  parts.push(piece(clasp,"#36373a"));
  return joined(parts);
}
