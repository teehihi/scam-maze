import { CART_BODY, CART_SITE, CART_VENDOR, type CartPosition } from "./cartInteraction";

export const HANDOFF_REACH_SECONDS = 0.85;
export const HANDOFF_STOW_SECONDS = 0.8;
const PACE = 1.25;
const SMOOTH = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

type Point = { x: number; z: number };
type Bounds = { x0: number; x1: number; z0: number; z1: number };
type Leg = { from: Point; to: Point; start: number; length: number };

export function createCartHandoffPlan(guest: CartPosition, obstacles: readonly Bounds[] = []) {
  const legsFor = (side: -1 | 1): Leg[] => {
    const bypassZ = side === 1 ? CART_BODY.z1 + .43 : CART_BODY.z0 - .43;
    const frontX = Math.min(2.77, CART_BODY.x0 - .45);
    const stopZ = guest.z + side * Math.max(.55, .80 - Math.abs(frontX - guest.x));
    const route = [CART_VENDOR, { x: CART_VENDOR.x, z: bypassZ },
      { x: frontX, z: bypassZ }, { x: frontX, z: stopZ }];
    let start = 0;
    return route.slice(1).map((to, index) => {
      const from = route[index];
      const length = Math.hypot(to.x - from.x, to.z - from.z);
      const leg = { from, to, length, start };
      start += length / PACE;
      return leg;
    });
  };
  const clear = (legs: Leg[]) => legs.every(({ from, to, length }) => {
    const samples = Math.max(1, Math.ceil(length / .16));
    for (let i = 0; i <= samples; i++) {
      const x = from.x + (to.x - from.x) * i / samples;
      const z = from.z + (to.z - from.z) * i / samples;
      if (obstacles.some((b) => x > b.x0 - .21 && x < b.x1 + .21 && z > b.z0 - .21 && z < b.z1 + .21)) return false;
    }
    return true;
  });
  const preferred = legsFor(guest.z >= CART_SITE.z ? 1 : -1);
  const other = legsFor(guest.z >= CART_SITE.z ? -1 : 1);
  const legs = clear(preferred) ? preferred : clear(other) ? other : [];
  const end = legs.at(-1);
  const arrival = end ? end.start + end.length / PACE : 0;
  const contact = arrival + HANDOFF_REACH_SECONDS;
  const done = contact + HANDOFF_STOW_SECONDS;
  return { legs, guest, arrival, contact, done, finish: done + arrival };
}

type Plan = ReturnType<typeof createCartHandoffPlan>;

export function sampleCartHandoff(plan: Plan, time: number) {
  const { legs, guest, arrival, contact, done, finish } = plan;
  const reach = SMOOTH(clamp01((time - arrival) / HANDOFF_REACH_SECONDS));
  const stow = SMOOTH(clamp01((time - contact) / HANDOFF_STOW_SECONDS));
  const returning = time >= done;
  const walkedTime = returning ? Math.max(0, finish - time) : Math.min(time, arrival);
  const leg = legs.find((l) => walkedTime < l.start + l.length / PACE) ?? legs.at(-1);
  const t = leg && leg.length > 0 ? clamp01((walkedTime - leg.start) * PACE / leg.length) : 0;
  const x = leg ? leg.from.x + (leg.to.x - leg.from.x) * t : CART_VENDOR.x;
  const z = leg ? leg.from.z + (leg.to.z - leg.from.z) * t : CART_VENDOR.z;
  const walking = !!leg && (time < arrival || (returning && time < finish));
  const direction = returning ? -1 : 1;
  const dx = walking ? (leg.to.x - leg.from.x) * direction : guest.x - x;
  const dz = walking ? (leg.to.z - leg.from.z) * direction : guest.z - z;
  return {
    x, z, yaw: Math.atan2(-dx, -dz),
    gait: walking ? Math.sin(time * 11.6) : 0,
    reach, stow, walking, received: time >= contact, canPay: time >= done, finished: time >= finish,
  };
}
