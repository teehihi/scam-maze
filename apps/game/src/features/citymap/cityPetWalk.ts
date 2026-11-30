import type { CrosswalkSpec, PedestrianObstacle } from "../testbus/openworld/traffic/types";

import { stepDogToward, type DogTraversal } from "./dogStaticCollision";

export type PetPoint = { x: number; z: number };
interface Waypoint extends PetPoint { crossing?: "enter" | "leave"; sniff?: PetPoint }
export type PetGait = "walk" | "trot" | "idle" | "sniff";
type PairPhase = "walking" | "waiting" | "crossing" | "sniffing";
const distance = (a: PetPoint, b: PetPoint) => Math.hypot(a.x - b.x, a.z - b.z);
const openPath: DogTraversal = () => true;
const stepTo = (p: PetPoint, target: PetPoint, delta: number, clear: DogTraversal) => {
  const next = stepDogToward(p, target, delta, clear);
  const travelled = distance(p, next);
  p.x = next.x;
  p.z = next.z;
  return travelled;
};

export const WALKER_LEASH_METRES = 1.85;
/** More slack means more sag, taut distance means effectively straight. */
export function leashDrop(gap: number, length = WALKER_LEASH_METRES): number {
  return Math.min(0.55, 0.48 * Math.sqrt(Math.max(0, length * length - gap * gap)));
}

export function q10DogRoute(zebra: CrosswalkSpec | undefined, alternate = false): Waypoint[] {
  const x = alternate ? 190.1 : 189.1;
  const lane = alternate ? 0.48 : -0.25;
  const northStop = { x: (zebra?.a.x ?? 169) + lane, z: zebra?.a.z ?? -83.35 };
  const southStop = { x: (zebra?.b.x ?? 169) + lane, z: zebra?.b.z ?? -68.65 };
  const northApproach = { ...northStop, z: northStop.z - 0.92 };
  const southApproach = { ...southStop, z: southStop.z + 0.92 };
  const park: Waypoint[] = [
    { x: 187.22 + (alternate ? 0.43 : 0), z: -96.21 },
    { x: 187.22 + (alternate ? 0.43 : 0), z: -97.42, sniff: { x: 186.46, z: -97.40 } },
    { x, z: -93.1 },
    { x, z: -89.2, sniff: { x: 188.55, z: -90.24 } },
    { x, z: northApproach.z },
    { x: 179.0, z: northApproach.z },
    northApproach,
  ];
  return [
    ...park,
    ...(zebra ? [
      { ...northStop, crossing: "enter" as const }, southStop,
      { ...southApproach, crossing: "leave" as const },
      { x: 179.4, z: southApproach.z }, { x: 186.5, z: southApproach.z },
      { x: 179.4, z: southApproach.z }, southApproach,
      { ...southStop, crossing: "enter" as const }, northStop,
      { ...northApproach, crossing: "leave" as const },
    ] : []),
    ...park.slice(0, -1).reverse().map(({ x, z }) => ({ x, z })),
  ];
}

export class ParkDogWalk {
  readonly owner: PetPoint;
  readonly dog: PetPoint;
  readonly route: Waypoint[];
  readonly zebra: CrosswalkSpec | undefined;
  phase: PairPhase = "walking";
  gait: PetGait = "idle";
  direction = 0;
  dogDirection = 0;
  stride = 0;
  dogStride = 0;
  targetIndex = 1;
  private sniffTime = 0;
  private sniffTarget: PetPoint | null = null;
  private readonly key: string;
  private readonly clearDog: DogTraversal;
  private readonly clearOwner: DogTraversal;
  private readonly footpath: DogTraversal;

  constructor(
    zebra?: CrosswalkSpec,
    alternate = false,
    clearDog: DogTraversal = openPath,
    clearOwner: DogTraversal = openPath,
    footpath: DogTraversal = openPath,
  ) {
    this.zebra = zebra;
    this.clearDog = clearDog;
    this.clearOwner = clearOwner;
    this.footpath = footpath;
    this.key = alternate ? "q10-pet-b" : "q10-pet-a";
    this.route = q10DogRoute(zebra, alternate);
    this.owner = { ...this.route[0] };
    this.dog = { x: this.owner.x + 0.62, z: this.owner.z - 0.74 };
  }

