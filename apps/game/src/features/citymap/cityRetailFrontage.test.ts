import { describe, expect, it } from "vitest";
import { buildSaigonLayout } from "./cityLayoutData";
import { buildCityMesh } from "./cityMesh";
import { buildCitySurface } from "./citySurface";
import { CITY_RETAIL_DEPTH, CITY_RETAIL_MAX_BAYS, planCityRetailBay } from "./cityRetailFrontage";
import { buildCityRetailSurfaceGeometry } from "./cityRetailSurfaceGeometry";
import type { CityBuilding, CitySide } from "./cityGen";

const lot = (facing: CitySide = "s", kind = "shop", extra: Partial<CityBuilding> = {}): CityBuilding => ({
  id: "test", district: "test", x0: -3, x1: 3, z0: -3, z1: 3, facing, kind,
  floors: 3, heightM: 9.5, on: "street", ...extra,
});
const opts = { offset: 0, width: 4.2, facadeHeight: 3.25, variation: 0 };

describe("live corridor ground-floor retail", () => {
  it("keeps shop formats distinct and projects within a bounded, consistent street-facing envelope", () => {
    const cases = [
      ["n", 0, -1, Math.PI], ["s", 0, 1, 0],
      ["w", -1, 0, -Math.PI/2], ["e", 1, 0, Math.PI/2],
    ] as const;
    for (const [side, dx, dz, yaw] of cases) {
      const bay = planCityRetailBay(lot(side), opts)!;
      expect(bay.sign.yaw).toBe(yaw);
      expect(bay.sign.x * dx + bay.sign.z * dz).toBeGreaterThan(3);
      const outer = side === "s" ? bay.bounds.z1 : side === "n" ? -bay.bounds.z0 :
        side === "e" ? bay.bounds.x1 : -bay.bounds.x0;
      expect(outer).toBeCloseTo(3 + CITY_RETAIL_DEPTH);
      for (const part of bay.parts) {
        expect(part.x * dx + part.z * dz + part.sz / 2).toBeLessThanOrEqual(outer);
      }
    }
    const shapes = ["cafe","food","shop","repair"].map(kind => planCityRetailBay(lot("s",kind), opts)!);
    expect(new Set(shapes.map(x => x.sign.tile)).size).toBe(4);
    expect(new Set(shapes.map(x => x.parts.map(({sx,sy,sz}) => [sx,sy,sz].join()).join("|"))).size).toBe(4);
    const solid = buildCityRetailSurfaceGeometry(shapes.flatMap(x => [x.sign,x.display]));
    expect(solid.index?.count).toBe(12 * shapes.length);
    expect(solid.getAttribute("position").count).toBe(8 * shapes.length);
    // Disjoint UV halves avoid corrupting the fascia with another display tile.
    const uv = solid.getAttribute("uv");
    expect(uv.getY(0)).toBeGreaterThan(.5);
    expect(uv.getY(4)).toBeLessThan(.5);
    expect(solid.getAttribute("uv").array.every(v => v > 0 && v < 1)).toBe(true);
    solid.dispose();
  });

  it("does not convert narrow bays, residences, landmark anchors, closed shops or non-street frontage", () => {
    expect(planCityRetailBay(lot("s","house"), opts)).toBeNull();
    expect(planCityRetailBay(lot("s","cafe",{anchor:"bitexco"}), opts)).toBeNull();
    expect(planCityRetailBay(lot("s","cafe",{shuttered:true}), opts)).toBeNull();
    expect(planCityRetailBay(lot("s","food",{on:"court"}), opts)).toBeNull();
    expect(planCityRetailBay(lot("s","shop"), {...opts,width:2.9})).toBeNull();
  });

  it("uses only actual open business bays, preserving the designated streets and entrances", () => {
    const city = buildSaigonLayout([]);
    const surface = buildCitySurface(city, {coreAttached:true});
    const mesh = buildCityMesh(city, {surface});
    const { retailBays: bays } = mesh;
    expect(bays.length).toBeGreaterThan(5);
    expect(bays.length).toBeLessThanOrEqual(CITY_RETAIL_MAX_BAYS);
    // Road clearance can remove storefront candidates. Require useful variety,
    // but never manufacture a shop category to fill a fixture quota.
    expect(new Set(bays.map(b => b.kind)).size).toBeGreaterThanOrEqual(3);
    for (const bay of bays) {
      const source = city.buildings.find(b => b.id === bay.buildingId);
      expect(source?.kind).toBe(bay.kind);
      expect(source?.facing).toBeDefined();
      expect(bay.sign.x).toBeGreaterThan(125);
      expect(bay.sign.x).toBeLessThan(313);
      expect(surface.intersectsReservation(bay.bounds)).toBe(false);
      expect(bay.parts.every(p => mesh.corridorFrontage.includes(p))).toBe(true);
    }
  }, 20_000);
});
