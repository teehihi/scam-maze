import { describe, expect, it } from "vitest";
import { generateCity } from "./cityGen";
import { buildCitySurface } from "./citySurface";
import { planCityDeadEndCaps } from "./cityDeadEndHoarding";
import { D32_EAST_CENTER_Z, D32_EAST_LINK_ID } from "./roadSpec";

describe("verified closed road spur beside Long Q9",()=>{
  const tower={x0:95.95,x1:114.05,z0:-61.55,z1:-46.45};
  const wall={x0:107.9,x1:124.1,z0:-35.1,z1:-16.9};
  const city=generateCity(undefined,{protectedSolidRects:[tower,wall]});
  it("caps the spur immediately behind the 3/2 sidewalk, preserving the pedestrian path and through road",()=>{
    const surface=buildCitySurface(city,{protectedSolids:[tower,wall]});
    const caps=planCityDeadEndCaps(city,surface,[tower,wall]);
    expect(caps).toHaveLength(1);
    const {bounds}=caps[0];
    expect(bounds.x0).toBeLessThan(114);
    expect(bounds.x1).toBeGreaterThan(126);
    expect(bounds.z0).toBeGreaterThan(-65.4);
    expect(bounds.z1).toBeLessThan(-64.5);
    expect(bounds.z1).toBeLessThan(wall.z0-20);
    expect(surface.onSurface(155,D32_EAST_CENTER_Z)).toBe(true);
    expect(city.streets.find(s=>s.id===D32_EAST_LINK_ID)?.points[0]).toEqual([128,D32_EAST_CENTER_Z]);
  });
  it("does not fence a road once its obstruction or alignment changes",()=>{
    const unblocked=buildCitySurface(city,{protectedSolids:[tower]});
    expect(planCityDeadEndCaps(city,unblocked,[tower])).toEqual([]);
    expect(planCityDeadEndCaps(city,unblocked,[tower,wall])).toEqual([]);
  });
});
