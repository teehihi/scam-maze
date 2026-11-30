import { Vector3 } from "three";
import { expect, it, vi } from "vitest";
import { bindStreetAmbience, bindStreetIdleCamera, hasWalkingInput } from "./chapterStreetPresentation";

it("quiets the live street bed without breaking the existing indoor silence and restores it after speech", () => {
  const write = vi.fn();
  const audio = { setAmbience: write };
  const mix = bindStreetAmbience(audio);
  audio.setAmbience(1);
  expect(write).toHaveBeenLastCalledWith(1);
  mix.setDucked(true);
  expect(write).toHaveBeenLastCalledWith(.25);
  audio.setAmbience(0);
  expect(write).toHaveBeenLastCalledWith(0);
  audio.setAmbience(1);
  expect(write).toHaveBeenLastCalledWith(.25);
  mix.setDucked(false);
  expect(write).toHaveBeenLastCalledWith(1);
  mix.dispose();
  expect(audio.setAmbience).toBe(write);
});

it("handles diagonal, alternative, opposed and released movement keys", () => {
  expect(hasWalkingInput(new Set(["ShiftLeft"]))).toBe(false);
  expect(hasWalkingInput(new Set(["ArrowUp", "KeyS"]))).toBe(false);
  expect(hasWalkingInput(new Set(["ArrowUp", "KeyS", "KeyA"]))).toBe(true);
  expect(hasWalkingInput(new Set(["KeyD"]))).toBe(true);
});

it("stops the rendered street eye bob on the release frame, without affecting bus, portal or moving views", () => {
  const position = new Vector3(), feet = new Vector3(8, 2, -3);
  const world = { camera: { position }, feet, onBus: false };
  const write = position.set;
  const bind = bindStreetIdleCamera(world);
  const draw = () => position.set(8, 3.65, -3).y;
  expect(bind.step(false, draw)).toBe(3.65);
  expect(bind.step(true, draw)).toBeCloseTo(3.62);
  expect(draw()).toBe(3.65); // Outside step, the portal keeps its exact scripted pose.
  expect(bind.step(true, () => position.set(8, 3.9, -3).y)).toBe(3.9);
  world.onBus = true;
  expect(bind.step(true, draw)).toBe(3.65);
  bind.dispose();
  expect(position.set).toBe(write);
});
