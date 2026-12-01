import { describe, expect, it } from "vitest";
import { D32_PECHONIMEX_MOUTH as mouth, d32NorthSidewalkFixtureX, d32SidewalkSpans, onPechonimexMouth } from "./d32PechonimexMouth";
import { generateCity } from "../../../citymap/cityGen";
import { buildCitySurface } from "../../../citymap/citySurface";

describe("Pechonimex 3/2 mouth",()=>{
  it("only cuts north sidewalks in the city expansion and keeps the original TestBus slabs",()=>{
    expect(d32SidewalkSpans(true,false)).toEqual([[6.8,50],[62,128]]);
    expect(d32SidewalkSpans(false,false)).toEqual([[6.8,50],[62,128]]);
    expect(d32SidewalkSpans(false,true)).toEqual([[6.8,128]]);
    expect(d32SidewalkSpans(true,true)).toEqual([[6.8,50],[62,mouth.x0],[mouth.x1,128]]);
    expect(onPechonimexMouth(120,-86.6)).toBe(true);
    expect(onPechonimexMouth(120,-82)).toBe(true);
    expect(onPechonimexMouth(110,-84)).toBe(false);
    expect(onPechonimexMouth(128,-84)).toBe(false);
    expect(onPechonimexMouth(120,-67.8)).toBe(false);
    expect(d32NorthSidewalkFixtureX(118,false)).toBe(118);
    expect(d32NorthSidewalkFixtureX(118,true)).toBeLessThan(mouth.x0-.66);
    expect(d32NorthSidewalkFixtureX(125,true)).toBeGreaterThan(mouth.x1+.66);
    expect(d32NorthSidewalkFixtureX(121.2,true)).toBeNull();
  });
  it("joins authored asphalt to the paved Bùi Thị Xuân lane immediately past the mouth",()=>{
    const city=generateCity(undefined,{realWorld:true});
    const surface=buildCitySurface(city);
    for(const x of [114.15,120,125.9]) {
      expect(onPechonimexMouth(x,mouth.z0+.001)).toBe(true);
      expect(surface.onSurface(x,mouth.z0-.001)).toBe(true);
    }
    expect(surface.onSurface(120,mouth.z0+.1)).toBe(false); // the authored piece, not a second overlay
  },15000);
});
