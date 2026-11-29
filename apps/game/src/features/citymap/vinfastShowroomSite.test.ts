import { describe, expect, it } from "vitest";
import { generateCity } from "./cityGen";
import { buildCitySurface } from "./citySurface";
import { SHOWROOM_LOT } from "./cityShowroom";
import { insideVinfastLot, overlapsVinfastLot, VINFAST_BUILDING as B, VINFAST_X, VINFAST_CARS,
  VINFAST_LOT, vinfastLotClear, vinfastWallColliders } from "./vinfastShowroomSite";

describe("VinFast public showroom", () => {
  it("preserves the crosswalk and old stockyard and only accepts the vacant side of D32", () => {
    const city = generateCity(undefined,{realWorld:true});
    const surface = buildCitySurface(city,{coreAttached:true});
    expect(vinfastLotClear(city,surface,[])).toBe(true);
    expect(vinfastLotClear(city,surface,[{x0:163,x1:165,z0:-54,z1:-50}])).toBe(false);
    expect(overlapsVinfastLot(SHOWROOM_LOT)).toBe(false);
    expect(surface.onSurface(VINFAST_X,VINFAST_LOT.z0-.6,"sidewalk")).toBe(true);
    expect(insideVinfastLot(162.1,-50)).toBe(true);
    expect(insideVinfastLot(171.339,-79.051)).toBe(false);
  },15000);

  it("has solid walls and windows but allows walking from the sidewalk down the aisle", () => {
    const rects = vinfastWallColliders();
    const solid = (x:number,z:number) => rects.some(r => x>r.x0-.30 && x<r.x1+.30 && z>r.z0-.30 && z<r.z1+.30);
    expect(solid(VINFAST_X-2,B.z0)).toBe(true);
    expect(solid(VINFAST_X+2,B.z0)).toBe(true);
    expect(solid(B.x0,B.z0+8)).toBe(true);
    expect(solid(VINFAST_X,B.z1)).toBe(true);
    for(let z = VINFAST_LOT.z0-.8; z<B.z1-1; z+=.2) expect(solid(VINFAST_X,z)).toBe(false);
    expect(VINFAST_CARS).toHaveLength(4);
    for(const car of VINFAST_CARS) expect(Math.abs(car.x-VINFAST_X)).toBeGreaterThan(4);
  });
});
