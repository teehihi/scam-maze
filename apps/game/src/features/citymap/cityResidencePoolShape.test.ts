import * as T from "three";
import { describe, expect, it } from "vitest";
import { RESIDENCE_POOL, RESIDENCE_POOL_BUBBLERS, RESIDENCE_POOL_ENTRY, RESIDENCE_POOL_ISLANDS, RESIDENCE_POOL_SOLIDS } from "./cityResidenceAmenitiesPlan";
import { growPoolOutline, poolEntryStairs, poolGroundGeometry, poolOutlineShape, poolSpanAt, poolWestOpenRing, roundPoolPlanter } from "./cityResidencePoolShape";

function area(shape:T.Shape){
  const geometry=poolGroundGeometry(shape);
  const p=geometry.getAttribute("position"),idx=geometry.index!;
  let result=0;
  for(let i=0;i<idx.count;i+=3){
    const [a,b,c]=[idx.getX(i),idx.getX(i+1),idx.getX(i+2)];
    result+=Math.abs((p.getX(b)-p.getX(a))*(p.getZ(c)-p.getZ(a))-(p.getX(c)-p.getX(a))*(p.getZ(b)-p.getZ(a)))/2;
  }
  geometry.dispose();return result;
}
const blocked=(x:number,z:number)=>RESIDENCE_POOL_SOLIDS.some(b=>x>=b.x0&&x<=b.x1&&z>=b.z0&&z<=b.z1);
describe("Sông Xanh asymmetrical resort basin",()=>{
  const {main,kids,deck}=RESIDENCE_POOL;
  it("has real asymmetric banks and collision, with the promenade still walkable",()=>{
    // The two long banks bend independently, not as a rounded box or shifted oval.
    expect(poolSpanAt(main,52.6)[0]-poolSpanAt(main,47.8)[0]).toBeGreaterThan(.75);
    expect(poolSpanAt(main,52.6)[1]-poolSpanAt(main,47.8)[1]).toBeLessThan(.46);
    expect(main.z1-main.z0).toBeGreaterThan(33);
    expect(blocked(235.6,69.1)).toBe(true);
    expect(blocked(229,78.7)).toBe(false);
    expect(blocked(244.02,62.4)).toBe(false);
  });
  it("cuts one shared opening in the terrace, not two detached tubs",()=>{
    const shape=poolOutlineShape({...deck,radius:0},[main]);
    expect(area(shape)+area(poolOutlineShape(main))).toBeCloseTo((deck.x1-deck.x0)*(deck.z1-deck.z0),3);
    const holes=[growPoolOutline(kids,.17),...RESIDENCE_POOL_ISLANDS.map(p=>roundPoolPlanter(p.x,p.z,p.radius-.045))];
    const water=poolOutlineShape(main,holes);
    expect(area(water)+holes.reduce((n,h)=>n+area(poolOutlineShape(h)),0)).toBeCloseTo(area(poolOutlineShape(main)),3);
  });
  it("opens both west coping bands and models separately elevated stair treads",()=>{
    const {z,halfWidth}=RESIDENCE_POOL_ENTRY;
    const mat=new T.MeshBasicMaterial(),ray=new T.Raycaster();
    const hit=(mesh:T.Mesh,x:number,at:number)=>{
      ray.set(new T.Vector3(x,2,at),new T.Vector3(0,-1,0));
      return ray.intersectObject(mesh)[0];
    };
    for(const r of [main,kids]){
      const outer=growPoolOutline(r,.235),inner=growPoolOutline(r,-.018);
      const g=poolGroundGeometry(poolWestOpenRing(outer,inner,z-halfWidth,z+halfWidth));
      const stone=new T.Mesh(g,mat);
      for(const at of [z,z+1.2]){
        const left=(poolSpanAt(outer,at)[0]+poolSpanAt(inner,at)[0])*.5;
        expect(Boolean(hit(stone,left,at))).toBe(at!==z);
        expect(hit(stone,(poolSpanAt(outer,at)[1]+poolSpanAt(inner,at)[1])*.5,at)).toBeDefined();
      }
      g.dispose();
    }
    const stairs=new T.Mesh(poolEntryStairs(main,kids,RESIDENCE_POOL_ENTRY),[mat,mat]);
    const bank=poolSpanAt(main,z)[0],shallowBank=poolSpanAt(kids,z)[0];
    expect(hit(stairs,bank-.30,z)).toBeUndefined();
    expect(shallowBank-bank).toBeGreaterThan(.26);
    expect(shallowBank-bank).toBeLessThan(.38);
    expect(hit(stairs,bank-.18,z)?.point.y).toBeCloseTo(RESIDENCE_POOL_ENTRY.treads[0].y,3);
    expect(hit(stairs,bank+.08,z)?.point.y).toBeCloseTo(RESIDENCE_POOL_ENTRY.treads[0].y,3);
    for(let i=1;i<RESIDENCE_POOL_ENTRY.treads.length;i++){
      const {edge,y}=RESIDENCE_POOL_ENTRY.treads[i];
      const x=shallowBank+edge+RESIDENCE_POOL_ENTRY.bow-.10;
      expect(hit(stairs,x,z)?.point.y).toBeCloseTo(y,3);
    }
    expect(hit(stairs,bank-.12,z+1.12)).toBeUndefined();
    expect(stairs.geometry.groups.length).toBe(2);
    stairs.geometry.dispose();mat.dispose();
  });
  it("contains both low water jets and their landing ripples inside the shallow shelf",()=>{
    for(const {x,z,dx,dz,height} of RESIDENCE_POOL_BUBBLERS){
      const [lo,hi]=poolSpanAt(kids,z);
      expect(x).toBeGreaterThan(lo+.65);expect(x).toBeLessThan(hi-.65);
      const [l,h]=poolSpanAt(kids,z+dz);
      expect(x+dx).toBeGreaterThan(l+.45);expect(x+dx).toBeLessThan(h-.45);
      expect(z+dz).toBeGreaterThan(kids.z0+.50);expect(z+dz).toBeLessThan(kids.z1-.50);
      expect(height).toBeLessThan(.5);
    }
  });
  it("clears the shallow bowed shelf, round planter rims, and the long deep lane",()=>{
    const shelf=growPoolOutline(kids,.235);
    const islands=RESIDENCE_POOL_ISLANDS.map(p=>roundPoolPlanter(p.x,p.z,p.radius));
    for(const r of [shelf,...islands]){
      for(const [x,z] of r.points!){
        const [left,right]=poolSpanAt(main,z);
        expect(x).toBeGreaterThan(left);
        expect(x).toBeLessThan(right);
      }
      expect(r.x1).toBeLessThan(237);
    }
    expect(shelf.z0).toBeGreaterThan(islands[1].z1+4);
    expect(islands[1].z0).toBeGreaterThan(islands[0].z1+5);
    for(let z=45;z<=72;z+=.4)expect(poolSpanAt(main,z)[1]).toBeGreaterThan(241.9);
  });
});
