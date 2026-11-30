export interface DogCollisionPoint { x: number; z: number }
export interface DogSolid { x0: number; x1: number; z0: number; z1: number }
export type DogTraversal = (from: DogCollisionPoint, to: DogCollisionPoint) => boolean;

// A circular safety footprint conservatively represented by inflated static boxes.
// It covers the full body, rather than just keeping the root outside the wall.
export const STRAY_DOG_CLEARANCE = .70;
export const LEASHED_DOG_CLEARANCE = .62;
const CELL = 16;
const NO_SOLIDS: readonly DogSolid[] = [];
const cellKey = (x: number, z: number) => `${x}:${z}`;

interface WorldDogSolids {
  boardingHouse?: { solidsGround: readonly DogSolid[] };
  street?: { solids: readonly DogSolid[] };
  districts?: { solids: readonly DogSolid[] };
  citySolids: readonly DogSolid[];
}

/** Inclusive slab intersection on the full segment, including zero-length spawn checks. */
function intersects(from: DogCollisionPoint, to: DogCollisionPoint, solid: DogSolid, radius: number) {
  let enter = 0, exit = 1;
  const dx = to.x - from.x, dz = to.z - from.z;
  const x0 = solid.x0 - radius, x1 = solid.x1 + radius;
  const z0 = solid.z0 - radius, z1 = solid.z1 + radius;
  if (dx === 0) {
    if (from.x < x0 || from.x > x1) return false;
  } else {
    const a = (x0 - from.x) / dx, b = (x1 - from.x) / dx;
    enter = Math.max(enter, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
  }
  if (dz === 0) {
    if (from.z < z0 || from.z > z1) return false;
  } else {
    const a = (z0 - from.z) / dz, b = (z1 - from.z) / dz;
    enter = Math.max(enter, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
  }
  return enter <= exit;
}

export function createDogStaticCollision(read: () => readonly (readonly DogSolid[])[]) {
  let indexed: { source: readonly DogSolid[]; count: number }[] = [];
  const cells = new Map<string, DogSolid[]>();
  const rebuild = (sources: ReturnType<typeof read>) => {
    indexed = sources.map(source => ({ source, count: source.length }));
    cells.clear();
    for (const solid of new Set(sources.flat())) {
      for (let x = Math.floor(solid.x0 / CELL); x <= Math.floor(solid.x1 / CELL); x++) {
        for (let z = Math.floor(solid.z0 / CELL); z <= Math.floor(solid.z1 / CELL); z++) {
          const key = cellKey(x, z), bucket = cells.get(key);
          if (bucket) bucket.push(solid);
          else cells.set(key, [solid]);
        }
      }
    }
  };
  function clear(from: DogCollisionPoint, to: DogCollisionPoint, radius = STRAY_DOG_CLEARANCE): boolean {
    const sources = read();
    if (sources.length !== indexed.length || sources.some((source, i) =>
      source !== indexed[i].source || source.length !== indexed[i].count)) rebuild(sources);
    const x0 = Math.floor((Math.min(from.x, to.x) - radius) / CELL);
    const x1 = Math.floor((Math.max(from.x, to.x) + radius) / CELL);
    const z0 = Math.floor((Math.min(from.z, to.z) - radius) / CELL);
    const z1 = Math.floor((Math.max(from.z, to.z) + radius) / CELL);
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      if (cells.get(cellKey(x, z))?.some(solid => intersects(from, to, solid, radius))) return false;
    }
    return true;
  }
  return { clear };
}

const worldCollisions = new WeakMap<WorldDogSolids, ReturnType<typeof createDogStaticCollision>>();

export function worldDogCollision(world: WorldDogSolids) {
  let collision = worldCollisions.get(world);
  if (!collision) {
    // The expansion's generated solids omit thin authored walls and some doors.
    // Use the full ground set as well as late-mounted lots, never the upstairs walls.
    collision = createDogStaticCollision(() => [
      world.boardingHouse?.solidsGround ?? NO_SOLIDS,
      world.street?.solids ?? NO_SOLIDS,
      world.districts?.solids ?? NO_SOLIDS,
      world.citySolids,
    ]);
    worldCollisions.set(world, collision);
  }
  return collision;
}

/** Try short swept strides with alternate headings so an animal can go around a corner. */
export function stepDogToward(from: DogCollisionPoint, to: DogCollisionPoint, stride: number, clear: DogTraversal) {
  const distance = Math.hypot(to.x - from.x, to.z - from.z);
  if (distance < .001 || stride <= 0) return from;
  if (distance <= stride && clear(from, to)) return { x: to.x, z: to.z };
  const angle = Math.atan2(to.x - from.x, to.z - from.z), length = Math.min(stride, distance);
  for (const twist of [0, .35, -.35, .72, -.72, 1.11, -1.11, 1.52, -1.52]) {
    const candidate = { x: from.x + Math.sin(angle + twist) * length, z: from.z + Math.cos(angle + twist) * length };
    if (clear(from, candidate)) return candidate;
  }
  return from;
}
