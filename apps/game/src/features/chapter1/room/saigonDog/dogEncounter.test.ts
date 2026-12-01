import { describe, expect, it, vi } from "vitest";
import { createDogStaticCollision, type DogTraversal } from "../../../citymap/dogStaticCollision";
import { DOG_HEAD_START_SECONDS, DogEncounter, type DogPoint, type EncounterDog } from "./dogEncounter";

const home = { x: 200, z: -90 };
const stray: EncounterDog = { id: "q10-a", position: home };
const at = (offset: number): DogPoint => ({ x: home.x + offset, z: home.z });

function scenario(roll = .5) {
  const bark = vi.fn(), cash = vi.fn();
  const settle = vi.fn((outcome: "escaped" | "bitten", amount: number) => outcome === "escaped" ? amount : -amount);
  const random = vi.fn(() => roll);
  const game = new DogEncounter({ available: () => true, settle }, { bark, cash, random });

  function step(offset: number, seconds = .10, options: { interactable?: boolean; canTravel?: DogTraversal; hasLineOfSight?: DogTraversal } = {}) {
    for (let i = 0; i < Math.ceil(seconds / .10); i++) {
      game.update(.10, { outdoors: true, player: at(offset), dogs: [stray], interactable: true, ...options });
    }
  }
  return { game, settle, bark, cash, step, random };
}

