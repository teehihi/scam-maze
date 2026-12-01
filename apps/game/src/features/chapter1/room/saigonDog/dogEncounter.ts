import type { DogTraversal } from "../../../citymap/dogStaticCollision";
import {
  DOG_BITE_COST_VND, DOG_ESCAPE_REWARD_VND, type DogEncounterOutcome,
} from "../../../../game/narrative/saigonDogLedger";

import { DogRoute } from "./dogRoute";

export interface DogPoint { x: number; z: number }
export interface EncounterDog { id: string; position: DogPoint }
export interface DogEncounterPose extends DogPoint { yaw: number; gait: "idle" | "walk" | "run" }
export interface DogEncounterHud {
  canProvoke: boolean;
  headStart?: boolean;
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
  canTravel?: DogTraversal;
  hasLineOfSight?: DogTraversal;
}

const BARK_RANGE = 5.2;
const BARK_RESET = 6.4;
const ACTION_RANGE = 2.3;
const CHASE_SPEED = 6.30; // Faster than 4.2 m/s sidewalk walk, slower than the 8.8 m/s exterior sprint.
const BITE_RANGE = .83;
// Let the player run across more than a short garden path before the dog gives up.
const ESCAPE_RANGE = 24;
const TERRITORY_RADIUS = 40;
export const DOG_HEAD_START_SECONDS = 1.3;
const MAX_CHASE_SECONDS = 50;
const BARK_PERIOD = .85;
const RETURN_SPEED = 2.2;
const OUTCOME_SECONDS = 4;
const distance = (a: DogPoint, b: DogPoint) => Math.hypot(a.x - b.x, a.z - b.z);

const unrestricted: DogTraversal = () => true;

interface Active {
  dog: EncounterDog;
  origin: DogPoint;
  pose: DogEncounterPose;
  elapsed: number;
  nextBarkAt: number;
  stuck: number;
  route: DogRoute;
  trail: DogPoint[];
}

export class DogEncounter {
  private frame: DogFrame | null = null;
  private approach: EncounterDog | null = null;
  private barked = new Set<string>();
  private chasing: Active | null = null;
  private returning: Active | null = null;
  private result: DogEncounterHud["result"] = null;
  private resultSeconds = 0;
  private readonly bark: (dogId: string) => void;
  private readonly cash: () => void;
  private readonly bitten?: () => void;
  private readonly random: () => number;

  private readonly host: DogEncounterHost;

  constructor(host: DogEncounterHost, effects: { bark(dogId: string): void; cash(): void; bitten?(): void; random?: () => number }) {
    this.host = host;
    this.bark = effects.bark;
    this.cash = effects.cash;
    this.bitten = effects.bitten;
    this.random = effects.random ?? Math.random;
  }

  get hud(): DogEncounterHud {
    return {
      canProvoke: this.approach !== null && !this.chasing && !this.returning && this.host.available(),
      headStart: this.chasing !== null && this.chasing.elapsed < DOG_HEAD_START_SECONDS,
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
      dog: this.approach, origin, elapsed: 0, nextBarkAt: BARK_PERIOD, stuck: 0, route: new DogRoute(), trail: [origin],
      pose: { ...origin, yaw: Math.atan2(player.x - origin.x, player.z - origin.z), gait: "idle" },
    };
    this.approach = null;
    this.result = null;
    this.bark(this.chasing.dog.id);
    return true;
  }