  update(dt: number, walkAllowed: boolean): void {
    if (dt <= 0) return;
    this.stride = 0;
    this.dogStride = 0;
    const target = this.route[this.targetIndex];
    const vx = target.x - this.owner.x, vz = target.z - this.owner.z;
    const d = Math.hypot(vx, vz);
    const crossing = this.phase === "crossing";

    if (this.sniffTarget) {
      this.phase = "sniffing";
      const sniff = this.sniffTarget;
      this.dogDirection = Math.atan2(sniff.x - this.dog.x, sniff.z - this.dog.z);
      this.dogStride = stepTo(this.dog, sniff, dt * 0.8, this.clearDog);
      this.gait = this.dogStride > 0.005 ? "walk" : "sniff";
      if ((distance(this.dog, sniff) < 0.04 || this.dogStride < .001) && (this.sniffTime -= dt) <= 0) {
        this.sniffTarget = null;
        this.phase = "walking";
      }
      return; // The owner waits instead of pulling the dog away.
    }

    if (target.crossing === "enter" && !crossing && !walkAllowed) {
      this.phase = "waiting";
    } else {
      if (target.crossing === "enter") this.phase = "crossing";
      else if (!crossing) this.phase = "walking";
      if (d > 0.02) this.direction = Math.atan2(vx, vz);
      const separation = distance(this.owner, this.dog);
      const speed = this.phase === "crossing" ? 1.32 : 1.10;
      const slackFactor = separation < 1.35 ? 1 : Math.max(0.20, (WALKER_LEASH_METRES - separation) / 0.50);
      // No detours while entering/walking through the signal-controlled crossing.
      const clearOwner: DogTraversal = (from, to) => this.clearOwner(from, to) &&
        (this.phase !== "crossing" || Math.abs(target.x - to.x) <= .22);
      this.stride = stepTo(this.owner, target, speed * dt * slackFactor, clearOwner);
      if (distance(this.owner, target) < 0.025) {
        // Clear the curb as a pair before leaving the crossing state.
        if (target.crossing !== "leave" || (this.zebra &&
          (target.z < this.zebra.a.z ? this.dog.z <= this.zebra.a.z - 0.065 : this.dog.z >= this.zebra.b.z + 0.065))) {
          this.targetIndex = (this.targetIndex + 1) % this.route.length;
          if (target.crossing === "leave") this.phase = "walking";
          if (target.sniff && distance(this.owner, target.sniff) < 1.36) {
            this.sniffTarget = target.sniff;
            this.sniffTime = 1.9;
          }
        }
      }
    }

    const activeCross = this.phase === "crossing";
    const f = { x: Math.sin(this.direction), z: Math.cos(this.direction) };
    const side = activeCross ? 0.46 : 0.68;
    const sideSign = activeCross && f.z < 0 ? -1 : 1;
    // Once the owner reaches the far curb, draw the dog level so it also clears the lane.
    const pauseAtExit = target.crossing === "leave" && distance(this.owner, target) < 0.025;
    const behind = pauseAtExit ? 0.48 : activeCross ? 0.76 : 0.87;
    const goal = {
      x: this.owner.x - f.x * behind - f.z * side * sideSign,
      z: this.owner.z - f.z * behind + f.x * side * sideSign,
    };
    if (this.phase === "waiting" && this.zebra) {
      goal.z = target.z < -76 ? Math.min(goal.z, this.zebra.a.z - 0.35) : Math.max(goal.z, this.zebra.b.z + 0.35);
    }
    const gap = distance(this.dog, goal);
    const speed = gap > 0.63 ? 1.95 : this.stride > 0 ? 1.37 : 0.89;
    if (gap > 0.07) {
      this.dogDirection = Math.atan2(goal.x - this.dog.x, goal.z - this.dog.z);
      this.dogStride = stepTo(this.dog, goal, dt * speed, this.clearDog);
    }
    this.gait = this.dogStride / dt < 0.14 ? "idle" : speed > 1.6 ? "trot" : "walk";
  }

  get canUntangle(): boolean {
    return this.phase !== "crossing" && this.phase !== "waiting";
  }

  /** Temporarily yield/step aside, retaining the original destination after the leash clears. */
  untangle(dt: number, plan: { ownerTarget: PetPoint; dogTarget: PetPoint }): void {
    if (dt <= 0) return;
    const awayFromRoad = (clear: DogTraversal, partner: PetPoint): DogTraversal =>
      (from, to) => this.footpath(from, to) && clear(from, to) &&
        distance(to, partner) <= Math.max(WALKER_LEASH_METRES, distance(from, partner));
    const oldOwner = { ...this.owner }, oldDog = { ...this.dog };
    this.stride = stepTo(this.owner, plan.ownerTarget, dt * .85, awayFromRoad(this.clearOwner, this.dog));
    this.dogStride = stepTo(this.dog, plan.dogTarget, dt * .85, awayFromRoad(this.clearDog, this.owner));
    if (this.stride > .001) this.direction = Math.atan2(this.owner.x - oldOwner.x, this.owner.z - oldOwner.z);
    if (this.dogStride > .001) this.dogDirection = Math.atan2(this.dog.x - oldDog.x, this.dog.z - oldDog.z);
    this.gait = this.dogStride > .001 ? "walk" : "idle";
  }

  crossingObstacles(): PedestrianObstacle[] {
    if (this.phase !== "crossing" || !this.zebra) return [];
    const cw = this.zebra;
    return [this.owner, this.dog].flatMap(({x,z},i) => z >= cw.a.z && z <= cw.b.z ? [{
      id: this.key + (i ? "-dog" : "-owner"), x, z, vx: 0, vz: 0, radius: i ? 0.34 : 0.29, inCrosswalkId: cw.id,
    }] : []);
  }
}
