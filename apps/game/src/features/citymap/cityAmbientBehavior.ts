import { boundsAt, makeClearanceIndex } from "./cityRoadFurnitureClearance";
import type { CityRect } from "./cityGen";
import type { PedestrianWaypoint, SmartPedestrianAgent } from "../testbus/openworld/traffic/pedestrianBrain";
import { BUS_SHELTER_ROOF } from "../testbus/openworld/simulation/busShelterRoof";
import { ROUTE } from "../testbus/openworld/simulation/transit";

const DECISION_SECONDS = 0.16;
const AGENTS_PER_DECISION = 6;
const ACTIVE_RADIUS = 64;
const COVER_RADIUS = 22;
const MAX_COVER_CHOICES = 9;
const BODY_CLEARANCE = 0.37;
const START_RAIN = 0.23;
const STOP_RAIN = 0.10;
const DRY_HOLD_SECONDS = 2;
const ARRIVAL_RADIUS = 0.32;
const distanceSq = (a: PedestrianWaypoint, b: PedestrianWaypoint) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;

export interface CityLocalSocialSite {
  id: string;
  roof: CityRect;
  sidewalk: CityRect;
  conversation: readonly [PedestrianWaypoint, PedestrianWaypoint];
}

export const CITY_LOCAL_SOCIAL_SITES: readonly CityLocalSocialSite[] = [ROUTE.originZ, ROUTE.destinationZ].map((z, i) => {
  const roof = BUS_SHELTER_ROOF;
  return {
    id: `bus-shelter-${i}`,
    roof: { x0: roof.x0, x1: roof.x1, z0: z + roof.centerZ - roof.depth / 2, z1: z + roof.centerZ + roof.depth / 2 },
    // Only the short native sidewalk section around each shelter, never the bus/road lane.
    sidewalk: { x0: 0.5, x1: 5.8, z0: z - 11, z1: z + 11 },
    // Start between the parasol stall and the shelter, so the jog doesn't cross the counter.
    conversation: [{ x: 2.64, z: z - 3.60 }, { x: 2.64, z: z - 4.95 }],
  };
});

interface CoverSlot extends PedestrianWaypoint {
  owner?: string;
}
interface CoverSite extends CityRect {
  center: PedestrianWaypoint;
  slots?: CoverSlot[];
}

type Mood = "normal" | "chat" | "rushing" | "under-cover" | "returning";

interface CrowdMember {
  agent: SmartPedestrianAgent;
  partner?: SmartPedestrianAgent;
  origin?: PedestrianWaypoint;
  cover?: CoverSlot;
  mood: Mood;
  phaseOffset: number;
  checkAgainAt: number;
  lastProgressAt: number;
  bestDistanceSq: number;
}

export interface CityAmbientOptions {
  coverRects: readonly CityRect[];
  solidRects: readonly CityRect[];
  onSidewalk: (x: number, z: number) => boolean;
}

/** A bounded city-only planner. The traffic brain still owns steering, collisions and signals. */
export class CityAmbientBehavior {
  private readonly members: CrowdMember[];
  private readonly byId = new Map<string, CrowdMember>();
  private readonly coverSites = makeClearanceIndex<CoverSite>();
  private readonly reservedSlots = new Set<CoverSlot>();
  private readonly solidIndex: ReturnType<typeof makeClearanceIndex>;
  private readonly onSidewalk: CityAmbientOptions["onSidewalk"];
  private raining = false;
  private dryTime = 0;
  private time = 0;
  private decisionTime = 0;
  private cursor = 0;

  constructor(agents: readonly SmartPedestrianAgent[], partners: ReadonlyMap<string, string>, options: CityAmbientOptions) {
    this.solidIndex = makeClearanceIndex(options.solidRects);
    this.onSidewalk = options.onSidewalk;
    const agentsById = new Map(agents.map((agent) => [agent.id, agent]));
    this.members = agents.filter((agent) => agent.activity !== "vendor").map((agent, i) => ({
      agent,
      partner: agentsById.get(partners.get(agent.id) ?? ""),
      mood: "normal",
      phaseOffset: ((i * 19) % 13) * 0.61,
      checkAgainAt: 0,
      lastProgressAt: 0,
      bestDistanceSq: Infinity,
    }));
    for (const member of this.members) this.byId.set(member.agent.id, member);

    for (const rect of options.coverRects) this.coverSites.add({
      ...rect, center: { x: (rect.x0 + rect.x1) * 0.5, z: (rect.z0 + rect.z1) * 0.5 },
    });
  }

