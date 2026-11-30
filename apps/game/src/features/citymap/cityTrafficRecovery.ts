import {
  resolveCircleVsOBB, testOBBvsOBB, updateVehicleDynamicsAndRig, vehicleToOBB,
  type OBB2D, type PedestrianObstacle, type RoadEdge, type SaigonTrafficManager,
  type TrafficStepInput, type TurnArc, type VehicleAgent,
} from "../testbus/openworld/traffic";
import { sampleEdge, sampleTurn } from "../testbus/openworld/traffic/roadGraph";

type ObstacleRect = { x0: number; x1: number; z0: number; z1: number };
type Pose = { s: number; lat: number; x: number; z: number; yaw: number };

const MIN_STANDSTILL = 2.6;
const SCAN_INTERVAL = .22;
const MAX_REVERSE = 2.4;
const CLEARANCE = .13;

type Maneuver = {
  vehicle: VehicleAgent;
  edge: RoadEdge;
  turn?: TurnArc;
  start: number;
  shift: number;
  lat: number;
  targetLat: number;
  lane: 0 | 1;
  progress: number;
  authored: boolean;
};

// Recovery is a slow, checked motion along existing road geometry, not a teleport or a reroute.
function poseAt(plan: Maneuver, progress: number): Pose {
  const p = Math.max(0, Math.min(1, progress));
  const s = plan.start + p * plan.shift;
  const delta = plan.targetLat - plan.lat;
  const lat = plan.lat + delta * p * p * (3 - 2 * p);
  const road = plan.turn
    ? sampleTurn(plan.turn, s, lat * (1 - s / plan.turn.length)
      + plan.vehicle.targetLatOffset * s / plan.turn.length)
    : sampleEdge(plan.edge, s, lat);
  const yaw = road.yaw - Math.atan2(delta * 6 * p * (1 - p), Math.abs(plan.shift));
  return { s, lat, x: road.x, z: road.z, yaw };
}

function rectangleObb(rect: ObstacleRect): OBB2D {
  return {
    x: (rect.x0 + rect.x1) * .5, z: (rect.z0 + rect.z1) * .5,
    halfWidth: (rect.x1 - rect.x0) * .5, halfLength: (rect.z1 - rect.z0) * .5,
    fx: 0, fz: 1, rx: -1, rz: 0,
  };
}

function bodyAt(vehicle: VehicleAgent, pose: Pose): OBB2D {
  const fx = Math.sin(pose.yaw), fz = Math.cos(pose.yaw);
  return { x: pose.x, z: pose.z, fx, fz, rx: -fz, rz: fx,
    halfWidth: vehicle.halfWidth + CLEARANCE, halfLength: vehicle.halfLength + CLEARANCE };
}

function staysOnRoad(body: OBB2D, plan: Maneuver, asphalt: (x: number, z: number) => boolean) {
  const { edge, turn, authored } = plan;
  for (const length of [-body.halfLength, 0, body.halfLength]) {
    for (const width of [-body.halfWidth, 0, body.halfWidth]) {
      const x = body.x + body.fx * length + body.rx * width;
      const z = body.z + body.fz * length + body.rz * width;
      // Generated mesh tests deliberately exclude the authored streets. On authored
      // straight roads the graph's directional carriageway is the actual allowed lane strip.
      // An authored turn can only backtrack its reserved arc; there is no lateral detour.
      if (!authored && !asphalt(x, z)) return false;
      if (!turn && Math.abs((x - edge.start.x) * edge.rx + (z - edge.start.z) * edge.rz) > edge.width * .5) {
        return false;
      }
    }
  }
  return true;
}

type Scene = {
  traffic: SaigonTrafficManager;
  input: TrafficStepInput;
  asphalt: (x: number, z: number) => boolean;
  pedestrians: readonly PedestrianObstacle[];
  statics: readonly OBB2D[];
  neighbors: readonly VehicleAgent[];
};

