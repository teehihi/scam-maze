import { describe, expect, it } from "vitest";
import { generateCity } from "./cityGen";
import { buildCityMesh } from "./cityMesh";
import { buildCityStreetscape } from "./cityStreetscape";
import { buildCitySurface, partitionSidewalkPaving } from "./citySurface";

describe("Saigon street details use the live surface", () => {
  it("carries the authored paving into the new sidewalk without overlapping the clay paving", () => {
    const p: [number,number][] = [[128,-70],[155,-70],[155,-65.6],[128,-65.6]];
    const split=partitionSidewalkPaving(p);
    expect(split.landing).toHaveLength(1);
    expect(split.street).toHaveLength(1);
    expect(Math.max(...split.landing[0].map(([x])=>x))).toBe(143);
    expect(Math.min(...split.street[0].map(([x])=>x))).toBe(143);
    expect(Math.max(...split.street[0].map(([x])=>x))).toBe(155);
  });
  it("continues Double Yellow and both lane stripes, keeps sidewalk furniture outside traffic, and gives the nearest houses atlas frontage", () => {
    const city=generateCity(undefined,{realWorld:true});
    const surface=buildCitySurface(city,{coreAttached:true});
    const {paint,kerbs,solids,shadeTrees,bins,batterySites}=buildCityStreetscape(city,surface);
    expect(shadeTrees.length).toBeGreaterThanOrEqual(6);
    expect(shadeTrees.some((p)=>p.x>=135 && p.x<154)).toBe(true);
    expect(bins.length).toBeGreaterThan(20);
    expect(batterySites).toHaveLength(1);
    expect(surface.onSurface(batterySites[0].x,batterySites[0].z,"sidewalk")).toBe(true);
    expect([...solids,...bins.map(({bounds})=>bounds)].every((r)=>surface.onSidewalkFootprint(r) && !surface.intersectsReservation(r))).toBe(true);
    const nearQ9 = (p: { x: number; z: number }) => p.x > 128 && p.x < 190 && Math.abs(p.z+76)<11;
    const markings=paint.filter(nearQ9);
    for(const z of [-79,-76.15,-75.85,-73]) {
      expect(markings.some((p)=>Math.abs(p.z-z)<0.01),String(z)).toBe(true);
    }
    expect(kerbs.some(nearQ9)).toBe(true);
    const mesh=buildCityMesh(city,{surface});
    const panels=mesh.facadePanels;
    expect(mesh.corridorFrontage.some((p)=>p.x>140 && p.x<290 && p.y===2.74 && Math.max(p.sx,p.sz)>.8)).toBe(true);
    expect(new Set(panels.map(({tile})=>tile)).size).toBe(6);
    expect(panels.filter((p)=>p.x>128 && p.x<240 && Math.abs(p.z+76)<40).length).toBeGreaterThan(2);
    expect(panels.filter((p)=>p.x>128 && p.x<180 && Math.abs(p.z+76)<44 && p.ry === -Math.PI/2).length).toBeGreaterThan(3);
  },20_000);
});
