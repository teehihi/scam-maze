import * as T from "three";
import type { ResidenceLightTreeSite } from "./cityResidenceLightTrees";

export type PlazaPoint=readonly [x:number,z:number];

// An irregular promenade, not an isolated circular platform. The alternating pinches
// and broad lobes follow the garden pockets; side paths feed into the widest parts.
const outline:readonly PlazaPoint[]=[
  [197.2,61.8],[205.8,63.3],[212.0,62.1],[216.9,66.4],[216.1,73.5],[213.7,78.6],
  [216.5,83.1],[218.0,88.4],[214.9,94.0],[214.0,96.5],[216.3,102.7],[214.2,109.6],
  [208.0,113.1],[202.3,111.8],[197.3,106.65],[193.0,106.3],[187.4,109.5],
  [182.0,105.8],[179.5,100.7],[180.9,94.1],[182.85,91.1],[180.6,88.85],
  [178.7,84.6],[181.0,79.15],[179.5,74.6],[181.0,70.1],[185.9,66.3],[191.0,66.8],
];
export const RESIDENCE_PLAZA_BRANCHES=[
  [[198,57.2],[197.7,60.7],[197.05,66.6]],
  [[206.2,109.75],[204.05,113.6],[201.5,117.6],[198,119.9]],
  [[179.7,85.8],[181.15,86.7],[185.9,88.3]],
  [[214.35,86.15],[216.30,86.55],[217.1,86]],
  [[211.8,106.25],[214.0,109.85],[212.2,112]],
] as const satisfies readonly (readonly PlazaPoint[])[];

export const RESIDENCE_PLAZA_TREES=[
  {x:193.25,z:71.45,height:11.45,radius:4.05,baseRadius:2.34,y:.090,yaw:.26,palette:0},
  {x:205.85,z:72.7,height:7.5,radius:2.8,baseRadius:1.92,y:.090,yaw:.41,palette:1},
  {x:183.65,z:85.1,height:8.8,radius:3.1,baseRadius:2.04,y:.090,yaw:.15,palette:2},
  {x:207.9,z:85.7,height:12.4,radius:4.55,baseRadius:2.77,y:.090,yaw:.56,palette:0},
  {x:193.1,z:96.5,height:11.5,radius:4.10,baseRadius:2.63,y:.090,yaw:.72,palette:1},
  {x:207.1,z:105.95,height:8.55,radius:3.20,baseRadius:2.21,y:.090,yaw:.28,palette:2},
  {x:184.0,z:73.7,height:6.65,radius:2.20,baseRadius:1.65,y:.090,yaw:.63,palette:2},
  {x:201.45,z:93.75,height:7.25,radius:2.65,baseRadius:1.78,y:.090,yaw:.35,palette:1},
  {x:198.65,z:81.4,height:7.8,radius:2.74,baseRadius:1.75,y:.090,yaw:.86,palette:4},
  {x:185.0,z:101.1,height:6.9,radius:2.28,baseRadius:1.65,y:.090,yaw:1.1,palette:5},
] as const satisfies readonly ResidenceLightTreeSite[];

const curve=new T.CatmullRomCurve3(outline.map(([x,z])=>new T.Vector3(x,0,z)),true,"centripetal");
const samples=curve.getSpacedPoints(124).slice(0,-1);
const negative=samples.reduce((a,p,i)=>{const n=samples[(i+1)%samples.length];return a+p.x*n.z-p.z*n.x;},0)<0;

export function residencePlazaBoundary(offset=0):PlazaPoint[] {
  return samples.map((p,i)=>{
    const a=samples[(i+samples.length-1)%samples.length],b=samples[(i+1)%samples.length];
    const scale=(negative?-offset:offset)/Math.hypot(b.z-a.z,b.x-a.x);
    return [p.x+(b.z-a.z)*scale,p.z-(b.x-a.x)*scale];
  });
}
export function residencePlazaTriangles(offset=0):PlazaPoint[][] {
  const boundary=residencePlazaBoundary(offset);
  return T.ShapeUtils.triangulateShape(boundary.map(([x,z])=>new T.Vector2(x,z)),[])
    .map(triangle=>triangle.map(index=>boundary[index]));
}
