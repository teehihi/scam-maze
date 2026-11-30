import { describe, expect, it, vi } from "vitest";
import { createDogStaticCollision, type DogTraversal } from "../../../citymap/dogStaticCollision";
import { DogEncounter, type DogPoint, type EncounterDog } from "./dogEncounter";

const home = { x: 200, z: -90 };
const stray: EncounterDog = { id: "q10-a", position: home };
const at = (offset: number): DogPoint => ({ x: home.x + offset, z: home.z });

function scenario(roll = .5) {
  const bark = vi.fn(), cash = vi.fn();
  const settle = vi.fn((outcome: "escaped" | "bitten", amount: number) => outcome === "escaped" ? amount : -amount);
  const game = new DogEncounter({ available: () => true, settle }, { bark, cash, random: () => roll });

  function step(offset: number, seconds = .10, options: { interactable?: boolean; canTravel?: DogTraversal; hasLineOfSight?: DogTraversal } = {}) {
    for (let i = 0; i < Math.ceil(seconds / .10); i++) {
      game.update(.10, { outdoors: true, player: at(offset), dogs: [stray], interactable: true, ...options });
    }
  }
  return { game, settle, bark, cash, step };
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

  it("starts by E, moves the marker, barks repeatedly, then rewards actual escape once", () => {
    const { game, step, bark, cash, settle } = scenario(.999999);
    step(2);
    expect(game.interact()).toBe(true);
    expect(game.interact()).toBe(false);
    expect(game.hud.marker).toEqual(home);
    step(8, .9);
    expect(bark).toHaveBeenCalledTimes(3); // one approach, immediate chase, one repeated bark
    const after = game.hud.marker;
    expect(after?.x).toBeGreaterThan(home.x);
    const farther = (after?.x ?? 0) - home.x + 15;
    step(farther);
    expect(game.hud.marker).toBeNull();
    expect(game.hud.result).toEqual({ outcome: "escaped", amount: 250_000 });
    expect(settle).toHaveBeenCalledExactlyOnceWith("escaped", 250_000);
    expect(cash).toHaveBeenCalledTimes(1);
    step(1, 8);
    expect(game.interact()).toBe(false);
    expect(game.hud.result).toBeNull();
    expect(settle).toHaveBeenCalledTimes(1);
  });

  it.each([[0, 338_000], [.999999, 538_000]])("charges a single exact bite cost: %i", (roll, amount) => {
    const { game, step, settle, cash } = scenario(roll);
    step(1.5);
    expect(game.interact()).toBe(true);
    step(1.5, .8);
    expect(game.hud.marker).toBeNull();
    expect(game.hud.result).toEqual({ outcome: "bitten", amount });
    expect(settle).toHaveBeenCalledExactlyOnceWith("bitten", amount);
    expect(cash).not.toHaveBeenCalled();
    step(30, 6);
    expect(settle).toHaveBeenCalledTimes(1);
  });

  it("sprinting out of the dog's territory settles even before a 14 m lead", () => {
    const { game, step, settle } = scenario();
    step(2);
    expect(game.interact()).toBe(true);
    for (let i = 1; i <= 28; i++) step(2 + i * .82);
    expect(game.hud.marker).toBeNull();
    expect(settle).toHaveBeenCalledTimes(1);
    expect(game.hud.result?.outcome).toBe("escaped");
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

  it("a persisted unavailable challenge can still bark but cannot settle again", () => {
    const settle = vi.fn(), bark = vi.fn();
    const game = new DogEncounter({ available: () => false, settle }, { bark, cash: vi.fn() });
    game.update(.1, { outdoors: true, interactable: true, player: at(1.5), dogs: [stray] });
    expect(game.hud.canProvoke).toBe(false);
    expect(game.interact()).toBe(false);
    expect(bark).toHaveBeenCalledTimes(1);
    expect(settle).not.toHaveBeenCalled();
  });
});
