import { describe,expect,it } from "vitest";
import { SUITE_LAYOUT } from "./cityResidencePlan";
import { suiteFloorContacts,SUITE_TILE_JOINT,SUITE_TILE_SIZE } from "./cityResidenceSuiteFinishes";

describe("Sông Xanh suite floor finish",()=>{
  it("uses 600 mm tiles with a 4 mm joint instead of enlarging the original scanned grout",()=>{
    expect(SUITE_TILE_SIZE).toBe(.60);
    expect(SUITE_TILE_JOINT).toBe(.004);
    expect(SUITE_TILE_SIZE/SUITE_TILE_JOINT).toBeCloseTo(150,5);
  });
  it("keeps the floor centre bright and the furniture and wall contacts physically localized",()=>{
    const map=suiteFloorContacts();
    const {data,width,height}=map.image;
    const bytes=data as Uint8Array;
    const read=(x:number,z:number)=>bytes[Math.floor((z-4.83)/10.68*height)*width+Math.floor((x-5.62)/9.65*width)];
    const open=read(9,9.3);
    expect(open).toBeGreaterThan(235);
    expect(read(SUITE_LAYOUT.sofa.x,SUITE_LAYOUT.sofa.z)).toBeLessThan(open-95);
    expect(read(11.92,SUITE_LAYOUT.sofa.z)).toBeLessThan(open-26);
    expect(read(5.74,8.4)).toBeLessThan(open-40);
    expect(read(7.9,8.4)).toBeGreaterThan(240);
    map.dispose();
  });
});
