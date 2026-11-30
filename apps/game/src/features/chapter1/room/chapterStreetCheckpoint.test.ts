import { Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { makePlayerPlacement } from "../../../game/saves/playerPlacement";
import type { OpenWorldEngine } from "../../testbus/openworld/world/OpenWorldEngine";
import { checkpointStreetFeet, restoreStreetFeet, validateStreetFeet } from "./chapterStreetCheckpoint";

function fixture() {
  const world = {
    feet: new Vector3(410.275, .16, -170.982),
    onBus: false,
    benchSeat: null as object | null,
    cityBounds: { x0: -500, x1: 500, z0: -500, z1: 500 },
    citySolids: [{ x0: 413, x1: 430, z0: -180, z1: -169 }],
    solidsGround: [{ x0: 5, x1: 8, z0: -7, z1: -2 }],
    solidsUpper: [],
    getFloorHeight: (_x: number, _z: number, y: number) => y > 2 ? 3.2 : .16,
    districts: { isWithinOpenWorld: (x: number, z: number) => Math.abs(x) < 50 && Math.abs(z) < 50 },
    enterPlay: vi.fn(),
  };
  return { world, adapter: world as unknown as OpenWorldEngine };
}
describe("Chapter 1 street pose", () => {
  it("restores the exact feet and facing, preserving the correct floor after the embedded handoff", () => {
    const { world, adapter } = fixture();
    const placed = makePlayerPlacement(world.feet, "saigon", -1.77, .32);
    world.feet.set(0, 0, 0);
    expect(restoreStreetFeet(adapter, placed)).toBe(world.feet);
    expect(world.feet.toArray()).toEqual(placed.position);
    expect(world.enterPlay).toHaveBeenCalledWith(expect.any(Vector3), -1.77, .32);
  });

  it("rejects an authored solid, expansion solid, unknown placement, closed doorway or floating height", () => {
    const { adapter } = fixture();
    for (const point of [
      { x: 5.2, y: .16, z: -3 }, { x: 413.1, y: .16, z: -174 }, { x: 555, y: .16, z: -14 },
      { x: 23.2, y: 3.2, z: -14.64 }, { x: 0, y: 120, z: 0 },
    ]) expect(validateStreetFeet(adapter, point)).toBe(false);
    expect(validateStreetFeet(adapter, { x: 23.2, y: 3.2, z: -14.2 })).toBe(true);
  });

  it("captures neither the bus, Super Cub nor bench while retaining on-foot positions", () => {
    const { world, adapter } = fixture();
    expect(checkpointStreetFeet(adapter, false)).toBe(world.feet);
    expect(checkpointStreetFeet(adapter, true)).toBeUndefined();
    world.onBus = true;
    expect(checkpointStreetFeet(adapter, false)).toBeUndefined();
    world.onBus = false;
    world.benchSeat = {};
    expect(checkpointStreetFeet(adapter, false)).toBeUndefined();
  });
});