function clearPose(plan: Maneuver, pose: Pose, scene: Scene): boolean {
  const body = bodyAt(plan.vehicle, pose);
  if (!staysOnRoad(body, plan, scene.asphalt)) return false;
  const range = body.halfLength + body.halfWidth + 2;
  if (scene.input.playerY < 1.35
    && resolveCircleVsOBB(scene.input.playerX, scene.input.playerZ, .58, body).hit) return false;
  for (const ped of scene.pedestrians) {
    if (Math.abs(ped.x - body.x) > range || Math.abs(ped.z - body.z) > range) continue;
    if (resolveCircleVsOBB(ped.x, ped.z, ped.radius + .25, body).hit
      || resolveCircleVsOBB(ped.x + ped.vx * .45, ped.z + ped.vz * .45, ped.radius + .25, body).hit) return false;
  }
  for (const other of scene.neighbors) {
    if (other === plan.vehicle) continue;
    // The shared simulation just advanced these agents. Include their near-future
    // positions too, so we don't pull across a much faster follower.
    const obb = vehicleToOBB(other);
    const inFront = (other.x - body.x) * body.fx + (other.z - body.z) * body.fz > 0;
    // Separate from a nose-to-nose jam without demanding an instant extra margin;
    // remain strictly nonintersecting, and keep the full margin behind the car.
    const actualBody = plan.shift < 0 && inFront
      ? { ...body, halfLength: plan.vehicle.halfLength, halfWidth: plan.vehicle.halfWidth } : body;
    if (testOBBvsOBB(actualBody, obb).hit) return false;
    const advance = Math.max(0, other.speed) * .5;
    if (advance > .06 && testOBBvsOBB(actualBody,
      { ...obb, x: obb.x + obb.fx * advance, z: obb.z + obb.fz * advance }).hit) return false;
  }
  for (const obstacle of scene.statics) {
    if (testOBBvsOBB(body, obstacle).hit) return false;
  }
  for (const parked of plan.edge.curbObstructions) {
    if (plan.turn) break;
    const length = body.halfLength * Math.abs(body.fx * plan.edge.tx + body.fz * plan.edge.tz)
      + body.halfWidth * Math.abs(body.rx * plan.edge.tx + body.rz * plan.edge.tz);
    const width = body.halfLength * Math.abs(body.fx * plan.edge.rx + body.fz * plan.edge.rz)
      + body.halfWidth * Math.abs(body.rx * plan.edge.rx + body.rz * plan.edge.rz);
    if (Math.abs(parked.s - pose.s) < length + parked.halfLen
      && pose.lat + width > parked.latMin && pose.lat - width < parked.latMax) return false;
  }
  return true;
}

function routeAllowsRecovery(traffic: SaigonTrafficManager, plan: Maneuver) {
  if (plan.turn) return plan.vehicle.onTurn && plan.vehicle.turnId === plan.turn.id;
  if (plan.vehicle.onTurn || plan.vehicle.edgeId !== plan.edge.id) return false;
  const end = plan.edge.length - plan.vehicle.s - plan.vehicle.halfLength;
  return end > 3 && (end > 23 || traffic.signals.getAxisState(plan.edge.toNode, plan.edge.axis).lamp === "green");
}

