import { describe, expect, it } from "vitest";
import { garageCheckpoint, garageCollision, garageFloorAt, garageRampY, RESIDENCE_GARAGE as G, RESIDENCE_POOL as P, RESIDENCE_POOL_MAIN_AERATORS as A } from "./cityResidenceAmenitiesPlan";
import { poolSpanAt } from "./cityResidencePoolShape";
import { isIn, residenceDeckOutsideShaft, RESIDENCE_SHAFT } from "./cityResidencePlan";

describe("Sông Xanh basement, pool and lift shaft",()=>{
  it("fits a full resort pool with an inset shallow bay outside the garden and drive lane",()=>{
    expect(P.deck.x0).toBeGreaterThan(225);
    expect(P.deck.x1).toBeLessThan(250);
    expect(P.main.z1-P.main.z0).toBeGreaterThanOrEqual(25);
    expect(P.kids.z0).toBeGreaterThan(P.main.z0);
    expect(P.kids.z1).toBeLessThan(P.main.z1);
    expect(P.kids.x1).toBeLessThan(P.main.x1-5.5);
  });
  it("keeps the aerators off the main swim line",()=>{
    for(const [i,{x,z}] of A.entries()){
      const [,bank]=poolSpanAt(P.main,z);
      expect(bank-x).toBeGreaterThan(.62);
      expect(bank-x).toBeLessThan(1.8);
      expect(x-.57).toBeGreaterThan(P.kids.x1);
      if(i)expect(z-A[i-1].z).toBeGreaterThanOrEqual(1.14);
    }
  });
  it("leaves a physical elevator shaft in every decorative and playable floor slab",()=>{
    for(const [x,z,w,d] of [[0,0,31.8,35],[0,-8.75,32,17.50],[0,0,22.36,9.58]]){
      const deck=residenceDeckOutsideShaft(x,z,w,d);
      for(const sx of [-1.52,0,1.52])for(const sz of [-3.46,-1.72,-.10]){
        expect(isIn(RESIDENCE_SHAFT,sx,sz)).toBe(true);
        expect(deck.some(p=>isIn(p,sx,sz))).toBe(false);
      }
      expect(deck.some(p=>isIn(p,5,-1))).toBe(true);
    }
  });
  it("lets a player walk into the garage and out again by the same ramp with no Y teleport",()=>{
    const f={x:150,y:.16,z:139};let lastY=f.y,lastD=0;
    const move=(steps:number,dz:number)=>{
      for(let i=0;i<steps;i++){
        const next=garageCollision(f.x,f.z+dz,f);
        f.z=next?.z??f.z+dz;
        f.y=garageFloorAt(f.x,f.z,f.y)??.16;
        lastD=Math.max(lastD,Math.abs(lastY-f.y));
        lastY=f.y;
      }
    };
    move(545,-.05);
    expect(f.z).toBeLessThan(113);
    expect(f.y).toBeCloseTo(G.y);
    expect(garageCheckpoint(f.x,f.y,f.z)).toBe(true);
    move(565,.05);
    expect(f.z).toBeGreaterThan(139.5);
    expect(f.y).toBeCloseTo(.16);
    expect(lastD).toBeLessThan(.014);
  });
  it("does not snap players on top of the underground garage through the ground",()=>{
    expect(garageFloorAt(151,101,.16)).toBeUndefined();
    expect(garageFloorAt(151,101,G.y)).toBe(G.y);
    expect(garageCheckpoint(143.4,G.y,94.9)).toBe(false);
    expect(garageCollision(146.1,128,{x:145.6,y:.16,z:128})?.x).toBe(145.6);
    expect(garageRampY(G.ramp.z1)).toBeCloseTo(.16);
  });
});