  private slotsOf(site: CoverSite): CoverSlot[] {
    if (site.slots) return site.slots;
    const { x: cx, z: cz } = site.center;
    const alongX = site.x1 - site.x0 > site.z1 - site.z0;
    const narrow = Math.min(site.x1 - site.x0, site.z1 - site.z0);
    const acrossOffsets = narrow >= 2.1 ? [0, -0.75, 0.75] : [0];
    const slots: CoverSlot[] = [];
    // Compute on demand around the wet player, not for several thousand roofs during mount.
    for (const along of [0, -1.05, 1.05, -2.25, 2.25]) {
      for (const across of acrossOffsets) {
        const x = cx + (alongX ? along : across);
        const z = cz + (alongX ? across : along);
        if (x - BODY_CLEARANCE < site.x0 || x + BODY_CLEARANCE > site.x1 ||
            z - BODY_CLEARANCE < site.z0 || z + BODY_CLEARANCE > site.z1 || !this.canStep(x, z)) continue;
        slots.push({ x, z });
      }
    }
    return site.slots = slots;
  }

  isChatting(id: string): boolean {
    return this.byId.get(id)?.mood === "chat";
  }

  isRushing(id: string): boolean {
    return this.byId.get(id)?.mood === "rushing";
  }

  getMood(id: string): Mood | undefined {
    return this.byId.get(id)?.mood;
  }

  /** Only a few nearby people reconsider per decision. No new render or physics loop. */
  update(dt: number, x: number, z: number, rainIntensity: number): void {
    this.time += dt;
    if (rainIntensity >= START_RAIN) {
      this.raining = true;
      this.dryTime = 0;
    } else if (this.raining) {
      this.dryTime = rainIntensity <= STOP_RAIN ? this.dryTime + dt : 0;
      if (this.dryTime >= DRY_HOLD_SECONDS) this.raining = false;
    }
    if (!this.members.length || this.time < this.decisionTime) return;
    this.decisionTime = this.time + DECISION_SECONDS;
    for (let i = 0; i < Math.min(AGENTS_PER_DECISION, this.members.length); i += 1) {
      const member = this.members[this.cursor];
      this.cursor = (this.cursor + 1) % this.members.length;
      const dx = member.agent.x - x, dz = member.agent.z - z;
      if (dx * dx + dz * dz > ACTIVE_RADIUS * ACTIVE_RADIUS && member.mood === "normal") continue;
      this.decide(member);
    }
  }

  private readonly canStep = (x: number, z: number): boolean =>
    this.onSidewalk(x, z) && !this.solidIndex.hits(boundsAt(x, z, BODY_CLEARANCE));

