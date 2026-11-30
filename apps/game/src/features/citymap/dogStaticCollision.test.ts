import { describe, expect, it } from "vitest";
import { createDogStaticCollision, stepDogToward, STRAY_DOG_CLEARANCE, worldDogCollision, type DogSolid } from "./dogStaticCollision";

describe("Saigon dog collision", () => {
  const wall = { x0: 0, x1: .025, z0: -3, z1: 3 };

  it("sweeps the whole segment through thin walls, in both directions and across index cells", () => {
    const collision = createDogStaticCollision(() => [[wall]]);
    expect(collision.clear({ x: -18, z: 0 }, { x: 18, z: 0 }, 0)).toBe(false);
    expect(collision.clear({ x: 18, z: 0 }, { x: -18, z: 0 }, 0)).toBe(false);
    expect(collision.clear({ x: -18, z: 4 }, { x: 18, z: 4 })).toBe(true);
  });

  it("accounts for the dog's body near the corner and stops spawns inside a house", () => {
    const collision = createDogStaticCollision(() => [[wall]]);
    const close = { x: -.25, z: 0 }, center = { x: .012, z: 0 };
    expect(collision.clear(close, close)).toBe(false);
    expect(collision.clear(center, center, 0)).toBe(false);
    expect(collision.clear({ x: -2, z: 3.45 }, { x: 2, z: 3.45 })).toBe(false);
    expect(collision.clear({ x: -2, z: 3.45 }, { x: 2, z: 3.45 }, 0)).toBe(true);
  });

  it("checks the live expansion and every authored ground wall, including late lot additions", () => {
    const world = { citySolids: [] as DogSolid[], street: { solids: [wall] } };
    const collision = worldDogCollision(world);
    expect(worldDogCollision(world)).toBe(collision);
    expect(collision.clear({ x: -1, z: 0 }, { x: 1, z: 0 })).toBe(false);
    const far = { x: 40, z: 40 };
    expect(collision.clear(far, far)).toBe(true);
    world.citySolids.push({ x0: 38, x1: 42, z0: 38, z1: 42 });
    expect(collision.clear(far, far)).toBe(false);
    world.citySolids = [];
    expect(collision.clear(far, far)).toBe(true);
  });

  it("allows a dog to skirt a corner without traversing even the padded wall edge", () => {
    const collision = createDogStaticCollision(() => [[wall]]);
    const clear = (a: { x: number; z: number }, b: { x: number; z: number }) => collision.clear(a, b);
    const start = { x: -STRAY_DOG_CLEARANCE - .025, z: 2.6 };
    const end = { x: 2, z: 4.1 };
    let p = start;
    for (let i = 0; i < 35; i++) {
      const next = stepDogToward(p, end, .24, clear);
      expect(clear(p, next)).toBe(true);
      p = next;
    }
    expect(p).toEqual(end);
  });
});
