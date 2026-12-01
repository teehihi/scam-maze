import { describe, expect, it } from "vitest";
import { GARAGE_STRIP_COLUMNS, GARAGE_STRIP_ROWS, garageIrradiance } from "./cityResidenceGarageMaterials";
import { RESIDENCE_GARAGE } from "./cityResidenceAmenitiesPlan";

describe("Sông Xanh B1 baked fixture field",()=>{
  it("aligns the brightest strips with the installed luminaires",()=>{
    for(const x of GARAGE_STRIP_COLUMNS)for(const z of GARAGE_STRIP_ROWS){
      expect(garageIrradiance(x,z).strip).toBeGreaterThan(.98);
    }
    const x=(GARAGE_STRIP_COLUMNS[0]+GARAGE_STRIP_COLUMNS[1])/2;
    const z=(GARAGE_STRIP_ROWS[0]+GARAGE_STRIP_ROWS[1])/2;
    const lit=garageIrradiance(GARAGE_STRIP_COLUMNS[0],GARAGE_STRIP_ROWS[0]);
    expect(garageIrradiance(x,z).strip).toBeLessThan(.01);
    expect(garageIrradiance(x,z).zone).toBeLessThan(lit.zone);
  });
  it("keeps a readable light baseline when looking away from the strips",()=>{
    const {box}=RESIDENCE_GARAGE;
    for(let x=box.x0;x<=box.x1;x+=1.75)for(let z=box.z0;z<=box.z1;z+=2.2){
      const {zone,strip}=garageIrradiance(x,z);
      expect(zone).toBeGreaterThanOrEqual(.17);expect(zone).toBeLessThanOrEqual(1);
      expect(strip).toBeGreaterThanOrEqual(0);expect(strip).toBeLessThanOrEqual(1);
    }
  });
});