  update(dt: number, frame: DogFrame) {
    const step = Math.max(0, Math.min(.1, dt));
    this.frame = frame;
    const canTravel = frame.canTravel ?? unrestricted;
    const canSee = frame.hasLineOfSight ?? unrestricted;
    this.resultSeconds = Math.max(0, this.resultSeconds - step);
    if (this.resultSeconds === 0) this.result = null;
    this.approach = null;

    if (this.returning) {
      const dog = this.returning;
      // Reverse the actually walked path whenever a direct line home is obstructed.
      while (dog.trail.length > 1 && distance(dog.pose, dog.trail.at(-1)!) < .025) dog.trail.pop();
      let goal = dog.origin;
      if (!canTravel(dog.pose, goal)) {
        for (let i = 1; i < dog.trail.length; i++) {
          if (canTravel(dog.pose, dog.trail[i])) {
            goal = dog.trail[i];
            dog.trail.length = i + 1;
            break;
          }
        }
      }
      const point = dog.route.step(dog.pose, goal, RETURN_SPEED * step, step, canTravel);
      dog.stuck = this.move(dog, point, "walk") ? 0 : dog.stuck + step;
      if (distance(dog.pose, dog.origin) < .05 || dog.stuck > 3) this.returning = null;
    }

    if (this.chasing) {
      const chase = this.chasing;
      if (!frame.outdoors) { this.returnHome(chase); return; }
      if (!frame.interactable) return; // Pause behind story, never tick a bite or reward there.
      const before = chase.elapsed;
      chase.elapsed += step;
      if (chase.elapsed >= chase.nextBarkAt) {
        this.bark(chase.dog.id);
        chase.nextBarkAt += BARK_PERIOD;
      }
      if (chase.elapsed <= DOG_HEAD_START_SECONDS) {
        chase.pose.yaw = Math.atan2(frame.player.x - chase.pose.x, frame.player.z - chase.pose.z);
        return;
      }
      const pursuitStep = Math.min(step, chase.elapsed - Math.max(before, DOG_HEAD_START_SECONDS));
      if (distance(chase.pose, frame.player) >= ESCAPE_RANGE || distance(chase.origin, frame.player) >= TERRITORY_RADIUS) {
        this.finish("escaped");
        return;
      }
      const next = chase.route.step(chase.pose, frame.player, CHASE_SPEED * pursuitStep, pursuitStep, canTravel);
      if (this.move(chase, next, "run")) {
        chase.trail.push({ x: next.x, z: next.z });
        chase.stuck = 0;
      } else chase.stuck += pursuitStep;
      if (distance(chase.pose, frame.player) <= BITE_RANGE && canSee(chase.pose, frame.player)) {
        this.finish("bitten");
        return;
      }
      // Fully trapped or circling too long: end without a wallet outcome, never cross the solid.
      if (chase.stuck > 4 || chase.elapsed > MAX_CHASE_SECONDS) this.returnHome(chase);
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
      if (range <= BARK_RANGE && !this.barked.has(dog.id) && canSee(dog.position, frame.player)) {
        this.barked.add(dog.id);
        this.bark(dog.id);
      }
      if (range <= closest && canSee(dog.position, frame.player)) {
        this.approach = dog;
        closest = range;
      }
    }
  }

  private move(dog: Active, point: DogPoint, gait: "walk" | "run") {
    if (distance(point, dog.pose) < .001) { dog.pose.gait = "idle"; return false; }
    dog.pose = { ...point, yaw: Math.atan2(point.x - dog.pose.x, point.z - dog.pose.z), gait };
    return true;
  }

  private returnHome(dog: Active) {
    this.chasing = null;
    this.returning = dog;
    dog.route = new DogRoute();
    dog.stuck = 0;
    dog.pose.gait = "idle";
  }

  private finish(outcome: DogEncounterOutcome) {
    const active = this.chasing;
    if (!active) return;
    // A chase cannot settle again after entering the return phase, even in the same frame.
    this.returnHome(active);
    const [min, max] = outcome === "escaped" ? DOG_ESCAPE_REWARD_VND : DOG_BITE_COST_VND;
    const roll = this.random();
    const unit = Number.isFinite(roll) ? Math.max(0, Math.min(1 - Number.EPSILON, roll)) : .5;
    const magnitude = min + Math.floor(unit * (max - min + 1));
    const applied = this.host.settle(outcome, magnitude);
    // Use the money actually applied to the wallet, not the proposed amount.
    this.result = { outcome, amount: Math.abs(applied ?? 0) };
    this.resultSeconds = OUTCOME_SECONDS;
    if (outcome === "escaped" && applied !== null && applied > 0) this.cash();
    if (outcome === "bitten" && applied !== null && applied < 0) this.bitten?.();
  }
}