  private clearPath(from: PedestrianWaypoint, to: PedestrianWaypoint, reserved: readonly CoverSlot[] = []): boolean {
    const distance = Math.sqrt(distanceSq(from, to));
    const steps = Math.ceil(distance / 0.37);
    for (let step = 0; step <= steps; step += 1) {
      const fraction = steps ? step / steps : 0;
      const x = from.x + (to.x - from.x) * fraction;
      const z = from.z + (to.z - from.z) * fraction;
      if (!this.canStep(x, z) || reserved.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 0.86 ** 2)) return false;
    }
    return true;
  }

  private selectCover(member: CrowdMember): CoverSlot | undefined {
    const agent = member.agent;
    const nearby = this.coverSites.query(boundsAt(agent.x, agent.z, COVER_RADIUS))
      .sort((a, b) => distanceSq(agent, a.center) - distanceSq(agent, b.center))
      .slice(0, 4);
    const occupied = [...this.reservedSlots].filter((slot) => distanceSq(agent, slot) <= (COVER_RADIUS + 1) ** 2);
    for (const site of nearby) {
      const broadShelter = Math.min(site.x1 - site.x0, site.z1 - site.z0) >= 2.1;
      const choices = this.slotsOf(site).filter((slot) => !slot.owner && distanceSq(agent, slot) <= COVER_RADIUS * COVER_RADIUS)
        // Fill the back of a bus shelter first so the following person needn't push through a settled resident.
        .sort((a, b) => (broadShelter ? -1 : 1) * (distanceSq(agent, a) - distanceSq(agent, b)));
      const available = choices.slice(0, MAX_COVER_CHOICES).find((slot) => this.clearPath(agent, slot, occupied));
      if (available) return available;
    }
    return undefined;
  }

  private releaseCover(member: CrowdMember): void {
    if (member.cover?.owner === member.agent.id) {
      delete member.cover.owner;
      this.reservedSlots.delete(member.cover);
    }
    member.cover = undefined;
  }

  private walkTo(member: CrowdMember, target: PedestrianWaypoint, speed: number): void {
    const existing = member.agent.sidewalkIntent;
    if (existing?.target !== target || existing.speed !== speed) {
      member.agent.sidewalkIntent = { target, speed, canStep: this.canStep };
    }
  }

  private settle(member: CrowdMember, target: PedestrianWaypoint, face?: PedestrianWaypoint): void {
    const previous = member.agent.sidewalkIntent;
    if (previous?.target !== target || previous.speed !== 0 || previous.face !== face) {
      member.agent.sidewalkIntent = { target, speed: 0, face };
    }
  }

  private resume(member: CrowdMember): void {
    this.releaseCover(member);
    member.mood = "normal";
    member.origin = undefined;
    member.agent.sidewalkIntent = undefined;
  }

  private decide(member: CrowdMember): void {
    const { agent, partner } = member;
    if (agent.phase !== "sidewalk") return; // Let an active zebra crossing finish normally.
    if (this.raining) {
      if (member.mood === "chat") this.resume(member);
      if (member.cover) {
        const remaining = distanceSq(agent, member.cover);
        if (remaining <= ARRIVAL_RADIUS ** 2) {
          member.mood = "under-cover";
          this.settle(member, member.cover);
        } else if (member.mood === "rushing") {
          if (remaining + 0.08 < member.bestDistanceSq) {
            member.lastProgressAt = this.time;
            member.bestDistanceSq = remaining;
          } else if (this.time - member.lastProgressAt > 5) {
            // A newly occupied or contested spot must not make a resident run in place forever.
            this.resume(member);
            member.checkAgainAt = this.time + 6;
          }
        } else {
          member.mood = "rushing";
          member.lastProgressAt = this.time;
          member.bestDistanceSq = remaining;
          this.walkTo(member, member.cover, 2.25);
        }
        return;
      }
      if (this.time < member.checkAgainAt) return;
      const cover = this.selectCover(member);
      if (!cover) {
        member.checkAgainAt = this.time + 5 + member.phaseOffset * 0.5;
        return;
      }
      member.origin ??= { x: agent.x, z: agent.z };
      member.cover = cover;
      cover.owner = agent.id;
      this.reservedSlots.add(cover);
      member.mood = "rushing";
      member.lastProgressAt = this.time;
      member.bestDistanceSq = distanceSq(agent, cover);
      this.walkTo(member, cover, 2.25);
      return;
    }

    if (member.origin) {
      if (distanceSq(agent, member.origin) <= ARRIVAL_RADIUS ** 2) {
        this.resume(member);
      } else if (member.mood === "returning") {
        const remaining = distanceSq(agent, member.origin);
        if (remaining + 0.08 < member.bestDistanceSq) {
          member.bestDistanceSq = remaining;
          member.lastProgressAt = this.time;
        } else if (this.time - member.lastProgressAt > 6) {
          this.resume(member);
        }
      } else if (this.clearPath(agent, member.origin)) {
        this.releaseCover(member);
        member.mood = "returning";
        member.bestDistanceSq = distanceSq(agent, member.origin);
        member.lastProgressAt = this.time;
        this.walkTo(member, member.origin, agent.baseSpeed || 1.05);
      } else {
        this.resume(member);
      }
      return;
    }

    if (partner?.phase === "sidewalk" && distanceSq(agent, partner) < 3.1) {
      // Each local pair already has standing space. Face the other person, then periodically
      // fall back to idle to avoid an endless synchronized conversation.
      const pairPhase = (this.time + (member.phaseOffset + (this.byId.get(partner.id)?.phaseOffset ?? 0)) * 0.5) % 22;
      if (pairPhase < 15) {
        member.mood = "chat";
        this.settle(member, agent, partner);
        return;
      }
    }
    if (member.mood === "chat") this.resume(member);
  }
}
