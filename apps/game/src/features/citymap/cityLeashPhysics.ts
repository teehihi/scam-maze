/** Small, deterministic leash interaction model for the two park dog walkers. */
export interface LeashPoint { x: number; z: number; y?: number }
export interface LeashSpan { from: LeashPoint; to: LeashPoint }
export interface LeashPairPose {
  id: string;
  owner: LeashPoint;
  dog: LeashPoint;
  /** The original hand-to-collar segment, not the two pieces of a rendered knot. */
  span?: LeashSpan;
  /** Street crossings and signal waiting points must always retain right of way. */
  canUntangle?: boolean;
}
export interface LeashTanglePlan { ownerTarget: LeashPoint; dogTarget: LeashPoint }
export interface LeashTangleFrame {
  knot: LeashPoint;
  strength: number;
  plans: ReadonlyMap<string, LeashTanglePlan>;
}
interface PlayerLeashOptions { radius?: number; feetY?: number; headY?: number }

const EPS = 1e-8;
const HOLD_SECONDS = .22;
const CLEAR_SECONDS = .18;
const TIME_LIMIT = 2.8;
const RETRY_DELAY = .9;
const HALF_CLEARANCE = .18;
const MAX_RETREAT = 1.75;
const LEASH_METRES = 1.85;
const distance = (a: LeashPoint, b: LeashPoint) => Math.hypot(b.x - a.x, b.z - a.z);
const cross = (ax: number, az: number, bx: number, bz: number) => ax * bz - az * bx;
const clamp = (value: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, value));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function at(span: LeashSpan, t: number): LeashPoint {
  const { from, to } = span;
  return {
    x: lerp(from.x, to.x, t), z: lerp(from.z, to.z, t),
    ...(from.y !== undefined && to.y !== undefined ? { y: lerp(from.y, to.y, t) } : {}),
  };
}

function closest(span: LeashSpan, point: LeashPoint): LeashPoint {
  const dx = span.to.x - span.from.x, dz = span.to.z - span.from.z;
  const t = ((point.x - span.from.x) * dx + (point.z - span.from.z) * dz) / (dx * dx + dz * dz || 1);
  return at(span, clamp(t, 0, 1));
}

function atHeight(span: LeashSpan, feetY?: number, headY?: number): LeashSpan | null {
  const a = span.from.y, b = span.to.y;
  if (feetY === undefined || headY === undefined || a === undefined || b === undefined) return span;
  if (Math.max(a, b) < feetY || Math.min(a, b) > headY) return null;
  if (Math.abs(a - b) < EPS) return span;
  const t0 = (feetY - a) / (b - a), t1 = (headY - a) / (b - a);
  return { from: at(span, clamp(Math.min(t0, t1), 0, 1)), to: at(span, clamp(Math.max(t0, t1), 0, 1)) };
}

/** First hit of a horizontal swept point against a capsule (length plus circular end caps). */
function firstContact(start: LeashPoint, end: LeashPoint, span: LeashSpan, radius: number): number {
  const dx = end.x - start.x, dz = end.z - start.z;
  const speed2 = dx * dx + dz * dz;
  if (speed2 < EPS) return Infinity;
  const near = closest(span, start);
  const nx = start.x - near.x, nz = start.z - near.z;
  const radius2 = radius * radius;
  // An NPC can move its leash over a stationary player. Allow them to back out
  // or slide along the rope, rather than wedging them inside the collision shell.
  if (nx * nx + nz * nz <= radius2 + EPS) {
    return nx * dx + nz * dz >= -EPS ? Infinity : 0;
  }

  let first = Infinity;
  for (const endpoint of [span.from, span.to]) {
    const ox = start.x - endpoint.x, oz = start.z - endpoint.z;
    const along = ox * dx + oz * dz;
    const determinant = along * along - speed2 * (ox * ox + oz * oz - radius2);
    if (determinant < 0) continue;
    const t = (-along - Math.sqrt(determinant)) / speed2;
    if (t >= 0 && t <= 1) first = Math.min(first, t);
  }
  const length = distance(span.from, span.to);
  if (length <= EPS) return first;
  const ux = (span.to.x - span.from.x) / length, uz = (span.to.z - span.from.z) / length;
  const ox = start.x - span.from.x, oz = start.z - span.from.z;
  const lateral = cross(ux, uz, ox, oz), lateralSpeed = cross(ux, uz, dx, dz);
  const longitudinal = ox * ux + oz * uz, longitudinalSpeed = dx * ux + dz * uz;
  if (Math.abs(lateralSpeed) > EPS) {
    const t = ((lateralSpeed > 0 ? -radius : radius) - lateral) / lateralSpeed;
    const projection = longitudinal + longitudinalSpeed * t;
    if (t >= 0 && t <= 1 && projection >= 0 && projection <= length) first = Math.min(first, t);
  }
  return first;
}

