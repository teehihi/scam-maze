import { describe,expect,it } from "vitest";
import { RESIDENCE_PLAZA_BRANCHES, RESIDENCE_PLAZA_TREES, residencePlazaBoundary, residencePlazaTriangles, type PlazaPoint } from "./cityResidencePlazaPlan";

const contains=(ring:PlazaPoint[],x:number,z:number)=>{
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const [a,b]=ring[i],[c,d]=ring[j];
    if((b>z)!==(d>z)&&x<(c-a)*(z-b)/(d-b)+a)inside=!inside;
  }
  return inside;
};
const area=(ring:PlazaPoint[])=>Math.abs(ring.reduce((sum,[x,z],i)=>{
  const [a,b]=ring[(i+1)%ring.length];return sum+x*b-z*a;
},0))/2;

describe("Sông Xanh freeform plaza",()=>{
  it("triangulates the whole connected asymmetric courtyard, excluding the planted notches",()=>{
    const b=residencePlazaBoundary();
    expect(residencePlazaTriangles().reduce((sum,p)=>sum+area(p),0)).toBeCloseTo(area(b),2);
    expect(area(b)).toBeGreaterThan(1250);
    expect(area(residencePlazaBoundary(.24))).toBeGreaterThan(area(b));
    expect(contains(b,198,87)).toBe(true);
    expect(contains(b,197,111)).toBe(false);
    expect(contains(b,179,93)).toBe(false);
    for(const p of RESIDENCE_PLAZA_BRANCHES){
      expect(p.some(([x,z])=>contains(b,x,z))).toBe(true);
    }
  });
  it("keeps a paved border around every planter, clear of adjacent canopies and walkways",()=>{
    const b=residencePlazaBoundary();
    for(const [i,t] of RESIDENCE_PLAZA_TREES.entries()){
      for(let a=0;a<Math.PI*2;a+=Math.PI/18){
        expect(contains(b,t.x+Math.cos(a)*(t.baseRadius+.34),t.z+Math.sin(a)*(t.baseRadius+.34)),`planter ${i+1}`).toBe(true);
      }
      for(const other of RESIDENCE_PLAZA_TREES.slice(i+1)){
        const meters=Math.hypot(t.x-other.x,t.z-other.z);
        expect(meters-t.baseRadius-other.baseRadius).toBeGreaterThan(3.3);
        expect(meters).toBeGreaterThan(t.radius+other.radius-.25);
      }
    }
  });
});
