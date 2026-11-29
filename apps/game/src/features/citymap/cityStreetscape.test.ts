import { describe, expect, it } from "vitest";
import { generateCity } from "./cityGen";
import { buildCityMesh } from "./cityMesh";
import { buildCityStreetscape } from "./cityStreetscape";
import { buildCitySurface } from "./citySurface";

describe("Saigon street details use the live surface", () => {
  it("continues Double Yellow and both lane stripes, keeps sidewalk furniture outside traffic, and gives the nearest houses atlas frontage", () => {
    const city=generateCity(undefined,{realWorld:true});
    const surface=buildCitySurface(city,{coreAttached:true});
    const {paint,kerbs,solids}=buildCityStreetscape(city,surface);
    expect(solids.length).toBeGreaterThan(20);
    expect(solids.every((r)=>surface.onSidewalkFootprint(r) && !surface.intersectsReservation(r))).toBe(true);
    const nearQ9 = (p: { x: number; z: number }) => p.x > 128 && p.x < 190 && Math.abs(p.z+76)<11;
    const markings=paint.filter(nearQ9);
    for(const z of [-79,-76.15,-75.85,-73]) {
      expect(markings.some((p)=>Math.abs(p.z-z)<0.01),String(z)).toBe(true);
    }
    expect(kerbs.some(nearQ9)).toBe(true);
    const panels=buildCityMesh(city,{surface}).facadePanels;
    expect(new Set(panels.map(({tile})=>tile)).size).toBe(6);
    expect(panels.filter((p)=>p.x>128 && p.x<240 && Math.abs(p.z+76)<40).length).toBeGreaterThan(2);
    expect(panels.filter((p)=>p.x>128 && p.x<180 && Math.abs(p.z+76)<44 && p.ry === -Math.PI/2).length).toBeGreaterThan(3);
  },20_000);
});
