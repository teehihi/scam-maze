import * as T from "three";
import type { Part } from "./cityMesh";
import { cutThiNgheStrips, hitsThiNgheGrade, thiNgheDeckGrade, thiNgheDeckSlope, thiNgheGradeAt } from "./cityThiNgheGrade";

export function thiNgheGradePart(p:Part) {
  const a=p.ry??0;
  const hx=(Math.abs(Math.cos(a))*p.sx+Math.abs(Math.sin(a))*p.sz)/2;
  const hz=(Math.abs(Math.sin(a))*p.sx+Math.abs(Math.cos(a))*p.sz)/2;
  return hitsThiNgheGrade({x0:p.x-hx,x1:p.x+hx,z0:p.z-hz,z1:p.z+hz});
}

type Corner = [x:number,y:number,z:number,u:number,v:number];
const lerp=(a:Corner,b:Corner,t:number):Corner=>[
  a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t,
  a[3]+(b[3]-a[3])*t,a[4]+(b[4]-a[4])*t,
];

/** Continuous swept slab/kerb/divider. Unlike tilting isolated boxes, this has no holes
 * or wedges at section joins; all original XZ faces, curb colours and UVs are retained. */
export function buildThiNgheGradeParts(cube:T.BufferGeometry,parts:readonly Part[],tileMeters?:number) {
  const out=new T.BufferGeometry();
  const positions:number[]=[],uvs:number[]=[],colors:number[]=[];
  const m=new T.Matrix4(),q=new T.Quaternion(),e=new T.Euler(),xyz=new T.Vector3();
  const position=new T.Vector3(),scale=new T.Vector3(),color=new T.Color();
  const vertices=cube.getAttribute("position"), tex=cube.getAttribute("uv"), normals=cube.getAttribute("normal"), index=cube.index;
  for(const p of parts){
    e.set(p.rx??0,p.ry??0,p.rz??0,"YZX");
    m.compose(position.set(p.x,p.y,p.z),q.setFromEuler(e),scale.set(p.sx,p.sy,p.sz));
    color.set(p.color);
    const points=Array.from({length:vertices.count},(_,i):Corner=>{
      xyz.fromBufferAttribute(vertices,i).applyMatrix4(m);
      const ns=Math.abs(normals.getY(i))>.5?[p.sz,p.sx]:Math.abs(normals.getX(i))>.5?[p.sz,p.sy]:[p.sx,p.sy];
      const u=tex.getX(i)*(tileMeters?Math.max(1,ns[0]/tileMeters):1);
      const v=tex.getY(i)*(tileMeters?Math.max(1,ns[1]/tileMeters):1);
      return [xyz.x,xyz.y,xyz.z,u,v];
    });
    for(let i=0;i<(index?.count??vertices.count);i+=3){
      const tri=[points[index?index.getX(i):i],points[index?index.getX(i+1):i+1],points[index?index.getX(i+2):i+2]];
      for(const poly of cutThiNgheStrips(tri,c=>c[2],lerp)){
        for(let j=1;j+1<poly.length;j++)for(const [x,y,z,u,v] of [poly[0],poly[j],poly[j+1]]){
          positions.push(x,y+thiNgheDeckGrade(z),z);uvs.push(u,v);colors.push(color.r,color.g,color.b);
        }
      }
    }
  }
  out.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  out.setAttribute("uv",new T.Float32BufferAttribute(uvs,2));
  out.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  out.computeVertexNormals();out.computeBoundingBox();out.computeBoundingSphere();
  return out;
}

/** Meshopt can supply normalized integer positions. Lift in world metres, not
 * in the packed glTF units; keep the facade's authored normals under the shear. */
export function applyThiNgheRailGrade(root:T.Object3D) {
  root.updateMatrixWorld(true);
  const p=new T.Vector3(),n=new T.Vector3(),inverse=new T.Matrix4();
  const nWorld=new T.Matrix3(),nLocal=new T.Matrix3();
  root.traverse(obj=>{
    if(!(obj instanceof T.Mesh))return;
    const g=obj.geometry,pos=g.getAttribute("position"),normal=g.getAttribute("normal");
    if(!pos)return;
    inverse.copy(obj.matrixWorld).invert();
    nWorld.getNormalMatrix(obj.matrixWorld);
    nLocal.getNormalMatrix(inverse);
    const points=new Float32Array(pos.count*3),normals=normal?new Float32Array(pos.count*3):undefined;
    for(let i=0;i<pos.count;i++){
      p.fromBufferAttribute(pos,i).applyMatrix4(obj.matrixWorld);
      const z=p.z;
      p.y+=thiNgheDeckGrade(z);
      p.applyMatrix4(inverse).toArray(points,i*3);
      if(normal&&normals){
        n.fromBufferAttribute(normal,i).applyMatrix3(nWorld).normalize();
        n.z-=thiNgheDeckSlope(z)*n.y;
        n.applyMatrix3(nLocal).normalize().toArray(normals,i*3);
      }
    }
    g.setAttribute("position",new T.BufferAttribute(points,3));
    if(normals)g.setAttribute("normal",new T.BufferAttribute(normals,3));
    else g.computeVertexNormals();
    g.computeBoundingBox();g.computeBoundingSphere();
  });
}

/** Lift the existing instanced stop lines and zebra paint without changing any
 * lane/graph data. Shear only Y so all XZ corners retain their designed fit. */
export function applyThiNgheMarkingGrade(group:T.Group) {
  const stripes=group.getObjectByName("city-zebra-stripes");
  if(!(stripes instanceof T.InstancedMesh))return;
  const m=new T.Matrix4();
  let moved=false;
  for(let i=0;i<stripes.count;i++){
    stripes.getMatrixAt(i,m);
    const e=m.elements;
    const y=thiNgheGradeAt(e[12],e[14]);
    if(y===0)continue;
    const slope=thiNgheDeckSlope(e[14]);
    e[13]+=y;
    e[1]+=slope*e[2];e[5]+=slope*e[6];e[9]+=slope*e[10];
    stripes.setMatrixAt(i,m);moved=true;
  }
  if(moved){stripes.instanceMatrix.needsUpdate=true;stripes.computeBoundingSphere();}
}
