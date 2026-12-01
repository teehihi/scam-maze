import { Group, Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mountGameplayDogEncounter, routeOutsideDogInteraction } from "./mountDogEncounter";
import type { OpenWorldEngine } from "../../../testbus/openworld/world/OpenWorldEngine";
import { CITY_STRAY_ACTOR, getCityStrayPose, stepCityStrayBark } from "../../../citymap/cityStrayControl";

class Playback {
  static played: string[] = [];
  static paused: string[] = [];
  private readonly url: string;
  constructor(url: string) { this.url = url; }
  play() { Playback.played.push(this.url); return Promise.resolve(); }
  pause() { Playback.paused.push(this.url); }
  removeAttribute() {}
}
afterEach(() => { vi.unstubAllGlobals(); Playback.played = []; Playback.paused = []; });

function fixture() {
  vi.stubGlobal("Audio", Playback);
  const outdoorRoot = new Group(), wildlife = new Group(), stray = new Group();
  wildlife.name = "saigon-wildlife";
  stray.name = CITY_STRAY_ACTOR;
  stray.position.set(200, 0, -90);
  wildlife.add(stray);
  outdoorRoot.add(wildlife);
  const engine = {
    outdoorRoot, feet: new Vector3(202, .1, -90), playing: true, onBus: false,
    lastSnapshot: null, citySolids: [] as { x0: number; x1: number; z0: number; z1: number }[],
    street: { solids: [] as { x0: number; x1: number; z0: number; z1: number }[] }, hudPrompt: null as string | null, interact: vi.fn(),
  };
  const settle = vi.fn((outcome, amount: number) => outcome === "bitten" ? -amount : amount);
  let paused = false;
  const host = { available: () => true, settle, isPaused: () => paused };
  const dog = mountGameplayDogEncounter(engine as unknown as OpenWorldEngine, host);
  return { engine, stray, dog, settle, setPaused: (value: boolean) => { paused = value; } };
}