describe("Saigon stray dog side challenge", () => {
  it("does not bark or offer E at a distance; proximity barks once until exit and re-entry", () => {
    const { game, step, bark, settle } = scenario();
    step(8);
    expect(bark).not.toHaveBeenCalled();
    expect(game.interact()).toBe(false);
    step(4, 2);
    expect(bark).toHaveBeenCalledTimes(1);
    expect(game.hud.canProvoke).toBe(false);
    step(1.8, 2);
    expect(bark).toHaveBeenCalledTimes(1);
    expect(game.hud.canProvoke).toBe(true);
    step(7);
    step(4);
    expect(bark).toHaveBeenCalledTimes(2);
    expect(settle).not.toHaveBeenCalled();
  });

  it("starts by E, moves the marker, barks repeatedly, then rolls a new settlement for each completed chase", () => {
    const { game, step, bark, cash, settle, random } = scenario(.999999);
    random.mockReturnValueOnce(.999999).mockReturnValueOnce(0).mockReturnValueOnce(.5);
    step(2);
    expect(game.interact()).toBe(true);
    expect(game.interact()).toBe(false);
    expect(game.hud.marker).toEqual(home);
    step(8, 1.5);
    expect(bark).toHaveBeenCalledTimes(3); // one approach, immediate chase, one repeated bark
    const after = game.hud.marker;
    expect(after?.x).toBeGreaterThan(home.x);
    const farther = (after?.x ?? 0) - home.x + 25;
    step(farther);
    expect(game.hud.marker).toBeNull();
    expect(game.hud.result).toEqual({ outcome: "escaped", amount: 250_000 });
    expect(settle).toHaveBeenCalledExactlyOnceWith("escaped", 250_000);
    expect(cash).toHaveBeenCalledTimes(1);
    step(1, 8);
    expect(game.hud.result).toBeNull();
    expect(game.interact()).toBe(true);
    step(45, DOG_HEAD_START_SECONDS + .2);
    expect(game.hud.result).toEqual({ outcome: "escaped", amount: 100_000 });
    expect(settle).toHaveBeenNthCalledWith(2, "escaped", 100_000);
    expect(cash).toHaveBeenCalledTimes(2);
    expect(game.interact()).toBe(false); // The same chase cannot pay again.
    step(1, 8);
    expect(game.interact()).toBe(true);
    step(.4, DOG_HEAD_START_SECONDS + .2);
    expect(game.hud.result).toEqual({ outcome: "bitten", amount: 438_000 });
    expect(settle).toHaveBeenNthCalledWith(3, "bitten", 438_000);
    expect(cash).toHaveBeenCalledTimes(2);
    step(1, 8);
    expect(settle).toHaveBeenCalledTimes(3);
    expect(random).toHaveBeenCalledTimes(3);
  });

  it.each([[0, 338_000], [.999999, 538_000]])("charges a single exact bite cost: %i", (roll, amount) => {
    const { game, step, settle, cash } = scenario(roll);
    step(1.5);
    expect(game.interact()).toBe(true);
    step(1.5, 1.7);
    expect(game.hud.marker).toBeNull();
    expect(game.hud.result).toEqual({ outcome: "bitten", amount });
    expect(settle).toHaveBeenCalledExactlyOnceWith("bitten", amount);
    expect(cash).not.toHaveBeenCalled();
    step(30, 6);
    expect(settle).toHaveBeenCalledTimes(1);
  });

  it("keeps chasing beyond the old territory and ends at the new boundary", () => {
    const { game, step, settle } = scenario();
    step(2);
    expect(game.interact()).toBe(true);
    // An 8.2 m/s sprint used to clear the 24 m radius on this stretch.
    for (let i = 1; i <= 28; i++) step(2 + i * .82);
    expect(game.hud.marker).not.toBeNull();
    expect(settle).not.toHaveBeenCalled();
    for (let i = 29; i <= 47; i++) step(2 + i * .82);
    expect(game.hud.marker).toBeNull();
    expect(settle).toHaveBeenCalledTimes(1);
    expect(game.hud.result?.outcome).toBe("escaped");
  });

  it("roars in place long enough for a player inside bite range to react", () => {
    const { game, step, settle } = scenario();
    step(.45);
    expect(game.interact()).toBe(true);
    expect(game.hud.headStart).toBe(true);
    step(.45, 1.2);
    expect(game.hud.headStart).toBe(true);
    expect(game.pose?.pose).toMatchObject({ ...home, gait: "idle" });
    expect(settle).not.toHaveBeenCalled();
    step(4, .2);
    expect(game.hud.headStart).toBe(false);
    expect(game.pose?.pose.gait).toBe("run");
    expect(settle).not.toHaveBeenCalled();
  });

  it("runs around a real wall and returns along a clear path without snapping home", () => {
    const { game, step, settle } = scenario();
    const solid = createDogStaticCollision(() => [[{ x0: 202, x1: 202.25, z0: -93, z1: -87 }]]);
    const options = {
      canTravel: (from: DogPoint, to: DogPoint) => solid.clear(from, to),
      hasLineOfSight: (from: DogPoint, to: DogPoint) => solid.clear(from, to, 0),
    };
    step(-1.5, .1, options);
    expect(game.interact()).toBe(true);
    let previous = home;
    let roundedCorner = false;
    for (let i = 0; i < 50 && !roundedCorner; i++) {
      step(5.75, .1, options);
      const point = game.pose?.pose;
      expect(point).toBeDefined();
      if (point) {
        expect(solid.clear(previous, point)).toBe(true);
        roundedCorner = point.x > 203.05;
        previous = point;
      }
    }
    expect(roundedCorner).toBe(true);
    expect(settle).not.toHaveBeenCalled();
    step(45, .1, options);
    expect(game.hud.result?.outcome).toBe("escaped");
    for (let i = 0; i < 90 && game.pose; i++) {
      step(35, .1, options);
      const point = game.pose?.pose ?? home;
      expect(solid.clear(previous, point)).toBe(true);
      expect(Math.hypot(point.x - previous.x, point.z - previous.z)).toBeLessThan(.23);
      previous = point;
    }
    expect(game.pose).toBeNull();
  });

  it("does not provoke across a wall or during other interactions", () => {
    const { game, step, bark, settle } = scenario();
    const fence = createDogStaticCollision(() => [[{ x0: home.x + .40, x1: home.x + .42, z0: -92, z1: -88 }]]);
    step(1.4, 1, { hasLineOfSight: (from, to) => fence.clear(from, to, 0) });
    expect(game.interact()).toBe(false);
    expect(bark).not.toHaveBeenCalled();
    step(1.4, 1, { interactable: false });
    expect(game.interact()).toBe(false);
    expect(settle).not.toHaveBeenCalled();
  });

  it("an unavailable challenge can still bark but cannot be provoked", () => {
    const settle = vi.fn(), bark = vi.fn();
    const game = new DogEncounter({ available: () => false, settle }, { bark, cash: vi.fn() });
    game.update(.1, { outdoors: true, interactable: true, player: at(1.5), dogs: [stray] });
    expect(game.hud.canProvoke).toBe(false);
    expect(game.interact()).toBe(false);
    expect(bark).toHaveBeenCalledTimes(1);
    expect(settle).not.toHaveBeenCalled();
  });
});
