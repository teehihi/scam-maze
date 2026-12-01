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
  it("is byte-identical to the original brute-force contact field",()=>{
    const footprints=[SUITE_LAYOUT.sofa,SUITE_LAYOUT.table,SUITE_LAYOUT.dining,SUITE_LAYOUT.armchair,
      SUITE_LAYOUT.console,SUITE_LAYOUT.kitchenLeft,SUITE_LAYOUT.kitchenRight,
      SUITE_LAYOUT.shoeBench,SUITE_LAYOUT.plant,...SUITE_LAYOUT.chairs];
    const map=suiteFloorContacts(), {data,width,height}=map.image;
    const expected=new Uint8Array(width*height);
    for(let j=0;j<height;j++)for(let i=0;i<width;i++){
      const x=5.62+(i+.5)/width*9.65,z=4.83+(j+.5)/height*10.68;
      const wall=.23*Math.exp(-Math.max(0,Math.min(x-5.73,15.17-x,z-4.92))*9);
      let furniture=0;
      for(const shape of footprints) {
        const solid=shape===SUITE_LAYOUT.sofa||shape===SUITE_LAYOUT.kitchenLeft||
          shape===SUITE_LAYOUT.kitchenRight||shape===SUITE_LAYOUT.console;
        const distance=Math.hypot(Math.max(0,Math.abs(x-shape.x)-shape.w*.47),
          Math.max(0,Math.abs(z-shape.z)-shape.d*.45));
        furniture=Math.max(furniture,(solid?.31:.17)*Math.exp(-distance*(solid?11:16))+(solid?.17:.12)*Math.exp(-distance*4));
      }
      expected[j*width+i]=Math.round((1-wall)*(1-furniture)*255);
    }
    expect(data).toEqual(expected);
    const second=suiteFloorContacts();
    expect(second).not.toBe(map);
    map.dispose();second.dispose();
  });
});
