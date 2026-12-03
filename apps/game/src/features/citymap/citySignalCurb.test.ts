import { describe, expect, it } from "vitest";
import { CALMETTE_FOOTPRINT_HALF_SIZE, calmetteFarSideSignal, selectGeneratedSignalSite } from "./citySignalCurb";
import { generateCity } from "./cityGen";
import { buildSaigonLayout } from "./cityLayoutData";
import { planCrossingLandings } from "./cityRoadFurnitureClearance";
import { buildCitySurface } from "./citySurface";
import { buildCityMesh } from "./cityMesh";
import { extendTrafficGraph } from "./cityTraffic";
import { coreWorldBuildingFootprints } from "./coreWorldFootprints";
import { SaigonRoadGraph, SaigonTrafficManager } from "../testbus/openworld/traffic";
import { distanceToSegment, deriveSignalApproaches, signalBasePosition } from "../testbus/openworld/world/signalPlacement";
import { signalModelLayout } from "../testbus/openworld/world/signalBuilder";

describe("Sài Gòn curb-side traffic signals", () => {
  it("controls the existing four zebra approaches northeast of Sông Xanh without blocking their landings", () => {
    const city = buildSaigonLayout([]);
    const protectedSolids = coreWorldBuildingFootprints(city.core.x, city.core.z);
    const surface = buildCitySurface(city, { coreAttached: true, protectedSolids });
    const traffic = new SaigonTrafficManager();
    const { graph } = traffic;
    const extension = extendTrafficGraph(graph, city, {
      near: {x: 0, z: -60}, hasAsphalt: surface.onSurface,
      hasSidewalk: (x, z) => surface.onSurface(x, z, "sidewalk"),
    });
    const junction = [...graph.intersections.values()].find(node => node.name.includes("Calmette") &&
      node.name.includes("Lê Lợi") && Math.hypot(node.center.x - 266.69, node.center.z - 9.02) < .5)!;
    expect(junction).toBeDefined();
    expect(extension.signalizedIntersectionIds).toContain(junction.id);
    expect(junction.crosswalkIds).toHaveLength(4);
    expect([...graph.intersections.values()].find(node => Math.hypot(node.center.x - 400, node.center.z - 9.02) < .5)?.signalized)
      .toBe(false);
    expect(traffic.registerCityIntersections(extension.intersectionIds)).toBe(extension.signalizedIntersectionIds.length);
    traffic.signals.update(1);
    expect(traffic.signals.getSnapshot(junction.id)).toMatchObject({ ns: { lamp: "green" }, ew: { lamp: "red" } });
    traffic.signals.update(22);
    expect(traffic.signals.getSnapshot(junction.id)).toMatchObject({ ns: { lamp: "red" }, ew: { lamp: "red" }, allRed: true });
    traffic.signals.update(25);
    expect(traffic.signals.getSnapshot(junction.id)).toMatchObject({ ns: { lamp: "red" }, ew: { lamp: "green" } });

    const incoming = [...graph.edges.values()].find(edge => edge.toNode === junction.id && edge.axis === "ew" &&
      edge.outgoingTurns.some(id => graph.turns.get(id)?.kind === "straight"))!;
    expect(incoming).toBeDefined();
    const car = traffic.spawnVehicle({ id: "calmette-signal-approach", edgeId: incoming.id, category: "car",
      s: incoming.length - 12.2, speed: 5, halfWidth: .92, halfLength: 2.2 });
    car.nextTurnId = incoming.outgoingTurns.find(id => graph.turns.get(id)?.kind === "straight")!;
    const input = { dt: .05, wetness: 0, playerX: car.x, playerZ: car.z, playerY: 3, playerYaw: 0 };
    for (let step = 0; step < 6.5 / input.dt; step++) {
      traffic.step(input);
      expect(car.s + car.halfLength).toBeLessThanOrEqual(incoming.length + 1e-6);
      expect(car.onTurn).toBe(false);
    }
    expect(car.speed).toBeLessThan(.1);
    for (let step = 6.5 / input.dt; step < 30 / input.dt && car.edgeId === incoming.id && !car.onTurn; step++) {
      traffic.step(input);
    }
    expect(car.onTurn || car.edgeId !== incoming.id).toBe(true);

    const crosswalks = extension.crosswalkIds.flatMap(id => graph.crosswalks.get(id) ?? []);
    const crossings = planCrossingLandings(crosswalks, surface);
    const mesh = buildCityMesh(city, { surface, protectedSolidRects: protectedSolids, streetCrossings: crossings });
    const solids = [...city.buildings.filter(b => !b.walkable), ...protectedSolids, ...mesh.poleSolids, ...mesh.medianSolids];
    const poles: Array<{ x: number; z: number }> = [];
    const approaches = deriveSignalApproaches(graph).filter(a => a.intersectionId === junction.id);
    expect(approaches).toHaveLength(4);
    for (const approach of approaches) {
      const canPlace = (x: number, z: number, radius: number) => {
        const foot = { x0: x - radius, x1: x + radius, z0: z - radius, z1: z + radius };
        return surface.onSidewalkFootprint(foot) && !surface.intersectsReservation(foot) &&
          !crossings.hitsLanding(foot) && !solids.some(r => foot.x0 < r.x1 && foot.x1 > r.x0 &&
            foot.z0 < r.z1 && foot.z1 > r.z0) && !poles.some(p => Math.hypot(x - p.x, z - p.z) < 1.2);
      };
      const original = signalBasePosition(approach);
      const site = selectGeneratedSignalSite(graph, approach, original, canPlace);
      expect(site).toEqual({ ...original, out: 0, radius: .28 });
      expect(surface.onSurface(site!.x, site!.z, "asphalt")).toBe(false);
      for (const id of junction.crosswalkIds) {
        const walk = graph.crosswalks.get(id)!;
        expect(distanceToSegment(site!, walk.a, walk.b)).toBeGreaterThan(walk.halfWidth);
      }
      poles.push(site!);
    }
  });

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