function chooseManeuver(
  vehicle: VehicleAgent, edge: RoadEdge, turn: TurnArc | undefined, scene: Scene,
  authored: boolean, mayReverse = true,
): Maneuver | null {
  const base: Maneuver = { vehicle, edge, turn, start: vehicle.s, shift: 0, lat: vehicle.latOffset,
    targetLat: vehicle.latOffset, lane: vehicle.laneIndex, progress: 0, authored };
  if (!routeAllowsRecovery(scene.traffic, base)) return null;
  const hazard = scene.traffic.collisions.forecastHazards(vehicle, scene.traffic.graph,
    scene.input.playerX, scene.input.playerY, scene.input.playerZ, scene.pedestrians);
  if (hazard.kind === "none" || hazard.gap > (mayReverse ? 5 : 7.5) || hazard.hazardSpeed > .65) return null;
  if (!turn && hazard.kind !== "player" && hazard.kind !== "pedestrian") {
    for (const lane of [0, 1] as const) {
      const targetLat = edge.carLaneOffsets[lane];
      if (targetLat === undefined || Math.abs(targetLat - base.lat) < .36) continue;
      const shift = Math.max(2.5, Math.abs(targetLat - base.lat) * 2.45);
      if (vehicle.s + shift + vehicle.halfLength + 3 >= edge.length) continue;
      const plan = { ...base, lane, shift, targetLat };
      const samples = Math.ceil(shift / .28);
      if (!Array.from({ length: samples }, (_, index) => poseAt(plan, (index + 1) / samples))
        .every((pose) => clearPose(plan, pose, scene))) continue;
      // Ensure there is somewhere to go in the new lane and we aren't just moving the jam sideways.
      const forwardRoom = Math.min(4, edge.length - vehicle.halfLength - 2 - vehicle.s - shift);
      if (forwardRoom < 1.6) continue;
      const accepted = [forwardRoom / 2, forwardRoom].every((ahead) => {
        const s = vehicle.s + shift + ahead;
        return clearPose(plan, { ...sampleEdge(edge, s, targetLat), s, lat: targetLat }, scene);
      });
      if (accepted) return plan;
    }
  }

  // No safe side gap: one short reverse. Keep the rear on this same segment rather than
  // backing into the previous intersection or returning across the current stop line.
  if (!mayReverse) return null;
  const max = Math.min(MAX_REVERSE, vehicle.s - vehicle.halfLength - 1);
  for (let distance = max; distance >= .72; distance -= .35) {
    const plan = { ...base, shift: -distance };
    const samples = Math.ceil(distance / .22);
    if (Array.from({ length: samples }, (_, index) => poseAt(plan, (index + 1) / samples))
      .every((pose) => clearPose(plan, pose, scene))) return plan;
  }
  return null;
}