export function resolvePlayerLeashMotion(
  previous: LeashPoint,
  requested: LeashPoint,
  spans: readonly LeashSpan[],
  { radius = .28, feetY, headY }: PlayerLeashOptions = {},
): { x: number; z: number; caught: boolean } {
  let first = Infinity;
  for (const span of spans) {
    const relevant = atHeight(span, feetY, headY);
    if (relevant) first = Math.min(first, firstContact(previous, requested, relevant, Math.max(radius, .01)));
  }
  if (!Number.isFinite(first)) return { x: requested.x, z: requested.z, caught: false };
  const t = Math.max(0, first - .003 / (distance(previous, requested) || 1));
  return { x: lerp(previous.x, requested.x, t), z: lerp(previous.z, requested.z, t), caught: true };
}

function spanOf(pair: LeashPairPose): LeashSpan {
  return pair.span ?? { from: pair.owner, to: pair.dog };
}

function intersection(a: LeashSpan, b: LeashSpan): LeashPoint | null {
  const ax = a.to.x - a.from.x, az = a.to.z - a.from.z;
  const bx = b.to.x - b.from.x, bz = b.to.z - b.from.z;
  const determinant = cross(ax, az, bx, bz);
  if (Math.abs(determinant) < EPS) return null;
  const ox = b.from.x - a.from.x, oz = b.from.z - a.from.z;
  const ta = cross(ox, oz, bx, bz) / determinant, tb = cross(ox, oz, ax, az) / determinant;
  // Touching another dog's collar or handler's hand is not a knot.
  if (ta <= .05 || ta >= .95 || tb <= .05 || tb >= .95) return null;
  const ap = at(a, ta), bp = at(b, tb);
  if (ap.y !== undefined && bp.y !== undefined && Math.abs(ap.y - bp.y) > .22) return null;
  return { ...ap, ...(ap.y !== undefined && bp.y !== undefined ? { y: (ap.y + bp.y) / 2 } : {}) };
}

function spanGap(a: LeashSpan, b: LeashSpan): number {
  return Math.min(
    distance(a.from, closest(b, a.from)), distance(a.to, closest(b, a.to)),
    distance(b.from, closest(a, b.from)), distance(b.to, closest(a, b.to)),
  );
}

type Walkable = (from: LeashPoint, to: LeashPoint) => boolean;
type Holds = readonly [LeashPairPose, LeashPairPose];
interface Recovery {
  ids: readonly [string, string];
  knot: LeashPoint;
  hold: ReadonlyMap<string, LeashTanglePlan>;
  retreat: ReadonlyMap<string, LeashTanglePlan> | null;
  age: number;
  clearFor: number;
}

const held = (p: LeashPairPose): LeashTanglePlan => ({ ownerTarget: { ...p.owner }, dogTarget: { ...p.dog } });

