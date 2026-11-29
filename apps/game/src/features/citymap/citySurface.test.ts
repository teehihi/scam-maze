import { describe, expect, it } from "vitest";
import { generateCity, type City, type CityStreet } from "./cityGen";
import { buildCityMesh } from "./cityMesh";
import { buildCitySurface } from "./citySurface";
import { D32_EAST_LINK_ID, D32_EAST_ROAD_END_X, D32_EAST_CENTER_Z } from "./roadSpec";

const street = (id: string, points: Array<[number, number]>, widthM: number): CityStreet =>
  ({ id, name: id, points, widthM, klass: "street" });
const mock = (streets: CityStreet[]): Pick<City, "streets" | "water" | "core"> =>
  ({ streets, water: [], core: { x: 0, z: 0, x0: 0, x1: 0, z0: 0, z1: 0 } as City["core"] });

describe("canonical Saigon ground surfaces", () => {
  it("covers full junctions, diagonal approaches and render-cell seams", () => {
    const surface = buildCitySurface(mock([
      street("avenue", [[-130, 0], [130, 0]], 18),
      street("T arm", [[0, 0], [0, 95]], 8),
      street("diagonal", [[-65, -40], [-65, 0], [12, 47]], 7),
    ]), { authoredBounds: [] });
    expect(surface.audit().missing).toEqual([]);
    for (const [x, z] of [[-64, 1], [64, 8], [-3.8, 9], [3.8, 12], [-2.5, 0.1]]) {
      expect(surface.onSurface(x, z)).toBe(true);
      expect(surface.onSurface(x, z, "sidewalk")).toBe(false);
    }
    expect(surface.onSurface(4.7, 26, "sidewalk")).toBe(true);
  });

  it("clips only the intersecting piece and keeps the opposite half drivable", () => {
    const surface = buildCitySurface(mock([street("split", [[-90, 0], [90, 0]], 10)]), {
      authoredBounds: [{ x0: -90, x1: -20, z0: -8, z1: 8 }],
      protectedSolids: [{ x0: 12, x1: 18, z0: 2, z1: 11 }],
    });
    expect(surface.onSurface(-21, 0)).toBe(false);
    expect(surface.onSurface(-19.99, 3)).toBe(true);
    expect(surface.onSurface(15, 3)).toBe(false);
    expect(surface.onSurface(15, -3)).toBe(true);
    expect(surface.onSurface(20, 3)).toBe(true);
    expect(surface.audit().missing).toEqual([]);
    expect(surface.audit().blocked.length).toBeGreaterThan(0);
  });

  it("clips park grass and walkways off the final paving across render cells", () => {
    const surface=buildCitySurface(mock([street("through",[[20,0],[110,0]],12)]),{authoredBounds:[]});
    const pieces=surface.clipGroundOverlay({x0:50,x1:80,z0:-18,z1:18});
    expect(pieces.length).toBeGreaterThanOrEqual(2);
    expect(pieces.every((p)=>p.every(([,z])=>z>=7.59)||p.every(([,z])=>z<=-7.59))).toBe(true);
    const clippedArea=pieces.reduce((sum,p)=>sum+Math.abs(p.reduce((a,[x,z],i)=>{
      const [xx,zz]=p[(i+1)%p.length];
      return a+x*zz-xx*z;
    },0))/2,0);
    expect(clippedArea).toBeCloseTo(30*(36-15.2),5);
    expect(surface.onSurface(65,0)).toBe(true);
  });

  it("sews the true 3/2 asphalt just past Long Q9 to the next generated street", () => {
    const city = generateCity(undefined, { realWorld: true });
    const road = city.streets.find((street) => street.id === D32_EAST_LINK_ID)!;
    expect(road.points[0]).toEqual([D32_EAST_ROAD_END_X, D32_EAST_CENTER_Z]);
    const surface = buildCitySurface(city, { coreAttached: true });
    for (let x = D32_EAST_ROAD_END_X + 0.02; x < road.points.at(-1)![0]; x += 1) {
      for (const z of [-81.5, -79, -76, -73, -70.5]) expect(surface.onSurface(x, z)).toBe(true);
    }
    expect(surface.onSurface(127.95, -76)).toBe(false); // Authored renderer still owns this side.
    expect(surface.onSurface(128.05, -68.3, "sidewalk")).toBe(true);
    expect(surface.audit().missing.filter(({ streetId }) => streetId === D32_EAST_LINK_ID)).toEqual([]);
    const roadClearance = { x0: 128.1, x1: road.points.at(-1)![0] - 0.1, z0: -82, z1: -70 };
    expect(city.buildings.filter((b) => !b.walkable && b.x0 < roadClearance.x1 && b.x1 > roadClearance.x0
      && b.z0 < roadClearance.z1 && b.z1 > roadClearance.z0)).toEqual([]);
  });

  it("audits the actual seed and does not place rendered utility poles in the reserved lanes", () => {
    const city = generateCity(undefined, { realWorld: true });
    const surface = buildCitySurface(city, { coreAttached: true });
    const result = surface.audit();
    expect(result.samples).toBeGreaterThan(2_000);
    expect(result.missing).toEqual([]);
    const mesh = buildCityMesh(city, { surface });
    expect(mesh.utilityPoles.length).toBeGreaterThan(20);
    expect(mesh.lampEmitters.length).toBe(mesh.poles.length);
    for (const { x, z } of mesh.utilityPoles) {
      expect(surface.intersectsReservation({ x0: x - 0.22, x1: x + 0.22, z0: z - 0.22, z1: z + 0.22 })).toBe(false);
      expect(surface.onSurface(x, z, "sidewalk")).toBe(true);
    }
  });
});
