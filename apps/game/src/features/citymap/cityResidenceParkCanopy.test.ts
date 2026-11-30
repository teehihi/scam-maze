import { Color } from "three";
import { describe, expect, it } from "vitest";
import { planResidenceLightGardenPlants, residencePlanterCanopyIrradiance, RESIDENCE_LIGHT_TREE_SITES } from "./cityResidencePark";

const brightness=({r,g,b}:Color)=>Math.max(r,g,b);
describe("Sông Xanh flowers and projected canopy lighting",()=>{
  it("follows every actual planter, paints its foliage in its own fixture color and falls off beyond the garden",()=>{
    for(const site of RESIDENCE_LIGHT_TREE_SITES){
      const peak=residencePlanterCanopyIrradiance(site.x,site.z);
      const plantedLot=residencePlanterCanopyIrradiance(site.x+site.baseRadius*.75,site.z);
      expect(brightness(peak)).toBeGreaterThan(.59);
      expect(brightness(plantedLot)).toBeGreaterThan(.42);
    }
    const blue=residencePlanterCanopyIrradiance(193.1,96.5);
    const orange=residencePlanterCanopyIrradiance(207.9,85.7);
    expect(blue.b-blue.r).toBeGreaterThan(.34);
    expect(orange.r-orange.b).toBeGreaterThan(.40);
    expect(brightness(residencePlanterCanopyIrradiance(173,52))).toBe(0);
  });

  it("places 3 real layered plant varieties above the soil on every planter at both LODs",()=>{
    for(const software of [false,true]){
      const {roses,marigolds,foliar}=planResidenceLightGardenPlants(software);
      for(const site of RESIDENCE_LIGHT_TREE_SITES) {
        const inBed=(p:{x:number;z:number})=>Math.hypot(p.x-site.x,p.z-site.z)<site.baseRadius;
        expect(roses.filter(inBed).length).toBeGreaterThanOrEqual(16);
        expect(marigolds.filter(inBed).length).toBe(software?7:10);
        const leaves=foliar.filter(inBed);
        expect(leaves.length).toBe(software?2:3);
        expect(leaves.every(p=>p.y!>site.y+.317)).toBe(true);
      }
    }
  });
});
