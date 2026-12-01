import { describe, expect, it } from "vitest";
import { CALMETTE_FOOTPRINT_HALF_SIZE, calmetteFarSideSignal } from "./citySignalCurb";
import { generateCity } from "./cityGen";
import { buildCitySurface } from "./citySurface";
import { buildCityMesh } from "./cityMesh";
import { extendTrafficGraph } from "./cityTraffic";
import { coreWorldBuildingFootprints } from "./coreWorldFootprints";
import { SaigonRoadGraph } from "../testbus/openworld/traffic";
import { distanceToSegment, deriveSignalApproaches, signalBasePosition } from "../testbus/openworld/world/signalPlacement";
import { signalModelLayout } from "../testbus/openworld/world/signalBuilder";

describe("Sài Gòn curb-side traffic signals", () => {
  it("moves the blocked west approach at the southern Lê Lợi × Calmette crossing onto the far curb, clear of zebra strips", () => {
    const city = generateCity(undefined, { realWorld: true, apartmentClearance: true });
    const protectedSolids = coreWorldBuildingFootprints(city.core.x, city.core.z);
    const surface = buildCitySurface(city, { coreAttached: true, protectedSolids });
    const mesh = buildCityMesh(city, { surface, protectedSolidRects: protectedSolids });
    const solids = [...city.buildings.filter(b => !b.walkable), ...protectedSolids, ...mesh.poleSolids, ...mesh.medianSolids];
    const graph = new SaigonRoadGraph();
    extendTrafficGraph(graph, city, {
      near: {x:0,z:-60}, hasAsphalt: surface.onSurface,
      hasSidewalk: (x,z) => surface.onSurface(x,z,"sidewalk"),
    });
    const near = [...graph.intersections.values()].find(
      j => j.signalized && j.name.includes("Lê Lợi") && j.name.includes("Calmette") &&
        Math.hypot(j.center.x - 266.69, j.center.z - 162.64) < .5,
    )!;
    expect(near).toBeDefined();
    const approaches = deriveSignalApproaches(graph);
    const approach = approaches.find(a => a.intersectionId === near.id && a.heading.dx > .99)!;
    const canPlace = ({x,z}:{x:number;z:number}) => {
      const r = CALMETTE_FOOTPRINT_HALF_SIZE;
      const rect = {x0:x-r,x1:x+r,z0:z-r,z1:z+r};
      return surface.onSidewalkFootprint(rect) && !surface.intersectsReservation(rect) && !solids.some(
        r => rect.x0 < r.x1 && rect.x1 > r.x0 && rect.z0 < r.z1 && rect.z1 > r.z0,
      );
    };
    const original = signalBasePosition(approach);
    expect(canPlace(original)).toBe(false);
    const opposite = calmetteFarSideSignal(graph, approach, original, canPlace)!;
    expect(opposite).toBeDefined();
    expect(canPlace(opposite)).toBe(true);
    expect(opposite.x - near.center.x).toBeGreaterThan(6.6);
    expect(opposite.x - near.center.x).toBeLessThan(8.1);
    expect(surface.onSurface(opposite.x, opposite.z-.73, "asphalt")).toBe(true);
    for (const id of near.crosswalkIds) {
      const w = graph.crosswalks.get(id)!;
      expect(distanceToSegment(opposite,w.a,w.b) - w.halfWidth).toBeGreaterThan(.42);
    }
    // One targeted placement. Other directions, and the similarly named
    // intersection farther north, still use the standard sampler.
    expect(approaches.filter(a => calmetteFarSideSignal(graph, a, signalBasePosition(a), canPlace))).toEqual([approach]);
    expect(calmetteFarSideSignal(graph, approach, original, () => false)).toBeUndefined();
  });

  it("fits one head at the centre of a narrow lane without changing the simulation offsets", () => {
    const a = {armLength:3.76, poleLateral:2.6, laneCentres:[1.94,3.26]};
    const narrow = signalModelLayout(a,true);
    expect(narrow.armLength).toBeCloseTo(3.1);
    expect(narrow.laneCentres).toHaveLength(1);
    expect(narrow.laneCentres[0]).toBeCloseTo(2.6);
    expect(narrow.overheadOnly).toBe(true);
    expect(signalModelLayout(a,false)).toEqual({armLength:3.76,laneCentres:[1.94,3.26],overheadOnly:false});
    expect(a.laneCentres).toEqual([1.94,3.26]);
  });
});