function retreatPlans(pairs: Holds, walkable: Walkable): ReadonlyMap<string, LeashTanglePlan> | null {
  let best: Map<string, LeashTanglePlan> | null = null;
  let least = Infinity;
  for (const i of [0, 1] as const) {
    const moving = pairs[i], heldPair = pairs[1 - i], movingSpan = spanOf(moving), fixedSpan = spanOf(heldPair);
    const l = distance(fixedSpan.from, fixedSpan.to);
    if (l < .05) continue;
    const nx = -(fixedSpan.to.z - fixedSpan.from.z) / l, nz = (fixedSpan.to.x - fixedSpan.from.x) / l;
    const projection = (p: LeashPoint) => (p.x - fixedSpan.from.x) * nx + (p.z - fixedSpan.from.z) * nz;
    const a = projection(movingSpan.from), b = projection(movingSpan.to);
    for (const sign of [1, -1]) {
      const ownerShift = sign * Math.max(0, HALF_CLEARANCE - sign * a);
      const dogShift = sign * Math.max(0, HALF_CLEARANCE - sign * b);
      const shift = sign * Math.max(Math.abs(ownerShift), Math.abs(dogShift));
      const move = (p: LeashPoint, offset: number): LeashPoint => ({ ...p, x: p.x + offset * nx, z: p.z + offset * nz });
      // Prefer translating together with fixed leash length. When a planter blocks
      // one of them, pivot toward the endpoint already on the correct side.
      for (const [ownerOffset, dogOffset, penalty] of [[shift, shift, 0], [ownerShift, dogShift, .28]]) {
        const excursion = Math.max(Math.abs(ownerOffset), Math.abs(dogOffset));
        const cost = excursion + penalty;
        if (cost >= least || excursion > MAX_RETREAT) continue;
        const ownerTarget = move(moving.owner, ownerOffset), dogTarget = move(moving.dog, dogOffset);
        if (distance(ownerTarget, dogTarget) > Math.max(LEASH_METRES, distance(moving.owner, moving.dog)) + EPS ||
          !walkable(moving.owner, ownerTarget) || !walkable(moving.dog, dogTarget)) continue;
        least = cost;
        best = new Map([[heldPair.id, held(heldPair)], [moving.id, { ownerTarget, dogTarget }]]);
      }
    }
  }
  return best;
}

/**
 * Two independent walkers straighten a snarl by giving one pair right of way.
 * The moving handler leads their dog as a unit: targets preserve leash length.
 * Simulated routing decides when they have cleared; this class never teleports them.
 */
export class ParkLeashTangle {
  private recovery: Recovery | null = null;
  private cooldown = 0;

  update(
    dt: number,
    pairs: readonly LeashPairPose[],
    isWalkable: Walkable = () => true,
  ): LeashTangleFrame | null {
    const elapsed = clamp(dt, 0, .1);
    this.cooldown = Math.max(0, this.cooldown - elapsed);
    const find = (id: string) => pairs.find(pair => pair.id === id && pair.canUntangle !== false);

    if (!this.recovery && this.cooldown === 0) {
      const eligible = pairs.filter(pair => pair.canUntangle !== false);
      if (eligible.length < 2) return null;
      const first = eligible[0], second = eligible[1];
      const knot = intersection(spanOf(first), spanOf(second));
      if (!knot) return null;
      this.recovery = {
        ids: [first.id, second.id],
        knot,
        hold: new Map([[first.id, held(first)], [second.id, held(second)]]),
        retreat: retreatPlans([first, second], isWalkable),
        age: 0,
        clearFor: 0,
      };
    }

    const recovery = this.recovery;
    if (!recovery) return null;
    const first = find(recovery.ids[0]), second = find(recovery.ids[1]);
    if (!first || !second) {
      this.finish();
      return null;
    }

    recovery.age += elapsed;
    const a = spanOf(first), b = spanOf(second), contact = intersection(a, b);
    if (!contact && spanGap(a, b) >= HALF_CLEARANCE - .06) recovery.clearFor += elapsed;
    else recovery.clearFor = 0;

    if (recovery.clearFor >= CLEAR_SECONDS || recovery.age >= TIME_LIMIT) {
      this.finish();
      return null;
    }
    if (contact) {
      // Follow the real crossing gently, rather than snapping the draw knot each frame.
      const move = 1 - Math.exp(-12 * elapsed);
      recovery.knot = at({ from: recovery.knot, to: contact }, move);
    }
    if (!recovery.retreat && recovery.age >= HOLD_SECONDS) {
      recovery.retreat = retreatPlans([first, second], isWalkable);
    }
    return {
      knot: recovery.knot,
      strength: Math.min(1, recovery.age / HOLD_SECONDS, (TIME_LIMIT - recovery.age) / .22,
        (CLEAR_SECONDS - recovery.clearFor) / CLEAR_SECONDS),
      plans: recovery.age < HOLD_SECONDS ? recovery.hold : recovery.retreat ?? recovery.hold,
    };
  }

  private finish() {
    this.recovery = null;
    this.cooldown = RETRY_DELAY;
  }
}
