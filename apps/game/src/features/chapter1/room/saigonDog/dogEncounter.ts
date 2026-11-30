import {
  DOG_BITE_COST_VND, DOG_ESCAPE_REWARD_VND, type DogEncounterOutcome,
} from "../../../../game/narrative/saigonDogLedger";

export interface DogPoint { x: number; z: number }
export interface EncounterDog { id: string; position: DogPoint }
export interface DogEncounterPose extends DogPoint { yaw: number; gait: "walk" | "run" }
export interface DogEncounterHud {
  canProvoke: boolean;
  marker: DogPoint | null;
  result: { outcome: DogEncounterOutcome; amount: number } | null;
}
export interface DogEncounterHost {
  available(): boolean;
  /** Read live because the room keeps rendering behind Pause and Settings. */
  isPaused?(): boolean;
  /** Returns the signed applied change; null if no persistent settlement occurred. */
  settle(outcome: DogEncounterOutcome, amount: number): number | null;
}
interface DogFrame {
  outdoors: boolean;
  player: DogPoint;
  interactable: boolean;
  dogs: readonly EncounterDog[];
  blocked?(point: DogPoint): boolean;
}

const BARK_RANGE = 5.2;
const BARK_RESET = 6.4;
const ACTION_RANGE = 2.3;
const CHASE_SPEED = 6.30; // Faster than 4.2 m/s sidewalk walk, slower than the 8.8 m/s exterior sprint.
const BITE_RANGE = .83;
const ESCAPE_RANGE = 14;
const TERRITORY_RADIUS = 24;
const START_GRACE = .70;
const BARK_PERIOD = .85;
const RETURN_SPEED = 2.2;
const OUTCOME_SECONDS = 4;
const distance = (a: DogPoint, b: DogPoint) => Math.hypot(a.x - b.x, a.z - b.z);

function clearPath(a: DogPoint, b: DogPoint, blocked: DogFrame["blocked"]): boolean {
  if (!blocked) return true;
  const samples = Math.min(12, Math.ceil(distance(a, b) / .35));
  for (let i = 1; i <= samples; i++) {
    const f = i / samples;
    if (blocked({ x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f })) return false;
  }
  return true;
}

function stepToward(from: DogPoint, to: DogPoint, stride: number, blocked: DogFrame["blocked"]): DogPoint {
  const d = distance(from, to);
  if (d < .015) return from;
  const angle = Math.atan2(to.x - from.x, to.z - from.z), length = Math.min(stride, d);
  for (const twist of [0, .35, -.35, .72, -.72, 1.11, -1.11, 1.46, -1.46]) {
    const next = { x: from.x + Math.sin(angle + twist) * length, z: from.z + Math.cos(angle + twist) * length };
    if (clearPath(from, next, blocked)) return next;
  }
  return from;
}

interface Active {
  dog: EncounterDog;
  origin: DogPoint;
  pose: DogEncounterPose;
  elapsed: number;
  nextBarkAt: number;
  stuck: number;
}

export class DogEncounter {
  private frame: DogFrame | null = null;
  private approach: EncounterDog | null = null;
  private barked = new Set<string>();
  private chasing: Active | null = null;
  private returning: Active | null = null;
  private result: DogEncounterHud["result"] = null;
  private resultSeconds = 0;
  private paid = false;
  private readonly bark: (dogId: string) => void;
  private readonly cash: () => void;
  private readonly random: () => number;

  private readonly host: DogEncounterHost;

  constructor(host: DogEncounterHost, effects: { bark(dogId: string): void; cash(): void; random?: () => number }) {
    this.host = host;
    this.bark = effects.bark;
    this.cash = effects.cash;
    this.random = effects.random ?? Math.random;
  }

  get hud(): DogEncounterHud {
    return {
      canProvoke: this.approach !== null && !this.chasing && !this.returning && !this.paid && this.host.available(),
      marker: this.chasing ? { x: this.chasing.pose.x, z: this.chasing.pose.z } : null,
      result: this.result,
    };
  }

  get pose(): { dogId: string; pose: DogEncounterPose } | null {
    const moving = this.chasing ?? this.returning;
    return moving ? { dogId: moving.dog.id, pose: moving.pose } : null;
  }

