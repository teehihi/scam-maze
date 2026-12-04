import { Vector3 } from "three";
import { footprintClear, type FootprintBounds, type PlacedPlayerPose, type PlayerFeet } from "../../../game/saves/playerPlacement";
import { ROOM } from "../../roomv2/game/apartment";
import { CURB_HEIGHT } from "../../testbus/openworld/simulation/boarding";
import { ROOM_ANCHOR } from "../../testbus/openworld/world/boardingHouse";
import type { OpenWorldEngine } from "../../testbus/openworld/world/OpenWorldEngine";

const PLAYER_RADIUS = .26;
const MAX_STAND_HEIGHT_DELTA = .24;
/** Existing TestBus geometry readers used through the Chapter 1 adapter; no TestBus source changes. */
interface ExteriorGeometry {
  solidsGround: readonly FootprintBounds[];
  solidsUpper: readonly FootprintBounds[];
  getFloorHeight(x: number, z: number, y: number): number;
  districts: { isWithinOpenWorld(x: number, z: number): boolean };
  benchSeat?: unknown;
}

export function validateStreetFeet(world: OpenWorldEngine, feet: PlayerFeet): boolean {
  const { x, y, z } = feet;
  if (![x, y, z].every(Number.isFinite)) return false;
  const geometry = world as unknown as ExteriorGeometry;
  const city = world.cityBounds;
  const inCity = city !== null && x >= city.x0 && x <= city.x1 && z >= city.z0 && z <= city.z1;
  if (!inCity && !world.cityEdgePavement?.(x,z) && !geometry.districts.isWithinOpenWorld(x, z)) return false;
  // An interior pose belongs to the actual room engine; reject embedded duplicates and closed leaf.
  if (y >= 2.75 &&
      x >= ROOM_ANCHOR.x + ROOM.x0 - .12 && x <= ROOM_ANCHOR.x + ROOM.x1 + .12 &&
      z >= ROOM_ANCHOR.z + ROOM.z0 - .12 && z <= ROOM_ANCHOR.z + ROOM.z1 + .12) return false;
  const structure = world.cityStructure?.checkpoint(x,y,z);
  if (structure !== undefined) return structure;
  const floor = geometry.getFloorHeight(x, z, y);
  if (!Number.isFinite(floor) || Math.abs(y - floor) > MAX_STAND_HEIGHT_DELTA) return false;
  if (y >= 2.65 && z < ROOM_ANCHOR.z + ROOM.z1 + PLAYER_RADIUS &&
      x > ROOM_ANCHOR.x + ROOM.x0 - PLAYER_RADIUS && x < ROOM_ANCHOR.x + ROOM.x1 + PLAYER_RADIUS &&
      z >= ROOM_ANCHOR.z + ROOM.z0 - PLAYER_RADIUS) return false;
  return y >= 2.65
    ? footprintClear(x, z, PLAYER_RADIUS, geometry.solidsUpper)
    : footprintClear(x, z, PLAYER_RADIUS, geometry.solidsGround) && footprintClear(x, z, PLAYER_RADIUS, world.citySolids);
}

export function checkpointStreetFeet(world: OpenWorldEngine, onOtherVehicle: boolean): PlayerFeet | undefined {
  const { feet } = world;
  return !world.onBus && !onOtherVehicle && !(world as unknown as ExteriorGeometry).benchSeat && validateStreetFeet(world, feet)
    ? feet : undefined;
}

/** Old checkpoints on the closed alley must not strand a player behind the new hoarding. */
export function restoreStreetFeet(
  world: OpenWorldEngine, pose: PlacedPlayerPose, closedParcel?: FootprintBounds,
): PlayerFeet | null {
  const [savedX, savedY, savedZ] = pose.position;
  const saved = { x: savedX, y: savedY, z: savedZ };
  const r = closedParcel;
  let target: PlayerFeet | undefined = saved;
  if (r && (!world.cityStructure || !validateStreetFeet(world,saved)) && savedX >= r.x0 && savedX <= r.x1 && savedZ >= r.z0 && savedZ <= r.z1) {
    const candidates: PlayerFeet[] = [];
    const clamp = (value: number, lo: number, hi: number) => Math.max(lo + .65, Math.min(value, hi - .65));
    for (const slide of [0, -1.5, 1.5, -3, 3, -5, 5]) {
      const z = clamp(savedZ+slide, r.z0, r.z1), x = clamp(savedX+slide, r.x0, r.x1);
      for (const offset of [.68, 1.02, 1.36]) {
        candidates.push({ x: r.x0-offset, y: CURB_HEIGHT, z }, { x: r.x1+offset, y: CURB_HEIGHT, z },
          { x, y: CURB_HEIGHT, z: r.z0-offset }, { x, y: CURB_HEIGHT, z: r.z1+offset });
      }
    }
    const distance = (p: PlayerFeet) => (p.x-savedX)**2 + (p.z-savedZ)**2;
    target = candidates.sort((a,b) => distance(a)-distance(b)).find(p => validateStreetFeet(world,p));
  }
  if (!target || !validateStreetFeet(world, target)) return null;
  const { x, y, z } = target;
  // Use the native exterior handoff to warm rendering/reset transient state, then set the saved floor height.
  world.enterPlay(new Vector3(x - ROOM_ANCHOR.x, y - ROOM_ANCHOR.y + 1.62, z - ROOM_ANCHOR.z), pose.yaw, pose.placement.pitch);
  world.feet.set(x, y, z);
  return world.feet;
}
