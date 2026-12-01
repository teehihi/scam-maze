import { describe,expect,it } from "vitest";
import { unionResidencePaving } from "./cityResidencePaving";

describe("Sông Xanh pavement sweep",()=>{
  it("preserves the original polygon coordinates, winding and order at overlap/tie rows",()=>{
    const polygons=[
      [[-3,-2],[2,-1],[1,5],[-4,2]],[[-5,0],[4,1],[3,3],[-6,2]],
      [[1,-3],[2,-4],[3,5],[2.5,6]],[[0,0],[2,0],[2,2],[0,2]],
    ] as const;
    const exact=unionResidencePaving(polygons);
    expect(exact).toHaveLength(27);
    const serialized=JSON.stringify(exact);
    let hash=0x811c9dc5;
    for(let i=0;i<serialized.length;i++)hash=Math.imul(hash^serialized.charCodeAt(i),0x1000193);
    expect(hash>>>0).toBe(0x0ba57728); // Frozen from the original scanline implementation.
  });
  it("keeps disconnected strips separate and removes overlap",()=>{
    const r=(x:number,w:number,h:number)=>[[x,0],[x+w,0],[x+w,h],[x,h]] as const;
    expect(unionResidencePaving([r(0,3,2),r(2,3,2),r(8,2,2)])).toEqual([r(0,5,2),r(8,2,2)]);
  });
});
