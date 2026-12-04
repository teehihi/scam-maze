import { beforeAll, describe, expect, it } from "vitest";
import { SaigonRoadGraph } from "../testbus/openworld/traffic/roadGraph";
import { generateCity, type City } from "./cityGen";
import { buildSaigonLayout, restoreCityLayout } from "./cityLayoutData";
import { buildCitySurface } from "./citySurface";
import { extendTrafficGraph } from "./cityTraffic";
import { auditCityUrbanNetwork } from "./cityUrbanAudit";
import { planCityWaterfrontPilot, WATERFRONT_ACCESS_ID, WATERFRONT_ACCESS_NAME, WATERFRONT_SPOKE_IDS } from "./cityWaterfrontPilot";

const alleyId = "hem-h-685-23-50";

describe("Saigon waterfront access", () => {
  let baseline: City, city: City;
  beforeAll(() => {
    baseline = generateCity(undefined, {
      realWorld: true, apartmentClearance: true, reserveVinfastShowroom: true,
      urbanStandardization: true, lttSouthSetback: true, lttPerimeterLink: true, thiNgheBridgeCleanup:true,thiNgheSouthCollector:true,thiNgheNorthCollector:true,
    });
    city = buildSaigonLayout([]);
  }, 30_000);

  it("closes two bank dead ends while preserving other streets and authored landmarks", () => {
    const changed = new Set([...WATERFRONT_SPOKE_IDS, alleyId]);
    expect(city.streets).toHaveLength(baseline.streets.length + 1);
    expect(city.streets.filter(s => !changed.has(s.id) && s.id !== WATERFRONT_ACCESS_ID))
      .toEqual(baseline.streets.filter(s => !changed.has(s.id)));
    expect(city.core).toEqual(baseline.core);
    expect(city.start).toEqual(baseline.start);
    expect(city.anchors).toEqual(baseline.anchors);
    expect(city.pois.filter(p => p.tier === "venue")).toEqual(baseline.pois.filter(p => p.tier === "venue"));
    expect(city.apartmentClearance).toEqual(baseline.apartmentClearance);
    expect(city.water).toEqual(baseline.water);

    const streetIds = new Set<string>([...WATERFRONT_SPOKE_IDS, WATERFRONT_ACCESS_ID]);
    const oldEnds = baseline.urbanRoadPlan!.ends;
    const ends = city.urbanRoadPlan!.ends;
    expect(oldEnds.filter(e => streetIds.has(e.streetId) && e.end === "end").map(e => e.kind))
      .toEqual(["unresolved", "unresolved"]);
    expect(ends.filter(e => streetIds.has(e.streetId)).map(e => e.kind)).toEqual(Array(6).fill("junction"));
    expect(ends.filter(e => e.kind === "unresolved").every(e => oldEnds.some(old =>
      old.streetId === e.streetId && old.end === e.end && old.kind === "unresolved"))).toBe(true);

    const junctions = (c: City) => c.urbanRoadPlan!.junctions.filter(j => j.arms.some(a => a.streetId === WATERFRONT_ACCESS_ID));
    expect(junctions(city).map(j => j.kind).sort()).toEqual(["T", "bend", "bend"]);
    expect(junctions(restoreCityLayout(city))).toEqual(junctions(city));
  });

  it("lays dry continuous asphalt, with four usable vehicle turns and no change to the Bus 06 connector", () => {
    const surface = buildCitySurface(city, { coreAttached: true });
    const access = city.streets.find(s => s.id === WATERFRONT_ACCESS_ID)!;
    const [[x, north], [, south]] = access.points;
    expect(x).toBe(713);
    expect(access.widthM).toBe(8);
    for (let z = north + 0.5; z < south - 0.5; z += 1) {
      expect([x - 3.5, x, x + 3.5].every(u => surface.onSurface(u, z))).toBe(true);
      expect(surface.onSurface(719.8, z)).toBe(false);
    }
    for (const z of [north, south]) {
      expect(surface.onSurface(x - 1, z)).toBe(true);
      expect(surface.onSurface(719.8, z)).toBe(false);
    }
    const connect = (layout: City, paved: typeof surface) => {
      const graph = new SaigonRoadGraph();
      const network = extendTrafficGraph(graph, layout, {
        near: { x: 0, z: -60 },
        hasAsphalt: paved.onSurface,
        hasSidewalk: (u, z) => paved.onSurface(u, z, "sidewalk"),
      });
      return { graph, network };
    };
    const { graph, network } = connect(city, surface);
    const stable = connect(baseline, buildCitySurface(baseline, { coreAttached: true }));
    const busSignature = ({ graph, network }: typeof stable) => {
      const bus = network.bus06Connector!;
      const edges = [...bus.edgeIds, ...bus.cityEdgeIds].map(id => {
        const edge = graph.edges.get(id)!;
        return { streetName: edge.streetName, start: edge.start, end: edge.end };
      });
      return { streetId: bus.streetId, surveyTailAligned: bus.surveyTailAligned,
        outboundPath: bus.outboundPath, returnPath: bus.returnPath, edges };
    };
    expect(busSignature({ graph, network })).toEqual(busSignature(stable));
    const bankEdges = network.edgeIds.filter(id => graph.edges.get(id)?.streetName === WATERFRONT_ACCESS_NAME);
    expect(bankEdges).toHaveLength(2);
    for (const id of bankEdges) {
      const allTurns = [...graph.turns.values()];
      const turnIn = allTurns.filter(t => t.toEdgeId === id);
      const turnOut = allTurns.filter(t => t.fromEdgeId === id);
      expect(turnIn).toHaveLength(1);
      expect(turnOut).toHaveLength(1);
      expect(bankEdges).not.toContain(turnIn[0].fromEdgeId);
      expect(bankEdges).not.toContain(turnOut[0].toEdgeId);
    }
    expect(network.edgeIds.some(id => graph.edges.get(id)?.streetName === "Hẻm 403")).toBe(false);
    expect(auditCityUrbanNetwork({ city, surface, graph, network }).issues.filter(i =>
      i.severity === "error" && i.x >= 702 && i.z >= north - 9 && i.z <= south + 9)).toEqual([]);
  }, 30_000);

  it("leaves the layout alone if the survey crosses a newly protected parcel", () => {
    const propsBefore = baseline.props.length;
    const streetsBefore = baseline.streets.length;
    expect(planCityWaterfrontPilot({
      ...baseline, protectedBounds: [{ x0: 712, x1: 714, z0: 0, z1: 2 }],
      propBounds: p => ({ x0: p.x - 1, x1: p.x + 1, z0: p.z - 1, z1: p.z + 1 }),
    })).toBeNull();
    expect(baseline.props).toHaveLength(propsBefore);
    expect(baseline.streets).toHaveLength(streetsBefore);
  });
});
