import { describe, expect, it } from "vitest";
import type { CityStreet } from "./cityGen";
import { makeTransitionClearance } from "./cityTransitionClearance";
import { sidewalkWidthOf } from "./roadSpec";

const street: CityStreet = { id: "fixture", name: "Fixture", klass: "street", widthM: 8, points: [[-20, 0], [32, 0], [60, 25]] };
const buildings = [{ x0: 32, x1: 36, z0: -33, z1: -28, walkable: true }];
const water = [{ x0: -64, x1: -55, z0: -33, z1: -25 }];
const props = [{ x: 32, z: 32 }];
const clearance = makeTransitionClearance({ buildings, water, streets: [street] }, props);

describe("transition belt spatial clearance", () => {
  it("preserves exact thin overlaps and ignores touching edges, including across negative cells", () => {
    expect(clearance.blockedBySolid(31, -32, 1)).toBe(false);
    expect(clearance.blockedBySolid(31.0001, -32, 1)).toBe(true);
    expect(clearance.blockedBySolid(-65, -32, 1)).toBe(false);
    expect(clearance.blockedBySolid(-64.9999, -32, 1)).toBe(true);
    expect(clearance.blockedBySolid(33, -32, 0.3)).toBe(true);
  });

  it("treats the road and sidewalk separately and keeps all widths valid on the second segment", () => {
    const asphaltEdge = 4 + 0.5;
    const sidewalkEdge = asphaltEdge + sidewalkWidthOf(street);
    expect(clearance.blockedByStreet(16, asphaltEdge, .5, false)).toBe(true);
    expect(clearance.blockedByStreet(16, asphaltEdge + .0001, .5, false)).toBe(false);
    expect(clearance.blockedByStreet(16, asphaltEdge + .0001, .5, true)).toBe(true);
    expect(clearance.blockedByStreet(16, sidewalkEdge + .0001, .5, true)).toBe(false);
    expect(clearance.blockedByStreet(46, 12.5, .5, false)).toBe(true);
    expect(clearance.blockedByStreet(46, 25, .5, true)).toBe(false);
  });

  it("preserves circular furniture clearance without blocking the whole candidate square", () => {
    expect(clearance.blockedByProp(34, 34, 1)).toBe(true);
    expect(clearance.blockedByProp(35, 35, 1)).toBe(false);
    expect(clearance.blockedByProp(35.201, 32, 1)).toBe(false);
  });
});
