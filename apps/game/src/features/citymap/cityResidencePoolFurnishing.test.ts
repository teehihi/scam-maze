import { describe, expect, it } from "vitest";
import { POOL_POSTS, POOL_WALK } from "./cityResidenceAccess";
import { RESIDENCE_POOL, RESIDENCE_POOL_ISLANDS, RESIDENCE_POOL_SOLIDS } from "./cityResidenceAmenitiesPlan";
import { RESIDENCE_POOL_FURNITURE, poolFurnitureBounds, poolPrefetchBand, createPoolSunCasters } from "./cityResidencePoolFurnishing";
import type { CityRect } from "./cityGen";

const intersects = (a:CityRect,b:CityRect) =>
  a.x0<b.x1 && a.x1>b.x0 && a.z0<b.z1 && a.z1>b.z0;

describe("Sông Xanh pool furnishing", () => {
  it("starts staging on approach, but not across the city or from an upper floor",()=>{
    expect(poolPrefetchBand(135,1.62)).toBe(true);
    expect(poolPrefetchBand(141,1.62)).toBe(false);
    expect(poolPrefetchBand(0,74)).toBe(false);
  });

  it("keeps the modeled props on the deck without overlapping the basins or one another",()=>{
    const {deck} = RESIDENCE_POOL;
    const bounds = RESIDENCE_POOL_FURNITURE.filter(p=>p.kind!=="palm").map(poolFurnitureBounds);
    for (const [i,b] of bounds.entries()){
      expect(b.x0).toBeGreaterThanOrEqual(deck.x0);
      expect(b.x1).toBeLessThanOrEqual(deck.x1);
      expect(b.z0).toBeGreaterThanOrEqual(deck.z0);
      expect(b.z1).toBeLessThanOrEqual(deck.z1);
      expect(RESIDENCE_POOL_SOLIDS.some(s=>intersects(b,s))).toBe(false);
      expect(bounds.slice(i+1).some(s=>intersects(b,s))).toBe(false);
    }
  });

  it("opens onto the promenade and leaves lamp bases clear",()=>{
    const [x,z] = POOL_WALK[POOL_WALK.length-1];
    const entrance = {x0:226,x1:x+.15,z0:z-1.7,z1:81.5};
    for (const piece of RESIDENCE_POOL_FURNITURE){
      const b = poolFurnitureBounds(piece);
      expect(intersects(b,entrance)).toBe(false);
      for (const [px,pz] of POOL_POSTS){
        expect(intersects(b,{x0:px-.14,x1:px+.14,z0:pz-.14,z1:pz+.14})).toBe(false);
      }
    }
  });

  it("plants one stocky date palm on each distinct circular island",()=>{
    const palms=RESIDENCE_POOL_FURNITURE.filter(piece=>piece.kind==="palm");
    expect(palms).toHaveLength(2);
    for(const [index,plant] of RESIDENCE_POOL_ISLANDS.entries()){
      expect(plant.copingY).toBeGreaterThan(plant.soilY);
      expect(plant.radius*2).toBeGreaterThan(3);
      expect(plant.radius*2).toBeLessThan(3.5);
      const b=poolFurnitureBounds(palms[index]);
      for(const x of [b.x0,b.x1])for(const z of [b.z0,b.z1])
        expect(Math.hypot(x-plant.x,z-plant.z)).toBeLessThan(plant.radius-.14);
    }
    expect(RESIDENCE_POOL_FURNITURE.filter(piece=>piece.kind==="umbrella")).toHaveLength(3);
  });

  it("uses one small static mesh for close chair and umbrella solar silhouettes",()=>{
    expect(createPoolSunCasters([])).toBeNull();
    const caster=createPoolSunCasters(RESIDENCE_POOL_FURNITURE)!;
    caster.computeBoundingBox();
    expect(caster.index!.count/3).toBeLessThan(1000);
    expect(caster.boundingBox!.min.x).toBeGreaterThan(RESIDENCE_POOL.deck.x0);
    expect(caster.boundingBox!.max.x).toBeLessThan(RESIDENCE_POOL.deck.x1);
    expect(caster.boundingBox!.max.y).toBeCloseTo(2.685,2);
    caster.dispose();
  });

  it("uses eight 1.9 m loungers and four planter styles",()=>{
    const loungers = RESIDENCE_POOL_FURNITURE.filter(({kind})=>kind==="lounger");
    expect(loungers).toHaveLength(8);
    for(const piece of loungers){
      const b=poolFurnitureBounds(piece);
      expect(b.x1-b.x0).toBeCloseTo(1.9);
      expect(b.z1-b.z0).toBeCloseTo(.72);
    }
    expect(new Set(RESIDENCE_POOL_FURNITURE.filter(({kind})=>["planter","monstera","snake","aspidistra"].includes(kind)).map(({kind})=>kind)).size).toBe(4);
  });
});
