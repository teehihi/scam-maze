import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import type { City, CityProp, CityStreet } from "./cityGen";
import type { HumanPresenceSystem } from "../testbus/openworld/simulation/humanPresence";
import type { SaigonTrafficManager } from "../testbus/openworld/traffic";
import type { PedestrianActivity, PedestrianAxis, PedestrianStaticObstacle, PedestrianWaypoint, SmartPedestrianAgent } from "../testbus/openworld/traffic/pedestrianBrain";
import { upgradeHumanMaterials } from "../testbus/openworld/simulation/humanRealism";
import { disposeScene } from "../testbus/openworld/simulation/scene-kit";
import { streetClips, type StreetClips } from "../testbus/openworld/simulation/streetClips";
import { CityNpcSunglasses, wearsCitySunglasses } from "./cityNpcSunglasses";
import { CityResidentMotion, makeResidentNodClip } from "./cityResidentMotion";
import { CityAmbientBehavior, type CityAmbientOptions, type CityLocalSocialSite } from "./cityAmbientBehavior";
import { boundsAt, makeClearanceIndex } from "./cityRoadFurnitureClearance";
import type { CityTrafficExtension } from "./cityTraffic";
import { inRealWorld } from "./realWorldFootprint";
import { humanoGameplayEnabled, humanoPreviewMode, CityHumanoPreview, type HumanoTemplate } from "./cityHumanoPreview";
import { CityEgyptianGameplay, configuredEgyptianGameplayFiles, makeEgyptianGameplaySlots, type EgyptianGameplayTemplate } from "./cityEgyptianGameplay";
import { allowEgyptianPreview, CityEgyptianPreview, EGYPTIAN_PREVIEW_FILE } from "./cityEgyptianPreview";

const CURB_HEIGHT = 0.17;
const WALKER_RADIUS = 0.34;
const WALKER_VIEW_RADIUS = 220;
const REAL_NPC_VISUAL_RADIUS = 46;
const DEFAULT_REAL_NPC_BUDGET = 14;
const SOFTWARE_REAL_NPC_BUDGET = 4;
const HUMAN_COLLISION_RADIUS = 20;

/** Keep a small, visible skinned-GLB LOD in software mode without restoring the full rig cost. */
export function resolveRealNpcVisualBudget(software: boolean, requested = DEFAULT_REAL_NPC_BUDGET): number {
  const budget = Math.max(0, Math.floor(Number.isFinite(requested) ? requested : DEFAULT_REAL_NPC_BUDGET));
  return software ? Math.min(budget, SOFTWARE_REAL_NPC_BUDGET) : budget;
}

const RESIDENT_MODEL_ASSETS = [
  { key: "npc-alan.optimized", file: "npc-alan.optimized.glb", vendor: false },
  { key: "npc-sofia.optimized", file: "npc-sofia.optimized.glb", vendor: false },
  { key: "npc-linmei.optimized", file: "npc-linmei.optimized.glb", vendor: false },
  { key: "manvn.optimized", file: "manvn.optimized.glb", vendor: false },
  { key: "banhmi-vendor.optimized", file: "banhmi-vendor.optimized.glb", vendor: true },
] as const;

export interface CityPedestrianSpawn {
  id: string;
  x: number;
  z: number;
  baseSpeed: number;
  canCross: boolean;
  seed: number;
  route?: readonly PedestrianWaypoint[];
  routeIndex?: number;
  routeDirection?: 1 | -1;
  crossingAxis?: PedestrianAxis;
  crossingDelay?: number;
  activity: PedestrianActivity;
  partnerId?: string;
}

export interface CityPedestrianPlan {
  spawns: CityPedestrianSpawn[];
  staticObstacles: PedestrianStaticObstacle[];
  walking: number;
  gathering: number;
  corridorsUsed: number;
}

export interface CityPedestrianPopulationOptions {
  software?: boolean;
  maxWalkers?: number;
  maxGathering?: number;
  /** Number of nearest residents using real skinned NPC GLBs. */
  maxRealNpcVisuals?: number;
  humanPresence?: HumanPresenceSystem;
  /** Optional world height for short elevated sidewalks/crossings. */
  groundHeightAt?: (x: number, z: number) => number | undefined;
  /** Native sidewalk shelters plus generated, actually rendered street canopies. */
  ambient?: CityAmbientOptions & { localSites: readonly CityLocalSocialSite[] };
}