export function installCityTrafficRecovery(traffic: SaigonTrafficManager, options: {
  generatedEdges: Iterable<string>;
  /** Opt in only from the actual chapter; the standalone TestBus engine is never wrapped. */
  authoredEdges?: Iterable<string>;
  asphalt: Scene["asphalt"];
  solids: () => readonly ObstacleRect[];
}): () => void {
  const ownedEdges = new Set(options.generatedEdges);
  const authoredEdges = new Set(options.authoredEdges);
  const ambientAuthoredVehicle = /^(DIST_VEH_|LTT_TAXI_|LTT_VAN_)\d+$/;
  const active = new Map<string, Maneuver>();
  const cooldown = new Map<string, number>();
  const step = traffic.step;
  let time = 0;
  let scan = 0;
  const withRecovery: typeof step = (input) => {
    const dt = Math.max(.001, Math.min(.05, input.dt));
    time += dt;
    scan -= dt;
    // Manoeuvring city agents still block other cars and the player in the normal collision grid.
    // They are excluded from the base integrator only for the single frame that we control them.
    for (const plan of active.values()) plan.vehicle.externalControl = true;
    try { step.call(traffic, input); }
    finally { for (const plan of active.values()) plan.vehicle.externalControl = false; }

    const peds = (): PedestrianObstacle[] => [
      ...traffic.pedestrians.agents.map((p) => ({ id: p.id, x: p.x, z: p.z, vx: p.vx, vz: p.vz,
        radius: p.radius, inCrosswalkId: p.crosswalkId })),
      ...(input.extraPedestrians ?? []),
    ];
    let pedestrians: PedestrianObstacle[] | undefined;
    const sceneFor = (vehicle: VehicleAgent): Scene => ({
      traffic, input, asphalt: options.asphalt, pedestrians: pedestrians ??= peds(),
      neighbors: traffic.collisions.queryRadius(vehicle.x, vehicle.z, 20),
      statics: options.solids()
        .filter((o) => vehicle.x + 14 > o.x0 && vehicle.x - 14 < o.x1 && vehicle.z + 14 > o.z0 && vehicle.z - 14 < o.z1)
        .map(rectangleObb),
    });
    let moved = false;
    for (const [id, plan] of Array.from(active)) {
      const v = plan.vehicle;
      const reversing = plan.shift < 0;
      const progress = Math.min(1, plan.progress + dt * (reversing ? 1.05 : 1.45) / Math.abs(plan.shift));
      const pose = poseAt(plan, progress);
      const clear = routeAllowsRecovery(traffic, plan) && clearPose(plan, pose, sceneFor(v));
      if (clear) {
        const ds = pose.s - v.s;
        const latVel = (pose.lat - v.latOffset) / dt;
        Object.assign(v, { s: pose.s, x: pose.x, z: pose.z, yaw: pose.yaw, latOffset: pose.lat,
          latVel, speed: reversing ? 0 : ds / dt, accel: 0 });
        if (reversing && v.rig && v.rig.wheelRadius > .05) {
          for (const wheel of v.rig.wheels) wheel.node.rotation.x += wheel.sign * ds / v.rig.wheelRadius;
        }
        v.blinker = reversing ? 0 : plan.targetLat > plan.lat ? 1 : -1;
        updateVehicleDynamicsAndRig(v, dt, time, Math.max(0, ds), 0, input.playerX, input.playerZ);
        plan.progress = progress;
        moved = true;
      }
      if (!clear || progress === 1) {
        if (clear && !reversing) v.laneIndex = plan.lane;
        if (!plan.turn) v.targetLatOffset = plan.edge.carLaneOffsets[v.laneIndex] ?? v.latOffset;
        v.latVel = 0;
        v.laneChangeCooldown = Math.max(v.laneChangeCooldown, 2);
        if (reversing) v.collisionPause = Math.max(v.collisionPause, clear ? .75 : .3);
        active.delete(id);
        // Reversing can create the steering room that wasn't there at first. Take
        // the gap only if a fresh, forward-only sweep is now clear.
        const escape = clear && reversing && !plan.turn
          ? chooseManeuver(v, plan.edge, undefined, sceneFor(v), plan.authored, false) : null;
        if (escape) active.set(id, escape);
        else cooldown.set(id, time + (reversing ? 11 : 7));
      }
    }
    if (moved) traffic.collisions.rebuild(traffic.vehicles);
    if (scan > 0 || active.size >= 3) return;
    scan = SCAN_INTERVAL;
    for (const [id, until] of cooldown) if (until <= time) cooldown.delete(id);

    const area = (v: VehicleAgent) => v.id.startsWith("CITY_VEH_")
      ? ownedEdges.has(v.edgeId)
      : ambientAuthoredVehicle.test(v.id) && authoredEdges.has(v.edgeId);
    const candidates = traffic.vehicles.filter((v) => area(v)
      && (v.category === "car" || v.category === "van") && !v.externalControl && v.lodTier < 2
      && !active.has(v.id) && !cooldown.has(v.id) && v.speed < .55 && v.waitTime >= MIN_STANDSTILL)
      .sort((a, b) => b.waitTime - a.waitTime || a.id.localeCompare(b.id));
    for (const v of candidates.slice(0, 8)) {
      if (active.size >= 3) break;
      if ([...active.values()].some((plan) => Math.hypot(v.x - plan.vehicle.x, v.z - plan.vehicle.z) < 17)) continue;
      const edge = traffic.graph.edges.get(v.edgeId);
      const turn = v.onTurn && v.turnId ? traffic.graph.turns.get(v.turnId) : undefined;
      const authored = authoredEdges.has(v.edgeId);
      const turnArea = authored ? authoredEdges : ownedEdges;
      if (!edge || (v.onTurn && (!turn || !turnArea.has(turn.toEdgeId)))) continue;
      const plan = chooseManeuver(v, edge, turn, sceneFor(v), authored);
      if (plan) active.set(v.id, plan);
      else cooldown.set(v.id, time + .75);
    }
  };
  traffic.step = withRecovery;
  return () => { if (traffic.step === withRecovery) traffic.step = step; active.clear(); cooldown.clear(); };
}
