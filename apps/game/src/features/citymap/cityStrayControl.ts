import type { Object3D } from "three";

export interface CityStrayPose { x: number; z: number; yaw: number; gait: "walk" | "run" }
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