interface SidewalkCorridor {
  street: CityStreet;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  length: number;
  axis: PedestrianAxis;
  sidewalkOffset: number;
}

interface SidewalkSegment {
  corridor: SidewalkCorridor;
  side: -1 | 1;
  from: number;
  to: number;
}

interface PresenceProxy {
  object: THREE.Object3D;
  unregister: () => void;
}

interface ResidentTemplate {
  key: string;
  vendor: boolean;
  scene: THREE.Object3D;
  clips: StreetClips;
}

interface ResidentVisual {
  root: THREE.Group;
  motion: CityResidentMotion;
  humano: HumanoTemplate | null;
  egyptianAsset?: string;
}


function hash(value: string | number): number {
  const text = String(value);
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

function sidewalkWidth(street: CityStreet): number {
  return street.klass === "avenue" ? 2.8 : street.klass === "alley" ? 0.45 : 1.6;
}

function isWalkable(city: City, x: number, z: number): boolean {
  const i = Math.floor((x - city.frame.x0) / city.walk.step);
  const j = Math.floor((z - city.frame.z0) / city.walk.step);
  if (i < 0 || j < 0 || i >= city.walk.nx || j >= city.walk.nz) return false;
  return city.walk.cells[j * city.walk.nx + i] === 0;
}

function makeCorridor(street: CityStreet): SidewalkCorridor | null {
  if (street.insideBlock || street.points.length !== 2 || street.widthM < 6) return null;
  if (street.klass !== "avenue" && street.klass !== "street" && street.klass !== "bridge") return null;
  const [a, b] = street.points;
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const length = Math.hypot(dx, dz);
  if (length < 48 || Math.min(Math.abs(dx), Math.abs(dz)) > 0.75) return null;
  const tx = dx / length;
  const tz = dz / length;
  return {
    street,
    ax: a[0],
    az: a[1],
    bx: b[0],
    bz: b[1],
    tx,
    tz,
    nx: -tz,
    nz: tx,
    length,
    axis: Math.abs(dx) >= Math.abs(dz) ? "ew" : "ns",
    sidewalkOffset: street.widthM / 2 + sidewalkWidth(street) / 2 + 0.05,
  };
}

function sidewalkPoint(corridor: SidewalkCorridor, along: number, side: -1 | 1): PedestrianWaypoint {
  const s = Math.max(0, Math.min(corridor.length, along));
  return {
    x: corridor.ax + corridor.tx * s + corridor.nx * corridor.sidewalkOffset * side,
    z: corridor.az + corridor.tz * s + corridor.nz * corridor.sidewalkOffset * side,
  };
}

function sidewalkPathClear(city: City, corridor: SidewalkCorridor, side: -1 | 1, from: number, to: number): boolean {
  const samples = Math.max(2, Math.ceil((to - from) / 2));
  for (let i = 0; i <= samples; i += 1) {
    const p = sidewalkPoint(corridor, from + ((to - from) * i) / samples, side);
    if (!isWalkable(city, p.x, p.z) || inRealWorld(p.x, p.z, 1.8)) return false;
  }
  return true;
}

/** Split a road's sidewalk at map-owned footprints instead of discarding an otherwise usable street. */
function collectSidewalkSegments(city: City, corridors: readonly SidewalkCorridor[]): SidewalkSegment[] {
  const segments: SidewalkSegment[] = [];
  const sampleStep = 2.5;
  const minimumLength = 22;

  for (const corridor of corridors) {
    const trim = Math.min(7, corridor.length * 0.08);
    const first = trim;
    const last = corridor.length - trim;
    if (last - first < minimumLength + sampleStep * 3) continue;

    for (const side of [-1, 1] as const) {
      let runStart: number | null = null;
      let runEnd = first;
      const commitRun = () => {
        if (runStart === null) return;
        // Keep agents away from a blocked sample cell at either end of a usable sidewalk section.
        const from = runStart + sampleStep;
        const to = runEnd - sampleStep;
        if (to - from >= minimumLength && sidewalkPathClear(city, corridor, side, from, to)) {
          segments.push({ corridor, side, from, to });
        }
        runStart = null;
      };

      const sampleCount = Math.ceil((last - first) / sampleStep);
      for (let i = 0; i <= sampleCount; i += 1) {
        const along = Math.min(last, first + i * sampleStep);
        const point = sidewalkPoint(corridor, along, side);
        const clear = isWalkable(city, point.x, point.z) && !inRealWorld(point.x, point.z, 1.8);
        if (clear) {
          if (runStart === null) runStart = along;
          runEnd = along;
        } else {
          commitRun();
        }
      }
      commitRun();
    }
  }
  return segments;
}

function nearestSidewalk(city: City, corridors: readonly SidewalkCorridor[], x: number, z: number): {
  point: PedestrianWaypoint;
  corridor: SidewalkCorridor;
} | null {
  let best: { point: PedestrianWaypoint; corridor: SidewalkCorridor; distance: number } | null = null;
  for (const corridor of corridors) {
    const vx = x - corridor.ax;
    const vz = z - corridor.az;
    const along = Math.max(7, Math.min(corridor.length - 7, vx * corridor.tx + vz * corridor.tz));
    const centerX = corridor.ax + corridor.tx * along;
    const centerZ = corridor.az + corridor.tz * along;
    const sideDot = (x - centerX) * corridor.nx + (z - centerZ) * corridor.nz;
    const firstSide: -1 | 1 = sideDot < 0 ? -1 : 1;
    for (const side of [firstSide, firstSide === 1 ? -1 : 1] as const) {
      const point = sidewalkPoint(corridor, along, side);
      const distance = Math.hypot(point.x - x, point.z - z);
      if (distance > 36 || !isWalkable(city, point.x, point.z) || inRealWorld(point.x, point.z, 1.8)) continue;
      if (!best || distance < best.distance) best = { point, corridor, distance };
    }
  }
  return best ? { point: best.point, corridor: best.corridor } : null;
}

function makeStaticObstacles(city: City): PedestrianStaticObstacle[] {
  const obstacles: PedestrianStaticObstacle[] = [];
  for (const building of city.buildings) {
    if (building.walkable) continue;
    obstacles.push({
      id: `building:${building.id}`,
      x0: building.x0,
      x1: building.x1,
      z0: building.z0,
      z1: building.z1,
    });
  }
  const radiusByKind: Record<CityProp["kind"], number> = {
    tree: 0.68,
    lamp: 0.28,
    bin: 0.36,
    moto: 0.9,
    stall: 0.82,
    sign: 0.32,
    cone: 0.24,
    hoarding: 0.85,
    tank: 0.48,
    clothes: 0.72,
    shrine: 0.68,
  };
  city.props.forEach((prop, index) => {
    const r = radiusByKind[prop.kind];
    obstacles.push({
      id: `prop:${index}`,
      x0: prop.x - r,
      x1: prop.x + r,
      z0: prop.z - r,
      z1: prop.z + r,
    });
  });
  return obstacles;
}

/** Pure placement plan: easy to validate without WebGL or starting a second simulation. */
export function buildCityPedestrianPlan(
  city: City,
  extension: CityTrafficExtension,
  options: Pick<CityPedestrianPopulationOptions, "software" | "maxWalkers" | "maxGathering" | "ambient"> = {},
): CityPedestrianPlan {
  const software = Boolean(options.software);
  const walkerLimit = Math.max(0, Math.floor(options.maxWalkers ?? (software ? 78 : 150)));
  const gatheringLimit = Math.max(0, Math.floor(options.maxGathering ?? (software ? 18 : 36)));
  const streetById = new Map(city.streets.map((street) => [street.id, street]));
  const corridors = extension.corridorStreetIds
    .map((id) => streetById.get(id))
    .filter((street): street is CityStreet => Boolean(street))
    .map(makeCorridor)
    .filter((corridor): corridor is SidewalkCorridor => corridor !== null);
  const sidewalkSegments = collectSidewalkSegments(city, corridors);
  const corridorsUsed = new Set(sidewalkSegments.map((segment) => segment.corridor.street.id)).size;
  const spawns: CityPedestrianSpawn[] = [];
  let walking = 0;

  if (sidewalkSegments.length && walkerLimit) {
    const allocation = new Array<number>(sidewalkSegments.length).fill(0);
    const segmentForWalker = (i: number) =>
      Math.min(sidewalkSegments.length - 1, Math.floor(((i + 0.5) * sidewalkSegments.length) / walkerLimit));
    for (let i = 0; i < walkerLimit; i += 1) allocation[segmentForWalker(i)] += 1;
    const ordinal = new Array<number>(sidewalkSegments.length).fill(0);

    for (let i = 0; i < walkerLimit; i += 1) {
      const segmentIndex = segmentForWalker(i);
      const segment = sidewalkSegments[segmentIndex];
      const { corridor, side, from, to } = segment;
      const localOrdinal = ordinal[segmentIndex]++;
      const segmentCount = allocation[segmentIndex];
      const seed = hash(`walk:${corridor.street.id}:${side}:${segmentIndex}:${localOrdinal}`);
      const evenPosition = (localOrdinal + 0.5) / segmentCount;
      const jitter = (((seed >>> 8) % 1000) / 999 - 0.5) * Math.min(0.16, 0.32 / segmentCount);
      const positionT = Math.max(0.12, Math.min(0.88, evenPosition + jitter));
      const route = [sidewalkPoint(corridor, from, side), sidewalkPoint(corridor, to, side)];
      const x = route[0].x + (route[1].x - route[0].x) * positionT;
      const z = route[0].z + (route[1].z - route[0].z) * positionT;
      if (!isWalkable(city, x, z) || inRealWorld(x, z, 1.8)) continue;

      const routeIndex: 0 | 1 = positionT < 0.5 ? 0 : 1;
      spawns.push({
        id: `CITY_WALK_${i}`,
        x,
        z,
        baseSpeed: 0.78 + ((seed >>> 20) % 6) * 0.09,
        canCross: true,
        seed: 1000 + i,
        route,
        routeIndex,
        routeDirection: routeIndex === 0 ? 1 : -1,
        crossingAxis: corridor.axis,
        crossingDelay: 2 + (i % 7),
        activity: "walking",
      });
      walking += 1;
    }
  }

  let gathering = 0;
  const activityBudget = gatheringLimit;
  if (activityBudget >= 2) {
    const stallSites = city.props
      .filter((prop) => prop.kind === "stall" && !inRealWorld(prop.x, prop.z, 2))
      .map((prop, index) => ({ prop, key: hash(`stall:${index}:${prop.x}:${prop.z}`) }))
      .sort((a, b) => a.key - b.key);
    const poiSites = city.pois
      .filter((poi) => poi.tier === "shop" || poi.tier === "venue")
      .map((poi) => ({ poi, key: hash(`poi:${poi.id}`) }))
      .sort((a, b) => a.key - b.key);
    let groupIndex = 0;

    const cityObstacles = makeClearanceIndex(options.ambient?.solidRects ?? []);
    const pointClear = (point: PedestrianWaypoint) => !cityObstacles.hits(boundsAt(point.x, point.z, 0.39));
    const addPair = (
      first: PedestrianWaypoint, second: PedestrianWaypoint,
      activityA: PedestrianActivity, activityB: PedestrianActivity, seed: number,
    ): boolean => {
      if (gathering + 2 > activityBudget || !pointClear(first) || !pointClear(second)) return false;
      if (spawns.some((p) => (p.x - first.x) ** 2 + (p.z - first.z) ** 2 < 0.92 ** 2 ||
        (p.x - second.x) ** 2 + (p.z - second.z) ** 2 < 0.92 ** 2)) return false;
      const a = `CITY_GATHER_${groupIndex}_A`;
      const b = `CITY_GATHER_${groupIndex}_B`;
      const talks = activityA === "talking" && activityB === "talking";
      spawns.push(
        { ...first, id: a, baseSpeed: 0, canCross: false, activity: activityA, seed: 5000 + seed, partnerId: talks ? b : undefined },
        { ...second, id: b, baseSpeed: 0, canCross: false, activity: activityB, seed: 5100 + seed, partnerId: talks ? a : undefined },
      );
      groupIndex += 1;
      gathering += 2;
      return true;
    };
    for (const site of options.ambient?.localSites ?? []) {
      // The screen-space corridor is a real native sidewalk, not necessarily in city.walk.
      // Try a few slots near the shelter without blocking seats, front posts or store colliders.
      for (const shift of [0, -1.5, 2, -2.7]) {
        const [a, b] = site.conversation.map((p) => ({ x: p.x, z: p.z + shift }));
        if (options.ambient!.onSidewalk(a.x, a.z) && options.ambient!.onSidewalk(b.x, b.z) &&
            addPair(a, b, "talking", "talking", 600 + groupIndex)) break;
      }
    }
    const addGroup = (anchor: PedestrianWaypoint, activityA: PedestrianActivity, activityB: PedestrianActivity, seed: number) => {
      const spot = nearestSidewalk(city, corridors, anchor.x, anchor.z);
      if (!spot) return false;
      const { point, corridor } = spot;
      for (const shift of [0, 2.5, -2.5, 4.5, -4.5]) {
        const candidate = (offset: number) => ({ x: point.x + corridor.tx * offset, z: point.z + corridor.tz * offset });
        const a = candidate(shift - 0.72), b = candidate(shift + 0.72);
        if ([a, b].every((p) => isWalkable(city, p.x, p.z) && !inRealWorld(p.x, p.z, 1.8)) &&
            addPair(a, b, activityA, activityB, seed)) return true;
      }
      return false;
    };

    // Some stalls/POIs sit inside a block with no usable sidewalk within reach. Try the remaining
    // deterministic sites rather than silently losing part of the configured gathering budget.
    for (let i = 0; i < stallSites.length && gathering < activityBudget; i += 1) {
      const prop = stallSites[i].prop;
      const pair = i % 3 === 1;
      addGroup(prop, pair ? "talking" : "vendor", pair ? "talking" : "queue", i);
    }
    for (let i = 0; i < poiSites.length && gathering < activityBudget; i += 1) {
      const poi = poiSites[i].poi;
      addGroup(poi, "talking", i % 3 === 1 ? "phone" : "talking", 100 + i);
    }
  }

  return {
    spawns,
    staticObstacles: makeStaticObstacles(city),
    walking,
    gathering,
    corridorsUsed,
  };
}

/** Skinned city resident visuals + collision proxies; movement and crosswalk decisions stay in TrafficManager. */
export class CityPedestrianPopulation {
  readonly root = new THREE.Group();
  readonly plan: CityPedestrianPlan;
  private readonly traffic: SaigonTrafficManager;
  private readonly presence?: HumanPresenceSystem;
  private readonly groundHeightAt?: CityPedestrianPopulationOptions["groundHeightAt"];
  private readonly agents: SmartPedestrianAgent[];
  private readonly ambient?: CityAmbientBehavior;
  private readonly collisionRoot = new THREE.Group();
  private readonly realNpcVisuals = new Map<string, ResidentVisual>();
  private humanoPreview: CityHumanoPreview | null = null;
  private egyptianGameplay: CityEgyptianGameplay | null = null;
  private egyptianPreview: CityEgyptianPreview | null = null;
  private residentTemplates: ResidentTemplate[] = [];
  private sunglasses: CityNpcSunglasses | null = null;
  private readonly maxRealNpcVisuals: number;
  private readonly npcVisualsEnabled: boolean;
  private readonly software: boolean;
  private readonly presenceProxies = new Map<string, PresenceProxy>();
  private readonly visibleIds = new Set<string>();
  private readonly seeds = new Map<string, number>();
  private disposed = false;

  constructor(
    traffic: SaigonTrafficManager,
    city: City,
    extension: CityTrafficExtension,
    parent: THREE.Object3D,
    options: CityPedestrianPopulationOptions = {},
  ) {
    this.traffic = traffic;
    this.presence = options.humanPresence;
    this.groundHeightAt = options.groundHeightAt;
    this.software = Boolean(options.software);
    this.maxRealNpcVisuals = resolveRealNpcVisualBudget(
      this.software,
      options.maxRealNpcVisuals ?? DEFAULT_REAL_NPC_BUDGET,
    );
    this.npcVisualsEnabled = this.maxRealNpcVisuals > 0;
    this.plan = buildCityPedestrianPlan(city, extension, options);
    this.root.name = "saigon-city-pedestrian-life";
    this.collisionRoot.name = "saigon-city-pedestrian-colliders";
    this.root.add(this.collisionRoot);
    this.traffic.pedestrians.registerStaticObstacles(this.plan.staticObstacles);
    this.agents = this.plan.spawns.map((spawn) => {
      this.seeds.set(spawn.id, spawn.seed);
      return this.traffic.pedestrians.registerSidewalkWalker(spawn);
    });
    const partners = new Map(this.plan.spawns.flatMap((spawn) => spawn.partnerId ? [[spawn.id, spawn.partnerId]] : []));
    if (options.ambient) {
      const generatedObstacles = this.plan.staticObstacles.filter((o) => o.id.startsWith("building:"));
      this.ambient = new CityAmbientBehavior(this.agents, partners, {
        ...options.ambient,
        solidRects: [...options.ambient.solidRects, ...generatedObstacles],
      });
    }
    parent.add(this.root);
    if (this.npcVisualsEnabled && typeof location !== "undefined") {
      const mode = humanoGameplayEnabled(import.meta.env.DEV, location.hostname)
        ? "gameplay" : humanoPreviewMode(import.meta.env.DEV, location.hostname, location.search);
      if (mode) this.humanoPreview = new CityHumanoPreview(this.plan.spawns, new GLTFLoader(), mode);
    }
    if (this.npcVisualsEnabled && typeof location !== "undefined"
        && allowEgyptianPreview(import.meta.env.DEV, location)) {
      this.egyptianPreview = new CityEgyptianPreview(new GLTFLoader());
    }
    if (this.npcVisualsEnabled) {
      const files = configuredEgyptianGameplayFiles(import.meta.env.DEV, typeof location === "undefined" ? "" : location.hostname);
      if (files.length && !this.egyptianPreview) {
        this.egyptianGameplay = new CityEgyptianGameplay(new GLTFLoader(), makeEgyptianGameplaySlots(
          this.plan.spawns.filter(spawn => !this.humanoPreview?.hasSlot(spawn.id)), files,
        ));
      }
      void this.loadResidentTemplates();
    }
  }

  get count(): number {
    return this.agents.length;
  }

  get walkingCount(): number {
    return this.plan.walking;
  }

  get gatheringCount(): number {
    return this.plan.gathering;
  }

  get realNpcVisualCount(): number {
    return this.realNpcVisuals.size;
  }

  get activeCollisionCount(): number {
    return this.presenceProxies.size;
  }

  /** Read-only activity counts used by the browser regression probe. */
  behaviorCounts(): Record<"chatting" | "rushing" | "sheltered", number> {
    const counts = { chatting: 0, rushing: 0, sheltered: 0 };
    for (const agent of this.agents) {
      const mood = this.ambient?.getMood(agent.id);
      if (mood === "chat") counts.chatting += 1;
      else if (mood === "rushing") counts.rushing += 1;
      else if (mood === "under-cover") counts.sheltered += 1;
    }
    return counts;
  }

  update(dt: number, cameraX: number, cameraZ: number, rainIntensity = 0): void {
    if (this.disposed) return;
    this.ambient?.update(dt, cameraX, cameraZ, rainIntensity);
    const visible: SmartPedestrianAgent[] = [];
    const distances = new Map<string, number>();

    for (const agent of this.agents) {
      const distanceSq = (agent.x - cameraX) ** 2 + (agent.z - cameraZ) ** 2;
      distances.set(agent.id, distanceSq);
      const wasVisible = this.visibleIds.has(agent.id);
      const threshold = wasVisible ? WALKER_VIEW_RADIUS + 28 : WALKER_VIEW_RADIUS;
      const isVisible = distanceSq <= threshold * threshold;
      if (isVisible) {
        this.visibleIds.add(agent.id);
        visible.push(agent);
      } else {
        this.visibleIds.delete(agent.id);
      }
    }

    this.updateResidentVisuals(visible, distances, dt);
    for (const agent of this.agents) {
      this.updatePresenceProxy(agent, this.realNpcVisuals.has(agent.id) ? distances.get(agent.id) ?? Infinity : Infinity);
    }
    if (this.presenceProxies.size) this.root.updateMatrixWorld(true);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const agent of this.agents) {
      this.traffic.pedestrians.unregisterSidewalkWalker(agent.id);
      this.presenceProxies.get(agent.id)?.unregister();
    }
    this.presenceProxies.clear();
    for (const visual of this.realNpcVisuals.values()) this.releaseResidentVisual(visual);
    this.realNpcVisuals.clear();
    for (const template of this.residentTemplates) disposeScene(template.scene);
    this.residentTemplates = [];
    this.humanoPreview?.dispose();
    this.egyptianPreview?.dispose();
    this.egyptianGameplay?.dispose();
    this.sunglasses?.dispose();
    this.traffic.pedestrians.registerStaticObstacles([]);
    this.root.removeFromParent();
    this.root.clear();
  }

  private async loadResidentTemplates(): Promise<void> {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const [assets, glasses] = await Promise.all([Promise.all(RESIDENT_MODEL_ASSETS.map(async (asset) => {
      try {
        const gltf = await loader.loadAsync(`/assets/testbus/ow/models/${asset.file}`);
        return { asset, gltf };
      } catch (error) {
        console.warn(`[citymap] không tải được resident GLB ${asset.file}`, error);
        return null;
      }
    })), CityNpcSunglasses.load(loader)]);
    const loaded = assets.filter((entry) => entry !== null);

    if (this.disposed) {
      loaded.forEach(({ gltf }) => disposeScene(gltf.scene));
      glasses?.dispose();
      return;
    }
    this.sunglasses = glasses;

    const templates: ResidentTemplate[] = [];
    for (const { asset, gltf } of loaded) {
      const clips = await streetClips(asset.key, gltf.scene, gltf.animations);
      const idle = clips.idle ?? gltf.animations.find((clip) => /idle$/i.test(clip.name));
      if (this.disposed) {
        loaded.forEach(({ gltf: loadedScene }) => disposeScene(loadedScene.scene));
        return;
      }
      upgradeHumanMaterials(gltf.scene);
      gltf.scene.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        node.castShadow = !this.software;
        node.receiveShadow = false;
      });
      templates.push({ key: asset.key, vendor: asset.vendor, scene: gltf.scene, clips: { ...clips, idle } });
    }
    if (!templates.length) {
      console.warn("[citymap] không có resident GLB nào tải được; ẩn nhân vật thay vì dựng khối");
      return;
    }
    this.residentTemplates = templates;
  }

  private updateResidentVisuals(
    visible: readonly SmartPedestrianAgent[],
    distances: ReadonlyMap<string, number>,
    dt: number,
  ): void {
    if (!this.npcVisualsEnabled || !this.residentTemplates.length) return;
    const candidates = visible
      .filter((agent) => {
        const oldRadius = this.realNpcVisuals.has(agent.id) ? REAL_NPC_VISUAL_RADIUS + 8 : REAL_NPC_VISUAL_RADIUS;
        return (distances.get(agent.id) ?? Number.POSITIVE_INFINITY) <= oldRadius * oldRadius;
      })
      .sort((a, b) => (distances.get(a.id) ?? Infinity) - (distances.get(b.id) ?? Infinity))
      .slice(0, this.maxRealNpcVisuals);
    this.egyptianPreview?.assign(candidates);
    const selected = new Set(candidates.map((agent) => agent.id));

    for (const [id, visual] of this.realNpcVisuals) {
      if (selected.has(id)) continue;
      this.releaseResidentVisual(visual);
      this.realNpcVisuals.delete(id);
    }

    for (const agent of candidates) {
      let visual = this.realNpcVisuals.get(agent.id);
      const moving = (agent.sidewalkIntent?.speed ?? 0) > 0;
      const running = this.ambient?.isRushing(agent.id) ?? false;
      const gameplayEgyptian = this.egyptianGameplay?.forResident(agent.id);
      const egyptian = gameplayEgyptian ?? this.egyptianPreview?.forResident(agent.id);
      const egyptianAsset = gameplayEgyptian?.file ?? (egyptian ? EGYPTIAN_PREVIEW_FILE : undefined);
      const humano = egyptian ? null : this.humanoPreview?.forResident(agent.id, moving, running) ?? null;
      if (!visual || visual.humano !== humano || visual.egyptianAsset !== egyptianAsset) {
        const created = this.createResidentVisual(agent, humano, egyptian, egyptianAsset);
        if (!created) continue;
        if (visual) this.releaseResidentVisual(visual);
        visual = created;
        this.realNpcVisuals.set(agent.id, visual);
      }
      const distance = agent.activity === "walking" || (agent.sidewalkIntent?.speed ?? 0) > 0
        ? Math.hypot(agent.x - visual.root.position.x, agent.z - visual.root.position.z)
        : 0;
      visual.root.position.set(agent.x, this.residentGround(agent), agent.z);
      visual.root.rotation.y = agent.yaw;
      visual.root.visible = true;
      visual.motion.update(dt, distance, {
        running,
        talking: this.ambient?.isChatting(agent.id),
      });
    }
  }

  private releaseResidentVisual(visual: ResidentVisual): void {
    const { mixer } = visual.motion;
    mixer.stopAllAction();
    mixer.uncacheRoot(mixer.getRoot());
    visual.root.traverse(node => {
      // SkeletonUtils gives each visual its own skeleton/bone texture. Geometry
      // and materials are shared with the loaded template and are not disposed here.
      if (node instanceof THREE.SkinnedMesh) node.skeleton.dispose();
    });
    visual.root.removeFromParent();
  }

  private createResidentVisual(agent: SmartPedestrianAgent, humano: HumanoTemplate | null,
    egyptian: EgyptianGameplayTemplate | ReturnType<CityEgyptianPreview["forResident"]>,
    egyptianAsset?: string): ResidentVisual | null {
    const vendor = agent.activity === "vendor";
    const allowed = this.residentTemplates.filter((template) => vendor || (template.clips.walk && template.clips.idle));
    const matching = allowed.filter((template) => template.vendor === vendor);
    const pool = matching.length ? matching : allowed;
    if (!pool.length) return null;
    const seed = this.seeds.get(agent.id) ?? hash(agent.id);
    const template = pool[seed % pool.length];
    const model = cloneSkinned(egyptian?.scene ?? humano?.scene ?? template.scene);
    if (humano?.idle) {
      const sample = new THREE.AnimationMixer(model);
      sample.clipAction(humano.idle).play();
      sample.update(0);
    }
    const bounds = new THREE.Box3().setFromObject(model, true);
    const size = bounds.getSize(new THREE.Vector3());
    const targetHeight = template.vendor ? 1.55 : 1.58 + ((seed >>> 5) % 5) * 0.04;
    const scale = targetHeight / Math.max(size.y, 0.1);
    const center = bounds.getCenter(new THREE.Vector3());
    model.scale.multiplyScalar(scale);
    model.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
    model.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      node.castShadow = !this.software;
      node.receiveShadow = false;
    });

    const root = new THREE.Group();
    root.name = `city-real-npc-${agent.id}`;
    root.userData.asset = egyptianAsset ?? humano?.scene.name ?? template.key;
    root.position.set(agent.x, this.residentGround(agent), agent.z);
    root.rotation.y = agent.yaw;
    if (!egyptian && !humano && wearsCitySunglasses(template.key)) this.sunglasses?.fit(model);
    root.add(model);
    this.root.add(root);

    const mixer = new THREE.AnimationMixer(model);
    return {
      root,
      humano,
      egyptianAsset,
      motion: new CityResidentMotion(
        mixer, egyptian?.walk ?? (humano ? humano.walk : template.clips.walk),
        egyptian?.idle ?? (humano ? humano.idle : template.clips.idle),
        egyptian ? (egyptianAsset === EGYPTIAN_PREVIEW_FILE ? 0.317 : 0.247) * targetHeight : Math.max(0.25, template.clips.walkSpeedAt(targetHeight)),
        (seed % 97) / 97,
        egyptian ? { talk: makeResidentNodClip(model) } : humano ? { talk: humano.talk }
          : { jog: template.clips.jog, talk: template.clips.talk ?? makeResidentNodClip(model) },
      ),
    };
  }

  private residentGround(agent: SmartPedestrianAgent): number {
    return this.groundHeightAt?.(agent.x, agent.z) ?? CURB_HEIGHT;
  }

  private updatePresenceProxy(agent: SmartPedestrianAgent, distanceSq: number): void {
    if (!this.presence) return;
    const existing = this.presenceProxies.get(agent.id);
    const threshold = existing ? HUMAN_COLLISION_RADIUS + 5 : HUMAN_COLLISION_RADIUS;
    if (distanceSq > threshold * threshold) {
      if (existing) {
        existing.unregister();
        existing.object.removeFromParent();
        this.presenceProxies.delete(agent.id);
      }
      return;
    }
    if (!existing) {
      const object = new THREE.Object3D();
      object.name = `city-human-collider-${agent.id}`;
      this.collisionRoot.add(object);
      const unregister = this.presence.register({
        id: `presence:${agent.id}`,
        label: { en: "Street Resident", vi: "Người đi đường" },
        object,
        radius: WALKER_RADIUS,
        canSidestep: true,
        onBump: (dx, dz, strength) => {
          agent.vx += dx * strength * 0.42;
          agent.vz += dz * strength * 0.42;
        },
      });
      this.presenceProxies.set(agent.id, { object, unregister });
    }
    const proxy = this.presenceProxies.get(agent.id)?.object;
    if (proxy) proxy.position.set(agent.x, this.residentGround(agent), agent.z);
  }
}

export function addCityPedestrianPopulation(
  traffic: SaigonTrafficManager,
  city: City,
  extension: CityTrafficExtension,
  parent: THREE.Object3D,
  options: CityPedestrianPopulationOptions = {},
): CityPedestrianPopulation {
  return new CityPedestrianPopulation(traffic, city, extension, parent, options);
}