describe("chapter outside-world dog mount", () => {
  it("uses main room's actual named stray and routes E only after stock story and bus prompts", () => {
    const { engine, stray, dog, settle } = fixture();
    dog.update(.1, true);
    dog.update(.1, true);
    expect(Playback.played).toEqual(["/assets/saigon/encounters/stray-dog-bark.mp3"]);
    expect(dog.hud.canProvoke).toBe(true);
    for (const prompt of ["[E] Speak to the neighbour", "[E] Board Bus 06", "[E] Open the door"]) {
      engine.hudPrompt = prompt;
      routeOutsideDogInteraction(engine, dog);
      expect(dog.hud.marker).toBeNull();
    }
    expect(engine.interact).toHaveBeenCalledTimes(3);
    engine.hudPrompt = null;
    routeOutsideDogInteraction(engine, dog);
    expect(engine.interact).toHaveBeenCalledTimes(3);
    expect(dog.hud.marker).not.toBeNull();
    expect(getCityStrayPose(stray)?.gait).toBe("idle"); // Synchronous, before the next animation frame.
    engine.feet.x = 206;
    dog.update(.1, true);
    expect(getCityStrayPose(stray)?.gait).toBe("idle");
    for (let frame = 0; frame < 14; frame++) dog.update(.1, true);
    expect(getCityStrayPose(stray)?.gait).toBe("run");
    engine.feet.x = 242;
    dog.update(.1, true);
    expect(dog.hud.marker).toBeNull();
    expect(dog.hud.result?.outcome).toBe("escaped");
    expect(settle).toHaveBeenCalledTimes(1);
    expect(Playback.played.filter(url => url.endsWith("escape-cash.mp3"))).toHaveLength(1);
    expect(Playback.played.some(url => url.endsWith("bite-loss.mp3"))).toBe(false);
    dog.dispose();
    expect(getCityStrayPose(stray)).toBeUndefined();
  });

  it("blocks pursuit and a bite through ground walls even when they are missing from citySolids", () => {
    const { engine, stray, dog, settle } = fixture();
    engine.street.solids.push({ x0: 200.8, x1: 200.85, z0: -104, z1: -76 });
    dog.update(.1, true);
    expect(dog.interact()).toBe(false);
    engine.feet.x = 198;
    dog.update(.1, true);
    expect(dog.interact()).toBe(true);
    engine.feet.x = 201.1;
    for (let i = 0; i < 24; i++) {
      dog.update(.1, true);
      expect(getCityStrayPose(stray)?.x ?? stray.position.x).toBeLessThanOrEqual(200.101);
    }
    expect(dog.hud.result).toBeNull();
    expect(settle).not.toHaveBeenCalled();
    dog.dispose();
  });

  it("opens only the barking stray's jaw for the clip, repeats on pursuit, and clears on pause", () => {
    const { engine, stray, dog, setPaused } = fixture();
    const other = new Group();
    other.name = CITY_STRAY_ACTOR;
    other.position.set(230, 0, -90);
    stray.parent?.add(other);
    dog.update(.05, true);
    expect(stepCityStrayBark(other, .05)).toBe(0);
    expect(stepCityStrayBark(stray, .05)).toBeGreaterThan(.9);
    expect(stepCityStrayBark(stray, .25)).toBe(0);
    dog.update(.05, true);
    expect(stepCityStrayBark(stray, .05)).toBe(0);
    expect(dog.interact()).toBe(true);
    expect(stepCityStrayBark(stray, .05)).toBeGreaterThan(.9);
    for (let i = 0; i < 9; i++) {
      engine.feet.x += .7;
      stepCityStrayBark(stray, .1);
      dog.update(.1, true);
    }
    expect(Playback.played).toHaveLength(3);
    expect(stepCityStrayBark(stray, .05)).toBeGreaterThan(.9);
    setPaused(true);
    dog.update(.05, true);
    expect(stepCityStrayBark(stray, .05)).toBe(0);
    dog.dispose();
  });

  it("blocks E synchronously and freezes pursuit, audio, and settlement until resume", () => {
    const { dog, settle, setPaused } = fixture();
    dog.update(.05, true);
    expect(dog.hud.canProvoke).toBe(true);
    setPaused(true);
    expect(dog.interact()).toBe(false); // Even before the next rendered frame.
    dog.update(.05, true);
    expect(dog.hud.canProvoke).toBe(false);
    setPaused(false);
    dog.update(.05, true);
    expect(dog.interact()).toBe(true);
    const marker = dog.hud.marker;
    expect(marker).not.toBeNull();
    const barkCount = Playback.played.length;

    setPaused(true);
    for (let frame = 0; frame < 60; frame++) dog.update(.05, true);
    expect(dog.hud.marker).toEqual(marker);
    expect(dog.hud.result).toBeNull();
    expect(Playback.played).toHaveLength(barkCount);
    expect(Playback.paused).toHaveLength(6); // Three clips, once for each pause transition.
    expect(settle).not.toHaveBeenCalled();

    setPaused(false);
    for (let frame = 0; frame < 24; frame++) dog.update(.05, true);
    expect(dog.hud.marker).toEqual(marker);
    expect(settle).not.toHaveBeenCalled();
    for (let frame = 0; frame < 14; frame++) dog.update(.05, true);
    expect(dog.hud.result?.outcome).toBe("bitten");
    expect(settle).toHaveBeenCalledTimes(1);
    dog.dispose();
  });

  it.each(["playing", "muted", "not charged"])("plays the bite loss clip once only after a real debit (%s)", (mode) => {
    const { dog, settle } = fixture();
    if (mode === "muted") dog.setMuted(true);
    if (mode === "not charged") settle.mockReturnValue(0);
    dog.update(.1, true);
    expect(dog.interact()).toBe(true);
    for (let i=0;i<12;i++) dog.update(.1, true);
    expect(Playback.played.some(url => url.endsWith("bite-loss.mp3"))).toBe(false);
    for (let i=0;i<55;i++) dog.update(.1, true);
    expect(settle).toHaveBeenCalledTimes(1);
    expect(Playback.played.filter(url => url.endsWith("bite-loss.mp3"))).toHaveLength(mode === "playing" ? 1 : 0);
    expect(Playback.played.some(url => url.endsWith("escape-cash.mp3"))).toBe(false);
    dog.dispose();
  });

  it("moving back into the house out of the chase cancels without granting cash or charging", () => {
    const { engine, dog, settle } = fixture();
    dog.update(.1, true);
    routeOutsideDogInteraction(engine, dog);
    expect(dog.hud.marker).not.toBeNull();
    engine.feet.x = 203;
    dog.update(.1, false);
    expect(dog.hud.marker).toBeNull();
    expect(dog.hud.result).toBeNull();
    expect(settle).not.toHaveBeenCalled();
    dog.dispose();
  });
});
