import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const HALF_HELMET_CROWN = .119;
export const HALF_HELMET_STYLES = [
  { color:"#31383d", peak:false },
  { color:"#e2ded0", peak:true },
  { color:"#35596a", peak:false },
  { color:"#713e3b", peak:true },
] as const;

const SEGMENTS=36;
function rim(theta:number) {
  const front=Math.cos(theta);
  return new T.Vector3(.112*Math.sin(theta),.008+.024*Math.max(0,front)-.008*Math.max(0,-front),
    (.126+.007*Math.max(0,front))*front+.002);
}

function crown() {
  const pos:number[]=[], indices:number[]=[];
  const rows=12;
  // A rounded, fitted shell: raised brow, shallower back, sharply rolled lower edge.
  for(let row=0;row<=rows;row++){
    const t=row/rows, radial=Math.sin(t*1.45)/Math.sin(1.45);
    const lift=Math.cos(t*1.57);
    for(let side=0;side<SEGMENTS;side++){
      const edge=rim(side/SEGMENTS*Math.PI*2);
      pos.push(edge.x*radial,edge.y+(HALF_HELMET_CROWN-edge.y)*lift,(edge.z+.018)*radial-.018);
    }
  }
  for(let row=0;row<rows;row++)for(let side=0;side<SEGMENTS;side++){
    const i=row*SEGMENTS+side,j=row*SEGMENTS+(side+1)%SEGMENTS;
    indices.push(i,i+SEGMENTS,j,j,i+SEGMENTS,j+SEGMENTS);
  }
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(pos,3)); g.setIndex(indices);g.computeVertexNormals();
  return g;
}

function strap(side:number) {
  const points=[
    new T.Vector3(side*.101,.018,.014),
    new T.Vector3(side*.096,-.026,.028),
    new T.Vector3(side*.081,-.064,.061),
    new T.Vector3(side*.046,-.086,.084),
    new T.Vector3(0,-.090,.094),
  ];
  return new T.TubeGeometry(new T.CatmullRomCurve3(points),10,.0048,5,false);
}

function peak() {
  const vertices:number[]=[], triangles:number[]=[];
  for(let i=0;i<=20;i++){
    const angle=-1.10+i*2.20/20, inner=rim(angle);const taper=Math.max(0,Math.cos(angle*Math.PI/2.20))**.8;
    vertices.push(inner.x,inner.y+.004,inner.z,inner.x*1.115,inner.y-.010,inner.z+.043*taper);
    if(i){const k=(i-1)*2;triangles.push(k,k+2,k+1,k+1,k+2,k+3);}
  }
  const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
  g.setIndex(triangles);g.computeVertexNormals();return g;
}

export function createCityHalfHelmet(color:string, withPeak:boolean) {
  const parts:T.BufferGeometry[]=[];
  const append=(mesh:T.BufferGeometry,value:string)=>{
    const g=mesh.index?mesh.toNonIndexed():mesh;
    if(g!==mesh)mesh.dispose();
    g.deleteAttribute("uv");
    const c=new T.Color(value), attr=new Float32Array(g.getAttribute("position").count*3);
    for(let i=0;i<attr.length;i+=3)c.toArray(attr,i);
    g.setAttribute("color",new T.BufferAttribute(attr,3));
    parts.push(g);
  };
  append(crown(),color);
  const rimPoints=Array.from({length:36},(_,i)=>rim(i/36*Math.PI*2));
  append(new T.TubeGeometry(new T.CatmullRomCurve3(rimPoints,true),36,.0074,6,true),"#22272a");
  for(const side of [-1,1]){
    append(strap(side),"#282729");
    append(new T.SphereGeometry(.0085,7,5).translate(side*.105,.018,.014),"#969797");
  }
  append(new T.BoxGeometry(.037,.010,.018).translate(0,-.088,.092),"#34383c");
  if(withPeak)append(peak(),"#293034");
  const mesh=mergeGeometries(parts);
  parts.forEach(p=>p.dispose());
  if(!mesh)throw new Error("Could not build rider half-helmet");
  return mesh;
}
