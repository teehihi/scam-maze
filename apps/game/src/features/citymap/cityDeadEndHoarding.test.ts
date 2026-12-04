import { describe, expect, it } from "vitest";
import { generateCity } from "./cityGen";
import { buildCitySurface } from "./citySurface";
import { planCityDeadEndCaps, planVinfastCurbHoarding } from "./cityDeadEndHoarding";
import { SHOWROOM_LOT } from "./cityAuthoredSiteBounds";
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
  it("turns the exposed flank before the open VF lot and will not bridge a public lane", () => {
    const flank = { x0: 149.8, x1: 157, z0: -65.2, z1: -52 };
    const surface = buildCitySurface(city,{protectedSolids:[tower,wall]});
    const testCity = { ...city, buildings: [flank] };
    const clear = {
      onSurface: (x: number, z: number, kind?: "asphalt" | "sidewalk") =>
        x >= 127 && x < 150 && z > -65.3 && z < -54 ? false : surface.onSurface(x,z,kind),
    };
    const [fence] = planCityDeadEndCaps(testCity,clear,[tower,wall]);
    expect(fence.bounds.x1).toBeLessThan(SHOWROOM_LOT.x0);
    expect(fence.bounds.x1).toBeGreaterThan(128);
    expect(fence.returnBounds?.x1).toBeLessThan(SHOWROOM_LOT.x0);
    expect(fence.returnBounds?.z1).toBeGreaterThan(-61);
    expect(fence.signX).toBe(120);
    expect(fence.bounds.z0).toBeGreaterThan(-65.4);
    const withCrossLane = {
      onSurface: (x: number, z: number, kind?: "asphalt" | "sidewalk") => x > 128.2 && x < 129.6 || clear.onSurface(x,z,kind),
    };
    expect(planCityDeadEndCaps(testCity,withCrossLane,[tower,wall])[0].bounds.x1).toBe(128);
  });
  it("keeps both local hoardings after the distant Thị Nghè bank bend",()=>{
    const surface=buildCitySurface(city,{protectedSolids:[tower,wall]});
    const moved={...city,streets:city.streets.map(street=>street.id==="st-x-120"
      ? {...street,points:[street.points[0],[111.65,-309],[120,-232],street.points[1]] as [number,number][]}
      : street)};
    const closed=planVinfastCurbHoarding(city,surface,[]);
    expect(closed).not.toBeNull();
    expect(planVinfastCurbHoarding(moved,surface,[])).toEqual(closed);
    expect(planCityDeadEndCaps(moved,surface,[tower,wall])).toEqual(planCityDeadEndCaps(city,surface,[tower,wall]));
  });
  it("does not fence a road once its obstruction or alignment changes",()=>{
    const unblocked=buildCitySurface(city,{protectedSolids:[tower]});
    expect(planCityDeadEndCaps(city,unblocked,[tower])).toEqual([]);
    expect(planCityDeadEndCaps(city,unblocked,[tower,wall])).toEqual([]);
  });
});
