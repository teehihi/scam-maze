import type { SavedPlayerPose } from "./saveGame";

/** Pose coordinate contract, independent of the action-log/content version. */
export const PLAYER_PLACEMENT_VERSION = 1;
export interface PlayerPlacement {
  version: typeof PLAYER_PLACEMENT_VERSION;
  /** Feet in metres: room-local for Room 6.07; map coordinates for the Saigon exterior. */
  space: "room-607" | "saigon";
  /** Vertical view angle in radians, paired with the pose's horizontal yaw. */
  pitch: number;
}

export type PlacedPlayerPose = SavedPlayerPose & { placement: PlayerPlacement };
export type PlayerFeet = { x: number; y: number; z: number };
export type FootprintBounds = { x0: number; x1: number; z0: number; z1: number };

export function isPlacedPlayerPose(pose: SavedPlayerPose | null | undefined): pose is PlacedPlayerPose {
  return !!pose && pose.position.length === 3 && pose.position.every(Number.isFinite) && Number.isFinite(pose.yaw) &&
    pose.placement?.version === PLAYER_PLACEMENT_VERSION &&
    (pose.placement.space === "room-607" || pose.placement.space === "saigon") &&
    Number.isFinite(pose.placement.pitch) && Math.abs(pose.placement.pitch) <= 1.45;
}

export function makePlayerPlacement(feet: PlayerFeet, space: PlayerPlacement["space"], yaw: number, pitch: number): PlacedPlayerPose {
  return { position: [feet.x, feet.y, feet.z], yaw, placement: { version: PLAYER_PLACEMENT_VERSION, space, pitch } };
}

/** Match the gameplay circle vs. box, allowing exact tangency to a wall. */
export function footprintMissesBox(x: number, z: number, radius: number, x0: number, x1: number, z0: number, z1: number) {
  // Most boxes are nowhere near this point; skip distance math on those.
  if (x <= x0 - radius || x >= x1 + radius || z <= z0 - radius || z >= z1 + radius) return true;
  const dx = x - Math.max(x0, Math.min(x, x1));
  const dz = z - Math.max(z0, Math.min(z, z1));
  return dx * dx + dz * dz >= radius * radius - 1e-7;
}

export function footprintClear(x: number, z: number, radius: number, solids: readonly FootprintBounds[]) {
  for (const { x0, x1, z0, z1 } of solids) {
    if (!footprintMissesBox(x, z, radius, x0, x1, z0, z1)) return false;
  }
  return true;
}
