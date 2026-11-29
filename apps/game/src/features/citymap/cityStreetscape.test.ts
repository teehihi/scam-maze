import { describe, expect, it } from "vitest";
import { generateCity } from "./cityGen";
import { buildQ10PocketPark, medianPlantings } from "./cityPocketPark";
import { buildCityMesh } from "./cityMesh";
import { FACADE_BAND_UV, q10FacadeBands } from "./cityFacadeBands";
import { buildCityStreetscape } from "./cityStreetscape";
import { buildCitySurface, partitionSidewalkPaving, q10ApronUV } from "./citySurface";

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
    const charger = batterySites[0];
    const front = { x: -Math.sin(charger.yaw), z: -Math.cos(charger.yaw) };
    expect(front.z).toBeLessThan(-0.99);
    expect(surface.onSurface(charger.x + front.x, charger.z + front.z, "sidewalk")).toBe(true);
    expect(q10ApronUV(2, -3)).toEqual([1.32, 1.98]);
    expect([...solids,...bins.map(({bounds})=>bounds)].every((r)=>surface.onSidewalkFootprint(r) && !surface.intersectsReservation(r))).toBe(true);
    const nearQ9 = (p: { x: number; z: number }) => p.x > 128 && p.x < 190 && Math.abs(p.z+76)<11;
    const markings=paint.filter(nearQ9);
    for(const z of [-79,-76.15,-75.85,-73]) {
      expect(markings.some((p)=>Math.abs(p.z-z)<0.01),String(z)).toBe(true);
    }
    expect(kerbs.some(nearQ9)).toBe(true);
    const mesh=buildCityMesh(city,{surface});
    const park = buildQ10PocketPark(city, surface);
    expect(park.lawn).toHaveLength(1);
    expect(park.trees.length).toBeGreaterThanOrEqual(7);
    expect(park.models.filter((model) => model.kind === "park-bench")).toHaveLength(4);
    expect(park.models.filter((model) => model.kind === "street-lamp")).toHaveLength(5);
    expect(park.solids.every((r) => !surface.intersectsReservation(r))).toBe(true);
    const entries = park.paths.flat().filter(([,z]) => z > -86.4);
    expect(entries.some(([x]) => x < 192)).toBe(true);
    expect(entries.some(([x]) => x > 236)).toBe(true);
    expect(park.paths.some((poly) => poly.length > 12)).toBe(true);
    expect(park.beds).toHaveLength(7);
    const bananas = park.models.filter(({kind}) => kind === "tee-banana");
    expect(bananas).toHaveLength(3);
    expect(bananas.every(({scale, collider}) => (scale ?? 0) >= 1.5 &&
      collider && !surface.intersectsReservation(collider))).toBe(true);
    const bamboo = park.models.filter(({kind}) => kind === "tee-bamboo" || kind === "bamboo-clump");
    expect(bamboo.filter(({kind}) => kind === "tee-bamboo")).toHaveLength(2);
    expect(bamboo.length).toBeGreaterThanOrEqual(12);
    expect(bamboo.every((p) => bamboo.some((q) => q !== p &&
      Math.hypot(q.x - p.x, q.z - p.z) < 1.8))).toBe(true);
    for (const [kind, minimum] of [["marigold-edging-row", 25], ["red-rose-bush", 17]] as const) {
      expect(park.models.filter(m => m.kind === kind).length, kind).toBeGreaterThanOrEqual(minimum);
    }
    for (const kind of ["playground-slide-tower", "playground-two-seat-swing", "tree-fern", "bamboo-clump"] as const) {
      const models = park.models.filter((model) => model.kind === kind);
      expect(models.length, kind).toBeGreaterThan(0);
      expect(models.every(({ collider }) => collider && !surface.intersectsReservation(collider)), kind).toBe(true);
    }
    expect(park.playSurface).toHaveLength(1);
    const plantings = medianPlantings(mesh.medians.slice(0, 5), false);
    expect(plantings.length).toBeGreaterThan(10);
    expect(plantings.every((p) => p.scale < 0.15 && mesh.medianSolids.some((r) =>
      p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1))).toBe(true);
    const panels=mesh.facadePanels;
    expect(mesh.corridorFrontage.some((p)=>p.x>140 && p.x<290 && p.y===2.74 && Math.max(p.sx,p.sz)>.8)).toBe(true);
    const upper = panels.filter((p) => p.band === "upper" && p.x > 128 && p.x < 240 && Math.abs(p.z + 76) < 40);
    expect(upper.length).toBeGreaterThan(2);
    expect(upper.every((p) => p.sy >= 2.05 && p.sy <= 4)).toBe(true);
    expect(new Set(panels.map(({tile})=>tile)).size).toBe(6);
    expect(panels.filter((p)=>p.x>128 && p.x<240 && Math.abs(p.z+76)<40).length).toBeGreaterThan(2);
    expect(panels.filter((p)=>p.x>128 && p.x<180 && Math.abs(p.z+76)<44 && p.ry === -Math.PI/2).length).toBeGreaterThan(3);
  },20_000);
});

it("keeps the shop at ground level and continues real facade texture to the roof", () => {
  expect(q10FacadeBands(3.9).map((b) => b.kind)).toEqual(["ground"]);
  expect(q10FacadeBands(6.2).map((b) => b.kind)).toEqual(["ground", "upper"]);
  for (const [height, upperFloors] of [[8.5, 2], [11, 3], [14, 4]]) {
    const bands = q10FacadeBands(height);
    expect(bands[0].kind).toBe("ground");
    expect(bands[0].height).toBe(3.25);
    expect(bands.filter((b) => b.kind === "upper")).toHaveLength(upperFloors);
    for (let i = 1; i < bands.length; i++) {
      expect(bands[i].bottom).toBeCloseTo(bands[i - 1].bottom + bands[i - 1].height);
    }
    const top = bands[bands.length - 1];
    expect(top.bottom + top.height).toBeCloseTo(height - 0.18);
  }
  expect(FACADE_BAND_UV.upper[0]).toBeGreaterThanOrEqual(FACADE_BAND_UV.ground[1]);
});