  interact(): boolean {
    if (!this.hud.canProvoke || !this.approach || !this.frame?.outdoors || !this.frame.interactable) return false;
    const origin = { ...this.approach.position };
    const player = this.frame.player;
    this.chasing = {
      dog: this.approach, origin, elapsed: 0, nextBarkAt: BARK_PERIOD, stuck: 0,
      pose: { ...origin, yaw: Math.atan2(player.x - origin.x, player.z - origin.z), gait: "run" },
    };
    this.approach = null;
    this.bark(this.chasing.dog.id);
    return true;
  }

  update(dt: number, frame: DogFrame) {
    const step = Math.max(0, Math.min(.1, dt));
    this.frame = frame;
    this.resultSeconds = Math.max(0, this.resultSeconds - step);
    if (this.resultSeconds === 0) this.result = null;
    this.approach = null;

    if (this.returning) {
      const returning = this.returning, point = stepToward(returning.pose, returning.origin, RETURN_SPEED * step, frame.blocked);
      const moved = distance(point, returning.pose);
      returning.stuck = moved < .001 ? returning.stuck + step : 0;
      if (moved > .001) returning.pose = { ...point, yaw: Math.atan2(point.x - returning.pose.x, point.z - returning.pose.z), gait: "walk" };
      if (distance(returning.pose, returning.origin) < .34 || returning.stuck > 1.7) this.returning = null;
    }

    if (this.chasing) {
      const chase = this.chasing;
      if (!frame.outdoors) { this.returning = chase; this.chasing = null; return; }
      if (!frame.interactable) return; // No ticking/bite/reward during a story interaction.
      const separation = distance(chase.pose, frame.player);
      if (separation >= ESCAPE_RANGE || distance(chase.origin, frame.player) >= TERRITORY_RADIUS) {
        this.finish("escaped");
        return;
      }
      chase.elapsed += step;
      const next = stepToward(chase.pose, frame.player, CHASE_SPEED * step, frame.blocked);
      if (distance(next, chase.pose) > .001) {
        chase.pose = { ...next, yaw: Math.atan2(next.x - chase.pose.x, next.z - chase.pose.z), gait: "run" };
        chase.stuck = 0;
      } else if (separation > BITE_RANGE) chase.stuck += step;
      if (chase.elapsed >= START_GRACE && distance(chase.pose, frame.player) <= BITE_RANGE &&
        clearPath(chase.pose, frame.player, frame.blocked)) {
        this.finish("bitten");
        return;
      }
      // A blocked path must not leave an infinite barking NPC or fabricate a reward.
      if (chase.stuck > 4) { this.returning = chase; this.chasing = null; return; }
      if (chase.elapsed >= chase.nextBarkAt) {
        this.bark(chase.dog.id);
        chase.nextBarkAt += BARK_PERIOD;
      }
      return;
    }

    if (!frame.outdoors) { this.barked.clear(); return; }
    const currentDogs = new Set(frame.dogs.map(dog => dog.id));
    for (const id of this.barked) if (!currentDogs.has(id)) this.barked.delete(id);
    let closest = ACTION_RANGE;
    for (const dog of frame.dogs) {
      if (dog.id === this.returning?.dog.id) continue;
      const range = distance(frame.player, dog.position);
      if (range > BARK_RESET) this.barked.delete(dog.id);
      if (!frame.interactable) continue;
      if (range <= BARK_RANGE && !this.barked.has(dog.id) && clearPath(dog.position, frame.player, frame.blocked)) {
        this.barked.add(dog.id);
        this.bark(dog.id);
      }
      if (range <= closest && clearPath(dog.position, frame.player, frame.blocked)) {
        this.approach = dog;
        closest = range;
      }
    }
  }

  private finish(outcome: DogEncounterOutcome) {
    const active = this.chasing;
    if (!active) return;
    this.chasing = null;
    this.returning = active;
    const [min, max] = outcome === "escaped" ? DOG_ESCAPE_REWARD_VND : DOG_BITE_COST_VND;
    const roll = this.random();
    const unit = Number.isFinite(roll) ? Math.max(0, Math.min(1 - Number.EPSILON, roll)) : .5;
    const magnitude = min + Math.floor(unit * (max - min + 1));
    const applied = this.host.settle(outcome, magnitude);
    if (applied === null) return;
    this.paid = true;
    this.result = { outcome, amount: Math.abs(applied) };
    this.resultSeconds = OUTCOME_SECONDS;
    if (outcome === "escaped") this.cash();
  }
}
