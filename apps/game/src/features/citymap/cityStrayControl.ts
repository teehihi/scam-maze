import type { Object3D } from "three";

export interface CityStrayPose { x: number; z: number; yaw: number; gait: "idle" | "walk" | "run" }
export const CITY_STRAY_ACTOR = "q10-stray-dog";

const poses = new WeakMap<Object3D, CityStrayPose>();

/** Optional owner only overrides a mounted ambient dog's current world pose. */
export function setCityStrayPose(dog: Object3D, pose: CityStrayPose | null): void {
  if (pose === null) poses.delete(dog);
  else poses.set(dog, pose);
}

export function getCityStrayPose(dog: Object3D): CityStrayPose | undefined {
  return poses.get(dog);
}


// Matches the cut single-bark SFX (0.288 s). Only gameplay requests bark poses.
const barkRemaining = new WeakMap<Object3D, number>();
const BARK_SECONDS = .288;

export function setCityStrayBark(dog: Object3D, barking: boolean): void {
  if (barking) barkRemaining.set(dog, BARK_SECONDS);
  else barkRemaining.delete(dog);
}

/** Advance the jaw envelope independently of locomotion's playback speed. */
export function stepCityStrayBark(dog: Object3D, dt: number): number {
  const remaining = barkRemaining.get(dog);
  if (remaining === undefined) return 0;
  const next = remaining - Math.max(0, dt);
  if (next <= 0) {
    barkRemaining.delete(dog);
    return 0;
  }
  barkRemaining.set(dog, next);
  const elapsed = BARK_SECONDS - next;
  const amount = Math.min(1, elapsed / .052, next / .16);
  return amount * amount * (3 - 2 * amount);
}
