import { LTT_SOUTH_LINK, LTT_WEST_JOIN } from "./cityLttLandmarkBypass";
import { browserFrameWork } from "../../game/world/streaming/frameWorkQueue";
import { CITY_PICKUP_SIZE, CITY_TRAFFIC_BUDGET, cityPriorityCandidates, cityTrafficSlot, spawnSpotClear, trafficCityCategory, type CityTrafficCategory } from "./cityTrafficSupply";
import { addHeadlightBeam, attachDynamicLamps, markLampParts } from "../testbus/openworld/simulation/vehicleLights";
import { mountAtlasVehicleLamps } from "./cityVehicleAtlasLamps";
/**
 * GIAO THÔNG LAN RA PHỐ THỦ TỤC — kế thừa bộ mô phỏng của map chuẩn, không dựng bộ thứ hai.
 *
 * `features/testbus/openworld/traffic` đã có đủ luật: đèn QCVN 41:2024, ACC/IDM+, sublane Sài Gòn,
 * OBB/SAT, người qua đường, còi, LOD 3 tầng. Đường thành phố được góp vào **chính** đồ thị đó:
 * các trục thẳng sạch khỏi map dựng tay được chia đoạn ở ngã tư thật, có pha đèn và cung rẽ,
 * còn hai đầu tuyến vẫn quay đầu. Xe chạy trên phố thủ tục vì vậy dùng nguyên bộ mô phỏng của game.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import type { City, CityStreet } from './cityGen';
import { cloneCityScooter, loadCityScooters } from './cityScooters';
import { isCityMtpScooterSlot } from './cityMtpScooterRider';
import { sampleCityTurnaround, trafficStopLineInset, type SaigonRoadGraph } from '../testbus/openworld/traffic/roadGraph';
import type { SaigonTrafficManager } from '../testbus/openworld/traffic';
import { addCrew, findSeat, wheelRadius, wheelSpinSigns } from '../testbus/openworld/simulation/vehicleCrew';
import { CITY_AVENUE_MEDIAN_WIDTH_M, CITY_AVENUE_WIDTH, D32_EAST_CENTER_Z, D32_EAST_LINK_ID, D32_EAST_ROAD_END_X, D32_EAST_WIDTH_M, D32_PED_CROSSING_ID, D32_PED_CROSSING_X, CITY_MEDIAN_END_CLEARANCE_M, sidewalkWidthOf, urbanRoadProfile } from './roadSpec';
import { isLttSurveyTailAsphalt, LTT_SEAM_LANE_WIDTH, LTT_SEAM_NORTHBOUND_X, LTT_SEAM_SOUTHBOUND_X, LTT_SOUTH_SEAM_APPROACH_ID, LTT_SOUTH_SEAM_IN, LTT_SOUTH_SEAM_OUT } from "./cityLttSouthSeam";
import { canFinishLttAtPerimeter } from "./cityLttPerimeterLink";
import { buildUrbanStreetPlan } from "./cityUrbanNetwork";
import { buildApproachZebra, canUseCardinalSignalPhases, intersectRoadCenterlines, junctionKind, planJunctionApproach, roadHeadingSin, roadSegmentGapFromRect } from "./cityJunctionLayout";
import { REAL_WORLD_BUILD_MARGIN_M, REAL_WORLD_MARGIN_M, REAL_WORLD_RECTS, inRealWorld } from './realWorldFootprint';

export interface CityTrafficExtension {
  /** Tuyến phố thủ tục đã góp vào đồ thị (mỗi trục có thể bị chia thành nhiều cạnh). */
  corridors: number;
  /** Stable source street IDs covered by this graph extension (used for sidewalk/NPC placement). */
  corridorStreetIds: string[];
  /** Cạnh một chiều trên phố thủ tục — id dùng để gọi `spawnVehicle`. */
  edgeIds: string[];
  /** All city junction/terminal IDs; register these so IntersectionManager can reserve unsignalized turns too. */
  intersectionIds: string[];
  /** Four-leg and selected major T-junctions with signal phases; the visual builder only receives these IDs. */
  signalizedIntersectionIds: string[];
  /** Zebra crossings attached to the same intersection, signal and vehicle-yield graph. */
  crosswalkIds: string[];
  /** Road-following graph link between the fixed Bus 06 terminus and the generated Lý Thái Tổ corridor. */
  d32Connector: { eastbound: string; westbound: string; generatedEastbound: string; generatedWestbound: string } | null;
  bus06Connector: {
    streetId: string;
    approachNodeId: string;
    edgeIds: [string, string];
    cityEdgeIds: [string, string];
    /** First generated lanes were checked against the legacy survey tail and the real city pavement. */
    surveyTailAligned?: boolean;
    outboundPath: Array<{ x: number; z: number }>;
    returnPath: Array<{ x: number; z: number }>;
  } | null;
}

type StreetAxis = "ew" | "ns";

interface StreetCandidate {
  st: CityStreet;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  tx: number;
  tz: number;
  axis: StreetAxis;
  len: number;
  dist: number;
  trim: number;
}

interface CityCrossing {
  id: string;
  x: number;
  z: number;
  roads: Set<number>;
}

interface RouteNode {
  id: string;
  x: number;
  z: number;
  along: number;
  stopOffset: number;
}

const axisOf = (dx: number, dz: number): StreetAxis => (Math.abs(dx) >= Math.abs(dz) ? "ew" : "ns");
const MIN_CITY_EDGE_M = 24;
const SIGNAL_CLEARANCE_M = REAL_WORLD_BUILD_MARGIN_M + 20;
// The zebra crossing just north-east of Sông Xanh is a four-leg city junction.
// The other intersection with the same two generated names is farther south.
const SONG_XANH_CALMETTE_JUNCTION = { x: 266.69, z: 9.02 };
const MOTO_HALF_WIDTH_M = 0.44;
const MEDIAN_MOTO_CLEARANCE_M = 0.6;

function motoLateralRange(street: CityStreet, carriage: number): [number, number] {
  let maxOffset = carriage * 0.42;
  if (street.klass === "avenue" && street.widthM >= CITY_AVENUE_WIDTH - 1e-6) {
    // Each avenue carriageway is centered one quarter of the full corridor from its centerline.
    // Reserve enough room at its inner edge for a 0.44 m-half-width motorbike plus 0.6 m clearance
    // from the physical 1.2 m centre island; the former symmetric 0.42 range left only 6 cm.
    const medianSafeOffset =
      street.widthM / 4 - CITY_AVENUE_MEDIAN_WIDTH_M / 2 - MOTO_HALF_WIDTH_M - MEDIAN_MOTO_CLEARANCE_M;
    maxOffset = Math.min(maxOffset, Math.max(0, medianSafeOffset));
  }
  return [-maxOffset, maxOffset];
}

function lengthOf(st: CityStreet): number {
  let len = 0;
  for (let i = 1; i < st.points.length; i += 1) {
    len += Math.hypot(st.points[i][0] - st.points[i - 1][0], st.points[i][1] - st.points[i - 1][1]);
  }
  return len;
}

function pointSegmentDistance(x: number, z: number, a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const denom = dx * dx + dz * dz;
  const t = denom > 1e-9 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / denom)) : 0;
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}

/** Build a clipped, real-street approach from the Bus 06 south terminus without duplicating map-owned road. */
function makeBus06Approach(city: City, graph: SaigonRoadGraph, near: { x: number; z: number }): StreetCandidate | null {
  const southbound = graph.edges.get("LTT_S_SB");
  const terminus = graph.intersections.get("END_LTT_S")?.center;
  if (!southbound || !terminus) return null;

  const source = city.streets
    .filter((street) => street.name === "Lý Thái Tổ" && street.klass === "avenue" && !street.insideBlock && street.points.length === 2)
    .map((street) => ({ street, distance: pointSegmentDistance(terminus.x, terminus.z, street.points[0], street.points[1]) }))
    .sort((a, b) => a.distance - b.distance)[0];
  if (!source || source.distance > source.street.widthM / 2 + REAL_WORLD_MARGIN_M) return null;

  const street = source.street;
  const [a, b] = street.points;
  if (Math.abs(a[0] - b[0]) > 0.75) return null;
  const x = (a[0] + b[0]) / 2;
  const clearance = street.widthM / 2 + REAL_WORLD_MARGIN_M;
  const zMin = Math.min(a[1], b[1]);
  const zMax = Math.max(a[1], b[1]);
  const blocked = REAL_WORLD_RECTS
    .filter((r) => x >= r.x0 - clearance && x <= r.x1 + clearance)
    .map((r) => [Math.max(zMin, r.z0 - clearance), Math.min(zMax, r.z1 + clearance)] as [number, number])
    .filter(([lo, hi]) => hi > lo)
    .sort((u, v) => u[0] - v[0]);
  const merged: Array<[number, number]> = [];
  for (const interval of blocked) {
    const last = merged.at(-1);
    if (last && interval[0] <= last[1]) last[1] = Math.max(last[1], interval[1]);
    else merged.push([...interval]);
  }

  const safeIntervals: Array<[number, number]> = [];
  let cursor = zMin;
  for (const [lo, hi] of merged) {
    if (lo - cursor > 1) safeIntervals.push([cursor, lo]);
    cursor = Math.max(cursor, hi);
  }
  if (zMax - cursor > 1) safeIntervals.push([cursor, zMax]);

  // The nearest safe interval must also have room for at least one useful city-road segment.
  const options = safeIntervals
    .map(([lo, hi]) => {
      const routeZ = terminus.z;
      // Keep the old half-metre trim at blocked/free termini, but never shave it
      // off the surveyed T: the graph would no longer intersect the perimeter.
      const endHigh=canFinishLttAtPerimeter(city,street,hi)?hi:hi-.5;
      if (routeZ < lo) return { start: lo + 0.5, end: endHigh, distance: lo - routeZ };
      if (routeZ > hi) return { start: hi - 0.5, end: lo + 0.5, distance: routeZ - hi };
      // If the terminus itself lies in a safe interval, continue toward its farther end.
      return routeZ - lo >= hi - routeZ
        ? { start: routeZ, end: lo + 0.5, distance: 0 }
        : { start: routeZ, end: endHigh, distance: 0 };
    })
    .filter((p) => Math.abs(p.end - p.start) >= Math.max(90, MIN_CITY_EDGE_M * 2))
    .sort((u, v) => u.distance - v.distance);
  const chosen = options[0];
  if (!chosen) return null;

  // Orient the clipped centerline from the existing route toward the open procedural network.
  const approachStreet: CityStreet = {
    ...street,
    id: `${street.id}-bus06-approach`,
    points: [[x, chosen.start], [x, chosen.end]],
  };
  if (!REAL_WORLD_RECTS.every((r) => streetGapFromRect(approachStreet, "ns", r) >= clearance - 1e-6)) return null;

  const dx = approachStreet.points[1][0] - approachStreet.points[0][0];
  const dz = approachStreet.points[1][1] - approachStreet.points[0][1];
  const len = Math.hypot(dx, dz);
  return {
    st: approachStreet,
    ax: approachStreet.points[0][0],
    az: approachStreet.points[0][1],
    bx: approachStreet.points[1][0],
    bz: approachStreet.points[1][1],
    tx: dx / len,
    tz: dz / len,
    axis: "ns",
    len,
    dist: Math.hypot(x - near.x, (chosen.start + chosen.end) / 2 - near.z),
    trim: Math.min(7, len * 0.12),
  };
}

/** Use actual centreline orientations; a shared endpoint is valid for a T or Y. */
function crossingPoint(a: StreetCandidate, b: StreetCandidate): { x: number; z: number } | null {
  return intersectRoadCenterlines({x:a.ax,z:a.az},{x:a.bx,z:a.bz},{x:b.ax,z:b.az},{x:b.bx,z:b.bz});
}

function streetGapFromRect(st: CityStreet, _axis: StreetAxis, rect: (typeof REAL_WORLD_RECTS)[number]): number {
  const [[ax,az],[bx,bz]] = st.points;
  return roadSegmentGapFromRect({x:ax,z:az},{x:bx,z:bz},rect);
}

const legGeometry = ({tx,tz,st}: StreetCandidate) => ({tx,tz,widthM:st.widthM,sidewalkM:sidewalkWidthOf(st)});
const junctionOffsets = (candidate: StreetCandidate, others: readonly StreetCandidate[], preserveStop: boolean) => {
  const plan = planJunctionApproach(legGeometry(candidate), others.map(legGeometry));
  if (preserveStop) plan.stopOffset = Math.max(...others.map(({st}) => st.widthM / 2 + 2.5));
  return plan;
};

function cityTurnKind(from: { tx: number; tz: number }, to: { tx: number; tz: number }): "straight" | "right" | "left" | "uturn" {
  const dot = from.tx * to.tx + from.tz * to.tz;
  if (dot < -0.85) return "uturn";
  if (dot > 0.85) return "straight";
  // In the game's +Z-south coordinate frame, a positive XZ cross product is a right turn.
  return from.tx * to.tz - from.tz * to.tx > 0 ? "right" : "left";
}

/**
 * Góp toàn bộ mạng đường xe chạy được vào đồ thị giao thông của map chuẩn.
 *
 * Mặc định không giới hạn bán kính hay số tuyến: các trục thẳng, công cộng, đủ rộng cho xe được
 * chia đoạn tại những giao lộ phù hợp, gắn đèn và vạch qua đường; hai đầu cụt vẫn có cung quay đầu.
 * Chín vùng map dựng tay và hẻm trong khối được bảo vệ/loại khỏi mạng ô tô. Có thể truyền giới hạn
 * `maxCorridors`/`radiusM` chỉ cho chẩn đoán hoặc một cảnh con.
 */
export function extendTrafficGraph(
  graph: SaigonRoadGraph,
  city: City,
  options: { maxCorridors?: number; near?: { x: number; z: number }; radiusM?: number; hasAsphalt?: (x: number, z: number) => boolean; hasSidewalk?: (x: number, z: number) => boolean } = {},
): CityTrafficExtension {
  const maxCorridors = options.maxCorridors === undefined ? Number.POSITIVE_INFINITY : Math.max(0, Math.floor(options.maxCorridors));
  const near = options.near ?? { x: 0, z: 0 };
  const radius = options.radiusM === undefined ? Number.POSITIVE_INFINITY : Math.max(0, options.radiusM);

  const eligibleCandidates: StreetCandidate[] = city.streets
    .filter((st) => (st.klass === "avenue" || st.klass === "street" || st.klass === "bridge") && !st.insideBlock && st.points.length === 2)
    .filter((st) => st.widthM >= 6)
    .map((st) => {
      const [ax, az] = st.points[0];
      const [bx, bz] = st.points[1];
      const dx = bx - ax;
      const dz = bz - az;
      const len = lengthOf(st);
      const mx = (ax + bx) / 2;
      const mz = (az + bz) / 2;
      return { st, ax, az, bx, bz, tx: dx / Math.max(len, 1e-6), tz: dz / Math.max(len, 1e-6), axis: axisOf(dx, dz), len, dist: Math.hypot(mx - near.x, mz - near.z), trim: Math.min(7, len * 0.12) };
    })
    // Two-point roads may be skew. Bent polylines need an explicit curved-edge adapter.
    .filter((c) => c.len >= MIN_CITY_EDGE_M * 2 && c.dist <= radius)
    .filter((c) => {
      // This named connector starts at the true asphalt boundary (x=128), not the
      // coarse walkable boundary (x=132). The next filter still checks rendered lanes.
      if ((c.st.id === D32_EAST_LINK_ID || c.st.id===LTT_SOUTH_LINK) && options.hasAsphalt) return true;
      const [ax, az] = c.st.points[0];
      const [bx, bz] = c.st.points[1];
      if (inRealWorld(ax, az, 6) || inRealWorld(bx, bz, 6) || inRealWorld((ax + bx) / 2, (az + bz) / 2, 6)) return false;
      const roadClearance = c.st.widthM / 2 + REAL_WORLD_MARGIN_M;
      return REAL_WORLD_RECTS.every((r) => streetGapFromRect(c.st, c.axis, r) >= roadClearance);
    })
    // Only open a generated corridor to traffic when both sides of its road are
    // actually paved. The separately handled authored approach retains its own graph.
    .filter((c) => {
      if (!options.hasAsphalt) return true;
      const n = Math.max(1, Math.ceil(c.len / 3));
      const lateral = c.st.widthM * 0.27;
      for (let i = 0; i <= n; i += 1) {
        const t = i / n;
        const x = c.ax + (c.bx - c.ax) * t;
        const z = c.az + (c.bz - c.az) * t;
        for (const side of [-1, 1]) {
          const px=x-c.tz*lateral*side, pz=z+c.tx*lateral*side;
          const nativeWest=c.st.id===LTT_SOUTH_LINK && px>=-12.8001 && px<=0 && pz>=-312 && pz<=-300;
          if (!nativeWest && !options.hasAsphalt(px,pz)) return false;
        }
      }
      return true;
    })
    .sort((a, b) => a.dist - b.dist);

  // Reserve one of the corridor slots for an actual Lý Thái Tổ approach from Bus 06's southern
  // terminus. The full generated street overlaps map-owned geometry, so only its first clear,
  // road-following segment is added; the original 11-edge Bus 06 circuit itself stays untouched.
  let busApproach = maxCorridors >= 2 ? makeBus06Approach(city, graph, near) : null;
  if (busApproach && busApproach.dist > radius) busApproach = null;
  let ordinaryCandidates = eligibleCandidates.slice(0, busApproach ? maxCorridors - 1 : maxCorridors);
  if (busApproach) {
    const terminus = graph.intersections.get("END_LTT_S")?.center ?? near;
    const joiningRoad = eligibleCandidates
      .map((candidate) => ({ candidate, crossing: crossingPoint(busApproach!, candidate) }))
      .filter((entry): entry is { candidate: StreetCandidate; crossing: { x: number; z: number } } => entry.crossing !== null)
      .sort((a, b) => Math.hypot(a.crossing.x - terminus.x, a.crossing.z - terminus.z) - Math.hypot(b.crossing.x - terminus.x, b.crossing.z - terminus.z))[0]?.candidate;
    if (!joiningRoad) {
      busApproach = null;
      ordinaryCandidates = eligibleCandidates.slice(0, maxCorridors);
    } else if (!ordinaryCandidates.includes(joiningRoad)) {
      // Keep the nearest crossing in the selected graph even if a caller lowers maxCorridors.
      ordinaryCandidates = ordinaryCandidates.length
        ? [...ordinaryCandidates.slice(0, -1), joiningRoad].sort((a, b) => a.dist - b.dist)
        : [];
      if (!ordinaryCandidates.length) {
        busApproach = null;
        ordinaryCandidates = eligibleCandidates.slice(0, maxCorridors);
      }
    }
  }
  const candidates = busApproach ? [...ordinaryCandidates, busApproach] : ordinaryCandidates;

  // Reuse the same geometric graph as surface/urban clearance. Routing then drops arms
  // that cannot fit a physical approach, rather than inventing an orthogonal crossing.
  const crossingByKey = new Map<string, CityCrossing>();
  const candidateIndex = new Map(candidates.map((c,i) => [c.st.id,i]));
  const topology = buildUrbanStreetPlan(candidates.map(c => c.st));
  for (const junction of topology.junctions) {
    const [x,z] = junction.at;
    if (inRealWorld(x,z,SIGNAL_CLEARANCE_M)) continue;
    const roadIds = [...new Set(junction.arms.map(a => candidateIndex.get(a.streetId)))];
    for (const i of roadIds) {
      if (i === undefined) continue;
      const a = candidates[i];
      for (const j of roadIds) {
        if (j === undefined || j <= i) continue;
        const b = candidates[j];
        if (roadHeadingSin(legGeometry(a),legGeometry(b)) < .24) continue;
        const alongA=(x-a.ax)*a.tx+(z-a.az)*a.tz, alongB=(x-b.ax)*b.tx+(z-b.az)*b.tz;
        const preserveStop = a === busApproach || b === busApproach || a.st.id === D32_EAST_LINK_ID || b.st.id === D32_EAST_LINK_ID;
        const stopA=junctionOffsets(a,[b],preserveStop).stopOffset;
        const stopB=junctionOffsets(b,[a],preserveStop).stopOffset;
        if (Math.max(alongA,a.len-alongA) < a.trim + stopA + MIN_CITY_EDGE_M) continue;
        if (Math.max(alongB,b.len-alongB) < b.trim + stopB + MIN_CITY_EDGE_M) continue;
        const crossing = crossingByKey.get(junction.id);
        if (crossing) { crossing.roads.add(i); crossing.roads.add(j); }
        else crossingByKey.set(junction.id,{id:"",x,z,roads:new Set([i,j])});
      }
    }
  }
  const crossings = [...crossingByKey.values()].sort((a,b)=>a.x-b.x || a.z-b.z);
  crossings.forEach((crossing, i) => { crossing.id = `CTY_J_${i}`; });

  // Signalized pedestrian crossing, not a new vehicle intersection. Validate a paved
  // rectangle and both landings before splitting the Long Q9 through lanes.
  const d32PedIndex = candidates.findIndex((c)=>c.st.id===D32_EAST_LINK_ID);
  const d32PedStreet = candidates[d32PedIndex];
  const crossingZ = D32_EAST_CENTER_Z;
  const crossingHalf = D32_EAST_WIDTH_M/2;
  const landingOffset = crossingHalf + 1.35;
  if (d32PedStreet && options.hasAsphalt && options.hasSidewalk &&
      !crossings.some((c)=>c.roads.has(d32PedIndex) && Math.abs(c.x-D32_PED_CROSSING_X)<40) &&
      d32PedStreet.ax+d32PedStreet.trim+MIN_CITY_EDGE_M+4 <= D32_PED_CROSSING_X &&
      d32PedStreet.bx-D32_PED_CROSSING_X > 40 &&
      [-1.6,0,1.6].every((dx)=>[-1,1].every((side)=>
        options.hasAsphalt!(D32_PED_CROSSING_X+dx,crossingZ+side*(crossingHalf-.15)) &&
        options.hasSidewalk!(D32_PED_CROSSING_X+dx,crossingZ+side*landingOffset)))) {
    crossings.push({id:D32_PED_CROSSING_ID,x:D32_PED_CROSSING_X,z:crossingZ,roads:new Set([d32PedIndex])});
  }

  const laneFor = (st: CityStreet) => Math.max(1.2, st.widthM / 4);
  const terminalTrim = (c: StreetCandidate, end: "start"|"end", limit: number) => {
    const {hasAsphalt} = options;
    if (!hasAsphalt || c === busApproach || c.st.id === D32_EAST_LINK_ID) return c.trim;
    const dir = end === "start" ? -1 : 1;
    const x = end === "start" ? c.ax : c.bx, z = end === "start" ? c.az : c.bz;
    const forward = {x:c.tx*dir,z:c.tz*dir}, lane = laneFor(c.st);
    const median = c.st.klass === "avenue" && c.st.widthM >= CITY_AVENUE_WIDTH - 1e-6;
    for (const extra of [0,1,2,3,4,5]) {
      const trim = c.trim + extra;
      if (trim > limit) break;
      const px=x-forward.x*trim,pz=z-forward.z*trim;
      const p0={x:px-forward.z*lane,z:pz+forward.x*lane};
      const p3={x:px+forward.z*lane,z:pz-forward.x*lane};
      const clear = sampleCityTurnaround(p0,p3,forward).every(p=>
        [[0,0],[-.92,-2.2],[-.92,2.2],[.92,-2.2],[.92,2.2]].every(([r,t])=>{
          const qx=p.x+p.tx*t+p.rx*r,qz=p.z+p.tz*t+p.rz*r;
          if (!hasAsphalt(qx,qz)) return false;
          const across=Math.abs((qx-x)*forward.z-(qz-z)*forward.x);
          const inside=(x-qx)*forward.x+(z-qz)*forward.z;
          return !median || across>CITY_AVENUE_MEDIAN_WIDTH_M/2+.15 || inside<CITY_MEDIAN_END_CLEARANCE_M-.15;
        }),
      );
      if (clear) return trim;
    }
    return c.trim; // Do not silently remove the street when the artwork needs an actual turnaround.
  };

  interface PreparedRoute {
    routeNodes: RouteNode[];
    startPortal: RouteNode;
    endPortal: RouteNode;
    includeStartTerminal: boolean;
    includeEndTerminal: boolean;
  }
  const routePlans = new Map<number, PreparedRoute>();
  for (const [i, candidate] of candidates.entries()) {
    const { ax, az, bx, bz, tx, tz, len, trim } = candidate;
    const startId = `CTYN_${i}_S`;
    const endId = candidate.st.id===LTT_SOUTH_LINK ? "J_LTT_VH" : `CTYN_${i}_E`;
    const crossingNodes: RouteNode[] = crossings
      .filter((crossing) => crossing.roads.has(i))
      .map((crossing) => {
        const roads = [...crossing.roads].map(road => candidates[road]);
        const preserveStop = roads.some(road => road === busApproach || road.st.id === D32_EAST_LINK_ID);
        const stopOffset = crossing.id === D32_PED_CROSSING_ID ? 4
          : junctionOffsets(candidate,roads.filter(road => road !== candidate),preserveStop).stopOffset;
        const along = (crossing.x - ax) * tx + (crossing.z - az) * tz;
        return { id: crossing.id, x: crossing.x, z: crossing.z, along, stopOffset };
      })
      .sort((a, b) => a.along - b.along);
    const firstCrossing = crossingNodes[0];
    const lastCrossing = crossingNodes.at(-1);
    const includeStartTerminal = !firstCrossing || firstCrossing.along - trim >= firstCrossing.stopOffset + MIN_CITY_EDGE_M;
    const includeEndTerminal = !lastCrossing || len - trim - lastCrossing.along >= lastCrossing.stopOffset + MIN_CITY_EDGE_M;
    const startTrim=includeStartTerminal ? terminalTrim(candidate,"start",firstCrossing
      ? firstCrossing.along-firstCrossing.stopOffset-MIN_CITY_EDGE_M : len-trim-MIN_CITY_EDGE_M) : trim;
    const endTrim=candidate.st.id===LTT_SOUTH_LINK ? 11 : includeEndTerminal ? terminalTrim(candidate,"end",lastCrossing
      ? len-lastCrossing.along-lastCrossing.stopOffset-MIN_CITY_EDGE_M : len-startTrim-MIN_CITY_EDGE_M) : trim;
    const startPortal: RouteNode = { id: startId, x: ax + tx * startTrim, z: az + tz * startTrim, along: startTrim, stopOffset: 0 };
    const endPortal: RouteNode = { id: endId, x: bx - tx * endTrim, z: bz - tz * endTrim, along: len - endTrim, stopOffset: 0 };
    const routeNodes = [
      ...(includeStartTerminal ? [startPortal] : []),
      ...crossingNodes,
      ...(includeEndTerminal ? [endPortal] : []),
    ].sort((a, b) => a.along - b.along);
    routePlans.set(i, { routeNodes, startPortal, endPortal, includeStartTerminal, includeEndTerminal });
  }

  // Count real incoming approaches after stop-line offsets. Major three-leg junctions
  // can be signalled, but bends, dead ends and narrow residential T-junctions stay yield-controlled.
  // Portals suppressed for insufficient run-up are never counted.
  const crossingApproaches = new Map(crossings.map(c => [c.id, [] as Array<{ road: number; side: -1 | 1 }>]));
  for (const [road,{ routeNodes }] of routePlans) {
    for (let n = 1; n < routeNodes.length; n += 1) {
      const before = routeNodes[n - 1];
      const after = routeNodes[n];
      if (after.along - before.along - before.stopOffset - after.stopOffset < MIN_CITY_EDGE_M) continue;
      crossingApproaches.get(before.id)?.push({road,side:1});
      crossingApproaches.get(after.id)?.push({road,side:-1});
    }
  }

  const nodes = new Map<string, { signalized: boolean; name: string; terminal: boolean }>();
  const edgeIds: string[] = [];
  const inspectLttSeam = busApproach?.st.id === LTT_SOUTH_SEAM_APPROACH_ID && options.hasAsphalt !== undefined;
  const paintedLttLane = (x:number,z:number)=>isLttSurveyTailAsphalt(x,z) || options.hasAsphalt?.(x,z) === true;
  let alignedLttPortal:string|undefined;
  const carriageFor = (st: CityStreet) => Math.max(2.6, st.widthM / 2 - 0.6);

  // Nodes are created before their edges so every graph edge has an actual junction owner.
  let litJunctionIndex = 0;
  for (const crossing of crossings) {
    const roads = [...crossing.roads].map((road) => candidates[road]);
    const approaches = crossingApproaches.get(crossing.id) ?? [];
    const directions = approaches.map(({road,side}) => ({x:candidates[road].tx*side,z:candidates[road].tz*side}));
    const legs = approaches.length;
    const kind = junctionKind(directions);
    const longQ9 = roads.some(({st}) => st.id === D32_EAST_LINK_ID);
    const majorT = kind === "T" && (
      (longQ9 && roads.every(({st}) => st.widthM >= 7.2)) ||
      (roads.every(({ st }) => st.widthM >= 8.5) && roads.some(({ st }) => st.widthM >= 10.5))
    );
    const pedestrianOnly = crossing.id === D32_PED_CROSSING_ID;
    const majorX = kind === "X" && roads.some(({st}) => urbanRoadProfile(st).signals === "eligible");
    const songXanhCalmette = kind === "X" && roads.length === 2 &&
      roads.some(({ st }) => st.name === "Calmette") && roads.some(({ st }) => st.name === "Lê Lợi") &&
      roads.every(({ st }) => st.widthM >= 7.2) &&
      Math.hypot(crossing.x - SONG_XANH_CALMETTE_JUNCTION.x, crossing.z - SONG_XANH_CALMETTE_JUNCTION.z) < .5;
    const signalized = (canUseCardinalSignalPhases(directions) && (majorX || majorT || songXanhCalmette)) ||
      (pedestrianOnly && legs === 2);
    const name = pedestrianOnly ? "Lối qua đường Chú Long Q9" : `${kind === "X" ? "Ngã tư" : kind === "T" ? "Ngã ba" : kind === "Y" ? "Ngã ba chữ Y" : "Nút giao"} ${roads.map((road) => road.st.name).join(" × ")}`;
    graph.addCityIntersection({
      id: crossing.id,
      name,
      center: { x: crossing.x, z: crossing.z },
      signalized,
      // Do not shift the timings of every established signal after this local addition.
      phaseOffset: signalized && !songXanhCalmette ? (litJunctionIndex++ * 6.4) % 42.6 : 0,
      nsGreenSec: pedestrianOnly ? 16 : 18,
      ewGreenSec: pedestrianOnly ? 23 : 15,
      amberSec: 3,
      allRedSec: 1.8,
    });
    nodes.set(crossing.id, { signalized, name, terminal: false });
  }

  for (const [i, candidate] of candidates.entries()) {
    const { st, tx, tz, axis } = candidate;
    const nx = -tz;
    const nz = tx;
    const { routeNodes, startPortal, endPortal, includeStartTerminal, includeEndTerminal } = routePlans.get(i)!;
    const startId = `CTYN_${i}_S`;
    const endId = candidate.st.id===LTT_SOUTH_LINK ? "J_LTT_VH" : `CTYN_${i}_E`;

    if (includeStartTerminal) {
      graph.addCityIntersection({
        id: startId,
        name: `${st.name} (đầu phố)`,
        center: { x: startPortal.x, z: startPortal.z },
        signalized: false,
        phaseOffset: 0,
        nsGreenSec: 15,
        ewGreenSec: 12,
        amberSec: 3,
        allRedSec: 1.8,
      });
      nodes.set(startId, { signalized: false, name: st.name, terminal: true });
    }
    if (includeEndTerminal && st.id!==LTT_SOUTH_LINK) {
      graph.addCityIntersection({
        id: endId,
        name: `${st.name} (cuối phố)`,
        center: { x: endPortal.x, z: endPortal.z },
        signalized: false,
        phaseOffset: 0,
        nsGreenSec: 15,
        ewGreenSec: 12,
        amberSec: 3,
        allRedSec: 1.8,
      });
      nodes.set(endId, { signalized: false, name: st.name, terminal: true });
    }

    const carriage = carriageFor(st);
    const lane = laneFor(st);
    const profile = urbanRoadProfile(st);
    const preserveLanes = candidate === busApproach || st.id === D32_EAST_LINK_ID;
    const common = {
      streetName: st.name,
      axis,
      width: carriage,
      speedLimit: preserveLanes ? (st.klass === "avenue" || st.klass === "bridge" ? 13.9 : 11.1) : profile.speedKmh / 3.6,
      carLaneOffsets: preserveLanes || profile.lanesPerDirection === 2 ? [-carriage * 0.22, carriage * 0.22] : [0],
      motoLatRange: motoLateralRange(st, carriage),
    };
    let segmentIndex = 0;
    for (let n = 1; n < routeNodes.length; n += 1) {
      const before = routeNodes[n - 1];
      const after = routeNodes[n];
      const usableLength = after.along - before.along - before.stopOffset - after.stopOffset;
      if (usableLength < MIN_CITY_EDGE_M) continue;
      const x0 = before.x + tx * before.stopOffset;
      const z0 = before.z + tz * before.stopOffset;
      const x1 = after.x - tx * after.stopOffset;
      const z1 = after.z - tz * after.stopOffset;
      const from = { x: x0 + nx * lane, z: z0 + nz * lane };
      const to = { x: x1 + nx * lane, z: z1 + nz * lane };
      const reverseFrom = { x: x1 - nx * lane, z: z1 - nz * lane };
      const reverseTo = { x: x0 - nx * lane, z: z0 - nz * lane };
      // The first generated Bus 06-adjacent segment uses the native survey tail to reach Pasteur.
      // It must not sit at +5.3 m on the raised east pavement, nor cross the native median.
      const pairedSeam = inspectLttSeam && candidate === busApproach && before.id === startId && tz > .99 &&
        [LTT_SEAM_SOUTHBOUND_X,LTT_SEAM_NORTHBOUND_X].every(cx => [-1.63,0,1.63].every(dx =>
          Array.from({length:Math.ceil(z1-z0)+1},(_,k)=>z0+(z1-z0)*k/Math.ceil(z1-z0))
            .every(z=>paintedLttLane(cx+dx,z)),
        ));
      if (pairedSeam) {
        from.x=to.x=LTT_SEAM_SOUTHBOUND_X;
        reverseFrom.x=reverseTo.x=LTT_SEAM_NORTHBOUND_X;
        alignedLttPortal = before.id;
      }
      const segment = pairedSeam
        ? {...common,width:LTT_SEAM_LANE_WIDTH,carLaneOffsets:[0],motoLatRange:[-1.10,1.10] as [number,number]}
        : common;
      const edgeA = `CTY_${i}_S${segmentIndex}_F`;
      const edgeB = `CTY_${i}_S${segmentIndex}_R`;
      graph.addCityEdge({ id: edgeA, fromNode: before.id, toNode: after.id, start: from, end: to, ...segment });
      graph.addCityEdge({ id: edgeB, fromNode: after.id, toNode: before.id, start: reverseFrom, end: reverseTo, ...segment });
      edgeIds.push(edgeA, edgeB);
      segmentIndex += 1;
    }
  }

  // Crossings (lit or yield-controlled) receive every non-U-turn movement. Only true dead-end
  // portals keep a U-turn so vehicles can loop instead of vanishing from the procedural network.
  for (const [intersectionId, node] of nodes) {
    const incoming = edgeIds.map((id) => graph.edges.get(id)!).filter((edge) => edge.toNode === intersectionId);
    const outgoing = edgeIds.map((id) => graph.edges.get(id)!).filter((edge) => edge.fromNode === intersectionId);
    for (const from of incoming) {
      const reverse = outgoing.find((to) => to.toNode === from.fromNode);
      if (node.terminal) {
        if (reverse && intersectionId!==alignedLttPortal) graph.addCityTurn(intersectionId, from.id, reverse.id, "uturn", { weight: 1 });
        continue;
      }
      for (const to of outgoing) {
        if (to.id === reverse?.id) continue;
        const kind = cityTurnKind(from, to);
        graph.addCityTurn(intersectionId, from.id, to.id, kind, {
          weight: kind === "straight" ? 0.6 : kind === "right" ? 0.25 : 0.15,
          motoRtor: kind === "right",
        });
      }
    }
  }

  if(candidates.some(c=>c.st.id===LTT_SOUTH_LINK)){
    const at=graph.intersections.get("J_LTT_VH")?.center;
    if(at && at.x===LTT_WEST_JOIN.x && at.z===LTT_WEST_JOIN.z){
      const incoming=edgeIds.map(id=>graph.edges.get(id)!).find(edge=>edge.toNode==="J_LTT_VH");
      const outgoing=edgeIds.map(id=>graph.edges.get(id)!).find(edge=>edge.fromNode==="J_LTT_VH");
      if(incoming&&outgoing) {
        graph.addCityTurn("J_LTT_VH",incoming.id,"VH_EB","straight",{weight:.62});
        graph.addCityTurn("J_LTT_VH",incoming.id,"LTT_N_SB","right",{weight:.38,handleScale:.62});
        graph.addCityTurn("J_LTT_VH","VH_WB",outgoing.id,"straight",{weight:.48});
        graph.addCityTurn("J_LTT_VH","LTT_N_NB",outgoing.id,"left",{weight:.48,handleScale:.62});
      }
    }
  }

  const crosswalkIds: string[] = [];
  for (const crossing of crossings) {
    const approaches = crossingApproaches.get(crossing.id) ?? [];
    if (crossing.id === D32_PED_CROSSING_ID) {
      if (approaches.length !== 2) continue;
      const id = `${crossing.id}_CW_NS`;
      graph.addCityCrosswalk({
        id,intersectionId:crossing.id,pedAxis:"ns",parallelVehicleAxis:"ns",
        a:{x:crossing.x,z:crossing.z-landingOffset},b:{x:crossing.x,z:crossing.z+landingOffset},halfWidth:1.55,
      });
      crosswalkIds.push(id);
      continue;
    }

    const roads = [...crossing.roads].map(road => candidates[road]);
    const preserveStop = roads.some(road => road === busApproach || road.st.id === D32_EAST_LINK_ID);
    for (const {road,side} of approaches) {
      const candidate = candidates[road];
      const other = roads.filter(road => road !== candidate);
      const planned = junctionOffsets(candidate,other,preserveStop);
      const halfWidth = preserveStop ? planned.halfWidth
        : Math.min(planned.halfWidth,planned.stopOffset-planned.crosswalkOffset-.40);
      if (planned.crosswalkOffset <= 0 || halfWidth < .95) continue;
      // D32 and the Bus 06 seam deliberately retain their earlier hand-validated crossing plan.
      const zebra = buildApproachZebra(crossing,legGeometry(candidate),side,planned.crosswalkOffset,halfWidth,
        preserveStop ? undefined : options.hasAsphalt,preserveStop ? undefined : options.hasSidewalk,
        preserveStop ? Infinity : planned.stopOffset);
      if (!zebra) continue;
      const pedAxis = candidate.axis === "ew" ? "ns" : "ew";
      const direction = candidate.axis === "ew"
        ? (candidate.tx * side < 0 ? "W" : "E") : (candidate.tz * side < 0 ? "N" : "S");
      const baseId = `${crossing.id}_CW_${pedAxis.toUpperCase()}_${direction}`;
      const id = graph.crosswalks.has(baseId) ? `${baseId}_${road}` : baseId;
      graph.addCityCrosswalk({ ...zebra, id, intersectionId:crossing.id,pedAxis,parallelVehicleAxis:pedAxis });
      crosswalkIds.push(id);
    }
  }

  let bus06Connector: CityTrafficExtension["bus06Connector"] = null;
  if (busApproach) {
    const approachIndex = candidates.indexOf(busApproach);
    const route = routePlans.get(approachIndex);
    const approachNodeId = route?.routeNodes[0]?.id;
    const approachEdgePrefix = `CTY_${approachIndex}_`;
    const addedEdges = edgeIds.map((id) => graph.edges.get(id)!).filter(Boolean);
    const cityOutbound = addedEdges.find((edge) => edge.id.startsWith(approachEdgePrefix) && edge.fromNode === approachNodeId);
    const cityReturn = addedEdges.find((edge) => edge.id.startsWith(approachEdgePrefix) && edge.toNode === approachNodeId);
    const fixedSouthbound = graph.edges.get("LTT_S_SB");
    const fixedNorthbound = graph.edges.get("LTT_S_NB");
    if (route && approachNodeId && cityOutbound && cityReturn && fixedSouthbound && fixedNorthbound) {
      const advance = (p: { x: number; z: number }, edge: { tx: number; tz: number }, distance: number) => ({
        x: p.x + edge.tx * distance,
        z: p.z + edge.tz * distance,
      });
      const retreat = (p: { x: number; z: number }, edge: { tx: number; tz: number }, distance: number) => ({
        x: p.x - edge.tx * distance,
        z: p.z - edge.tz * distance,
      });
      // Each short connector stays on the Lý Thái Tổ asphalt: start just beyond the fixed edge,
      // join the generated lane before its clipped safe endpoint, and return on the opposite lane.
      const outboundStart = advance(fixedSouthbound.end, fixedSouthbound, 2);
      const outboundEnd = retreat(cityOutbound.start, cityOutbound, 2);
      const returnStart = advance(cityReturn.end, cityReturn, 2);
      const returnEnd = retreat(fixedNorthbound.start, fixedNorthbound, 2);
      const outboundId = LTT_SOUTH_SEAM_OUT;
      const returnId = LTT_SOUTH_SEAM_IN;
      const singleLane = approachNodeId===alignedLttPortal;
      const connectorCommon = {
        streetName: "Lý Thái Tổ · nối Bus 06",
        axis: "ns" as const,
        width: Math.min(fixedSouthbound.width, fixedNorthbound.width, cityOutbound.width, cityReturn.width),
        speedLimit: Math.min(fixedSouthbound.speedLimit, fixedNorthbound.speedLimit, cityOutbound.speedLimit, cityReturn.speedLimit),
        carLaneOffsets: singleLane ? [0] : fixedSouthbound.carLaneOffsets,
        motoLatRange: singleLane ? [-1.10,1.10] as [number,number] : fixedSouthbound.motoLatRange,
      };
      graph.addCityEdge({
        id: outboundId,
        fromNode: fixedSouthbound.toNode,
        toNode: approachNodeId,
        start: outboundStart,
        end: outboundEnd,
        ...connectorCommon,
      });
      graph.addCityEdge({
        id: returnId,
        fromNode: approachNodeId,
        toNode: fixedNorthbound.fromNode,
        start: returnStart,
        end: returnEnd,
        ...connectorCommon,
      });
      graph.addCityTurn(fixedSouthbound.toNode, fixedSouthbound.id, outboundId, cityTurnKind(fixedSouthbound, graph.edges.get(outboundId)!), { weight: 0.3 });
      graph.addCityTurn(approachNodeId, outboundId, cityOutbound.id, "straight", { weight: 0.7 });
      graph.addCityTurn(approachNodeId, cityReturn.id, returnId, "straight", { weight: 0.7 });
      graph.addCityTurn(fixedNorthbound.fromNode, returnId, fixedNorthbound.id, cityTurnKind(graph.edges.get(returnId)!, fixedNorthbound), { weight: 0.3 });
      bus06Connector = {
        streetId: busApproach.st.id,
        approachNodeId,
        edgeIds: [outboundId, returnId],
        cityEdgeIds: [cityOutbound.id, cityReturn.id],
        ...(singleLane ? { surveyTailAligned: true } : {}),
        outboundPath: [fixedSouthbound.end, outboundStart, outboundEnd, cityOutbound.start, cityOutbound.end].map((p) => ({ x: p.x, z: p.z })),
        returnPath: [cityReturn.start, cityReturn.end, returnStart, returnEnd, fixedNorthbound.start].map((p) => ({ x: p.x, z: p.z })),
      };
    }
  }

  let d32Connector: CityTrafficExtension["d32Connector"] = null;
  const d32Index = candidates.findIndex(({ st }) => st.id === D32_EAST_LINK_ID);
  const d32Portal = routePlans.get(d32Index)?.routeNodes[0];
  const originalEast = graph.edges.get("D32_E_EB");
  const originalWest = graph.edges.get("D32_E_WB");
  const generatedEast = graph.edges.get(`CTY_${d32Index}_S0_F`);
  const generatedWest = graph.edges.get(`CTY_${d32Index}_S0_R`);
  if (d32Portal && originalEast && originalWest && generatedEast && generatedWest && options.hasAsphalt
    && d32Portal.id === `CTYN_${d32Index}_S`
    && generatedEast.fromNode === d32Portal.id && generatedWest.toNode === d32Portal.id
    && originalEast.toNode === originalWest.fromNode
    && originalEast.tx > 0.99 && generatedEast.tx > 0.99
    && Math.abs(generatedEast.start.z - originalEast.end.z) < 0.12
    && Math.abs(generatedWest.end.z - originalWest.start.z) < 0.12) {
    const from = originalEast.end.x + 1.1;
    const to = generatedEast.start.x - 1.1;
    const paved = (x: number, z: number) => x < D32_EAST_ROAD_END_X
      ? x >= originalEast.end.x && Math.abs(z-D32_EAST_CENTER_Z) < D32_EAST_WIDTH_M/2
      : options.hasAsphalt!(x,z);
    const width = Math.min(originalEast.width, generatedEast.width, originalWest.width, generatedWest.width);
    const steps = Math.ceil(to - from);
    if (to - from > 3 && Array.from({length:steps+1}, (_,i)=>from+(to-from)*i/steps).every((x)=>
      [originalEast.end.z,originalWest.start.z].every((z)=>
        [-width/2+0.1,0,width/2-0.1].every((d)=>paved(x,z+d))))) {
      const eastbound = "CTY_D32_EAST_JOIN", westbound = "CTY_D32_WEST_JOIN";
      const fixed = originalEast.toNode;
      const shared = { streetName:"Đường 3/2 · nối Long Q9", axis:"ew" as const, width, speedLimit:10 };
      graph.addCityEdge({ ...shared, id:eastbound, fromNode:fixed, toNode:d32Portal.id,
        start:{x:from,z:originalEast.end.z},end:{x:to,z:generatedEast.start.z},
        carLaneOffsets:originalEast.carLaneOffsets,motoLatRange:originalEast.motoLatRange });
      graph.addCityEdge({ ...shared, id:westbound, fromNode:d32Portal.id,toNode:fixed,
        start:{x:to,z:generatedWest.end.z},end:{x:from,z:originalWest.start.z},
        carLaneOffsets:originalWest.carLaneOffsets,motoLatRange:originalWest.motoLatRange });
      graph.addCityTurn(fixed,originalEast.id,eastbound,"straight",{weight:1.4});
      graph.addCityTurn(d32Portal.id,eastbound,generatedEast.id,"straight",{weight:1});
      graph.addCityTurn(d32Portal.id,generatedWest.id,westbound,"straight",{weight:1.7});
      graph.addCityTurn(fixed,westbound,originalWest.id,"straight",{weight:1});
      d32Connector = {eastbound,westbound,generatedEastbound:generatedEast.id,generatedWestbound:generatedWest.id};
    }
  }

  return {
    corridors: candidates.length,
    corridorStreetIds: candidates.map((candidate) => candidate.st.id),
    edgeIds,
    intersectionIds: [...nodes.keys()],
    signalizedIntersectionIds: crossings.filter((crossing) => nodes.get(crossing.id)?.signalized).map((crossing) => crossing.id),
    crosswalkIds,
    bus06Connector,
    d32Connector,
  };
}

/** Render the dynamic graph's zebra markings in one instanced draw call. */
export function addCityCrosswalkVisuals(
  parent: THREE.Object3D,
  graph: SaigonRoadGraph,
  crosswalkIds: readonly string[],
  hasAsphalt?: (x: number, z: number) => boolean,
): THREE.Group {
  const group = new THREE.Group();
  group.name = "city-traffic-crosswalks";
  const crosswalks = crosswalkIds.flatMap((id) => {
    const crosswalk = graph.crosswalks.get(id);
    return crosswalk ? [crosswalk] : [];
  });
  const stopEdges = [...graph.edges.values()].filter((edge) =>
    edge.id.startsWith("CTY_") && edge.toNode.startsWith("CTY_J_") && graph.intersections.get(edge.toNode)?.signalized);
  const stripeCount = crosswalks.reduce((count, cw) => count + Math.max(1, Math.floor(cw.length / 1.05)), stopEdges.length);
  if (!stripeCount) {
    parent.add(group);
    return group;
  }

  const stripes = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshLambertMaterial({ color: 0xf2f0e8, emissive: 0x111111 }),
    stripeCount,
  );
  stripes.name = "city-zebra-stripes";
  stripes.castShadow = false;
  stripes.receiveShadow = false;
  stripes.frustumCulled = true;

  const matrix = new THREE.Matrix4();
  const rotation = new THREE.Quaternion();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  let index = 0;
  for (const cw of crosswalks) {
    const dx = cw.b.x - cw.a.x;
    const dz = cw.b.z - cw.a.z;
    const length = Math.hypot(dx, dz);
    if (length < 1) continue;
    const tx = dx / length;
    const tz = dz / length;
    const yaw = -Math.atan2(tz, tx) - Math.PI / 2;
    rotation.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const count = Math.max(1, Math.floor(length / 1.05));
    for (let i = 0; i < count; i += 1) {
      const along = Math.min(length - 0.22, 0.45 + i * 1.05);
      const t = along / length;
      // Asphalt tops at y=0; lift the 3.5 cm paint just 4.5 mm to avoid z-fighting while keeping it below the raised sidewalk.
      const cx = cw.a.x + dx * t, cz = cw.a.z + dz * t;
      if (hasAsphalt && ![-0.21,0.21].every((along) => [-cw.halfWidth,cw.halfWidth].every((across) =>
        hasAsphalt(cx+tx*along-tz*across,cz+tz*along+tx*across)))) continue;
      position.set(cx, 0.022, cz);
      scale.set(cw.halfWidth * 2, 0.035, 0.42);
      matrix.compose(position, rotation, scale);
      stripes.setMatrixAt(index++, matrix);
    }
  }
  for (const edge of stopEdges) {
    const inset=trafficStopLineInset(edge);
    const cx = edge.end.x - edge.tx * inset;
    const cz = edge.end.z - edge.tz * inset;
    const half = Math.max(0.8, edge.width / 2 - 0.21);
    if (hasAsphalt && ![-half,0,half].every((d)=>hasAsphalt(cx+edge.rx*d,cz+edge.rz*d))) continue;
    rotation.setFromAxisAngle(new THREE.Vector3(0,1,0), -Math.atan2(edge.tz,edge.tx) - Math.PI/2);
    position.set(cx,0.022,cz);
    scale.set(half*2,0.025,0.22);
    matrix.compose(position,rotation,scale);
    stripes.setMatrixAt(index++,matrix);
  }
  stripes.count = index;
  stripes.instanceMatrix.needsUpdate = true;
  stripes.computeBoundingSphere();
  group.add(stripes);
  parent.add(group);
  return group;
}

/** Vehicle models reused from the main Saigon simulation, including a real rider for city scooters. */
const CAR_MODELS = [
  '/assets/testbus/ow/models/vehicles/taxi_corolla.glb',
  '/assets/testbus/ow/models/vehicles/savanna.glb',
  '/assets/testbus/ow/models/vehicles/mula_van.glb',
  '/assets/saigon/traffic/pickup-crew-cab.glb',
];

type LoadedCityVehicle = {
  category: 'car' | 'van';
  url: string;
  chassis: THREE.Group;
  driver: THREE.Group;
  pickup: boolean;
};

/** Rotate a model's measured front axle onto the graph's +Z vehicle-forward axis. */
export function cityVehicleYawCorrection(
  model: THREE.Object3D,
  category: CityTrafficCategory,
): number {
  model.updateWorldMatrix(true, true);
  const front: THREE.Vector3[] = [];
  const rear: THREE.Vector3[] = [];
  const pivots = ["wheel_FL","wheel_FR","wheel_RL","wheel_RR"].map(name=>model.getObjectByName(name));
  if (pivots.every(node=>node!==undefined)) {
    pivots.forEach((node,i)=>(i<2 ? front : rear).push(node!.getWorldPosition(new THREE.Vector3())));
  } else {
    model.traverse((node) => {
      const name = node.name.toLowerCase();
      if (!/(wheel|tire|tyre|banh)/.test(name)) return;
      if (/(front|_fl|_fr)/.test(name)) front.push(node.getWorldPosition(new THREE.Vector3()));
      else if (/(rear|_rl|_rr)/.test(name)) rear.push(node.getWorldPosition(new THREE.Vector3()));
    });
  }

  const mean = (points: THREE.Vector3[]) => points.reduce((sum, point) => sum.add(point), new THREE.Vector3()).multiplyScalar(1 / points.length);
  let forward = front.length && rear.length ? mean(front).sub(mean(rear)) : new THREE.Vector3();
  forward.y = 0;
  // These checked-in GLBs have their wheel pairs named explicitly. Keep a category fallback in case
  // a lower-detail replacement omits those nodes: all current cars/van face -Z, the scooter faces +Z.
  if (forward.lengthSq() < 1e-8) forward = category === 'moto' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 0, -1);
  forward.normalize();
  return -Math.atan2(forward.x, forward.z);
}

/** Assemble once per asset; clones share lamp geometry and independent controls are bound per vehicle. */
export function prepareCityVehicleVisual(
  source: THREE.Group,
  category: CityTrafficCategory,
): THREE.Group {
  const chassis = new THREE.Group();
  const model = source.clone(true);
  model.rotation.y += cityVehicleYawCorrection(model, category);
  chassis.add(model);
  if (category === "moto") mountAtlasVehicleLamps(model, "bike-rider");
  else {
    markLampParts(chassis, model, new THREE.Vector3(0, 0, 1));
    if (category === "van") {
      // On the generated van only, the native splitter identifies the complete
      // left brake lens as amber. Reuse its matching red lens material here,
      // and use the measured atlas segments for the actual indicators.
      const leftStop = model.getObjectByName("body_3_lamp_signal_left");
      const rightStop = model.getObjectByName("body_3");
      if (leftStop instanceof THREE.Mesh && rightStop instanceof THREE.Mesh &&
          leftStop.material instanceof THREE.MeshStandardMaterial && rightStop.material instanceof THREE.MeshStandardMaterial &&
          leftStop.material.name === "Stop_lamp_signal_left" && rightStop.material.name === "Stop_lamp_tail") {
        leftStop.material = rightStop.material;
      }
      mountAtlasVehicleLamps(model, "mula-van");
    }
  }
  return chassis;
}

/** Bind and tune only generated fleet lamps; authored TestBus vehicles keep their original rigs. */
export function bindCityMovingVehicleLamps(
  chassis: THREE.Group, halfWidth: number, halfLength: number, category: CityTrafficCategory,
) {
  const lights = attachDynamicLamps(chassis, halfWidth, halfLength, category === "moto");
  const amber = new Set<THREE.MeshStandardMaterial>();
  chassis.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || !(object.material instanceof THREE.MeshStandardMaterial)) return;
    const material = object.material;
    if (material.name.endsWith("_lamp_tail")) {
      material.toneMapped = false;
      material.emissive.set("#e50804");
    } else if (/_lamp_signal_(left|right)$/.test(material.name)) {
      material.toneMapped = false;
      amber.add(material);
    }
  });
  addHeadlightBeam(chassis, chassis, new THREE.Vector3(0, 0, 1), category === "van" ? "truck" : category);
  let previousDirection: -1 | 0 | 1 | undefined;
  let previousBlink: boolean | undefined;
  return {
    setBrake: lights.setBrake,
    setBlinker(direction: -1 | 0 | 1, blink: boolean) {
      if (previousDirection === direction && previousBlink === blink) return;
      previousDirection = direction;
      previousBlink = blink;
      lights.setBlinker(direction, blink);
      for (const mat of amber) {
        mat.emissive.set("#ff7807");
        mat.emissiveIntensity = Math.min(1.55, mat.emissiveIntensity);
      }
    },
  };
}

/**
 * Populate the entire procedural street graph with a dense, citywide mix of Vietnamese scooters and cars.
 * The TrafficManager remains the only simulation; visual rigs use its vehicle LOD and are hidden at long range.
 */
export async function spawnCityVehicles(
  traffic: SaigonTrafficManager,
  extension: CityTrafficExtension,
  parent: THREE.Object3D,
  options: { perEdge?: number; maxVehicles?: number; compatibility?:boolean; cooperative?:boolean;
    player?:()=>{x:number;z:number}; isCancelled?: () => boolean } = {},
): Promise<{ spawned: number; motorcycles: number; cars: number; priority: Record<string,number> }> {
  const profile=CITY_TRAFFIC_BUDGET[options.compatibility?"compatibility":"standard"];
  const perEdge = Math.max(1, Math.floor(options.perEdge ?? profile.candidatesPerEdge));
  const target = Math.max(0, Math.floor(options.maxVehicles ?? profile.total));
  const result={spawned:0,motorcycles:0,cars:0,priority:{} as Record<string,number>};
  if (options.isCancelled?.() || !extension.edgeIds.length || target === 0) return result;

  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const cancelled = () => options.isCancelled?.() === true;
  const [fourWheelers, cityScooters] = await Promise.all([
    Promise.all(CAR_MODELS.map(async (url, i): Promise<LoadedCityVehicle | null> => {
      try {
        const { scene } = await loader.loadAsync(url);
        if (cancelled()) return null;
        const category = /mula_van/i.test(url) ? "van" : "car";
        const chassis = prepareCityVehicleVisual(scene, category);
        const pickup = url.endsWith("/pickup-crew-cab.glb");
        const seat = findSeat(chassis, chassis.children[0], "car");
        const crew = seat && await addCrew(chassis, seat, "car", i % 2, cancelled);
        if (!crew || cancelled()) return null;
        crew.root.removeFromParent();
        return { category, url, chassis, driver:crew.root, pickup };
      } catch (error) {
        if (!cancelled()) console.warn("[citymap] Could not prepare car with driver", url, error);
        return null;
      }
    })),
    loadCityScooters(loader, cancelled, options.compatibility),
  ]);
  if (cancelled()) return result;
  const models = fourWheelers.filter((model): model is LoadedCityVehicle => model !== null);
  if (!cityScooters.length && !models.length) return result;
  const byCategory = {
    car: models.filter(model => model.category === "car"),
    van: models.filter(model => model.category === "van"),
  };
  const categoryIndex = { moto: 0, car: 0, van: 0 };
  const broad=extension.edgeIds.flatMap(id=>{
    const edge=traffic.graph.edges.get(id);
    return edge ? Array.from({length:perEdge},(_,i)=>({edge,s:edge.length*(.24+.52*(i+.5)/perEdge)})) : [];
  });
  const extensionIds=new Set(extension.edgeIds);
  const noSeed=new Set([...(extension.bus06Connector?.edgeIds??[]),...(extension.d32Connector ?
    [extension.d32Connector.eastbound,extension.d32Connector.westbound] : [])]);
  const keepClear=(edge:Parameters<typeof cityTrafficSlot>[0],s:number)=>
    noSeed.has(edge.id) || (edge.id.startsWith("LTT_") && Math.abs(edge.start.z+edge.tz*s+146)<14);
  const priority=cityPriorityCandidates(traffic.graph.edges.values(),edge=>
    !noSeed.has(edge.id)&&(extensionIds.has(edge.id)||/^(LTT_|D32_)/.test(edge.id)));
  const acceptedPerEdge=new Map<string,number>();
  const available = (category: CityTrafficCategory) => category === "moto" ? cityScooters.length > 0 : byCategory[category].length > 0;
  const categoryAt = (ordinal: number) => {
    const requested = trafficCityCategory(ordinal);
    return available(requested) ? requested : (["moto", "car", "van"] as const).find(available)!;
  };
  const motoBudget=Math.ceil(target*.72);
  const namedRiders=new Map<string,number>();
  const hitsStatic=(bounds:Parameters<typeof traffic.collisions.ambientSpawnHitsStatic>[0])=>traffic.collisions.ambientSpawnHitsStatic(bounds);
  let attempts=0;
  const trySpawn=(edge:Parameters<typeof cityTrafficSlot>[0],s:number,requestedCategory:CityTrafficCategory,district?:string):boolean=>{
    if((acceptedPerEdge.get(edge.id)??0)>=3)return false;
    const pool = requestedCategory === "moto" ? [] : byCategory[requestedCategory];
    let selected = pool[categoryIndex[requestedCategory] % pool.length];
    const category = requestedCategory;
    const { spawned, motorcycles } = result;
    const template = category === "moto" ? cityScooters[motorcycles % cityScooters.length] : undefined;
    // Never create an invisible mover or substitute a primitive/unoccupied model.
    if (!template && !selected) return false;
    const ordinal = attempts++;
    const locate = (pickup?: boolean) => {
      const spot = cityTrafficSlot(edge,s,category,ordinal,district,keepClear,pickup ? CITY_PICKUP_SIZE : undefined);
      return spot && spawnSpotClear(spot,traffic.vehicles,hitsStatic,options.player?.()) ? spot : undefined;
    };
    let spot = locate(selected?.pickup);
    if (!spot && selected?.pickup) {
      // The longer pickup cannot use all sedan gaps. Use a sedan only after testing its own footprint.
      const sedan = pool.find(model => !model.pickup);
      if (sedan) { selected = sedan; spot = locate(false); }
    }
    if (!spot) return false;
    const {halfWidth,halfLength}=spot;
    categoryIndex[requestedCategory]++;
    const root = new THREE.Group();
    root.name = `city-vehicle-${spawned}`;
    if (import.meta.env.DEV) root.userData.renderAsset = template?.name ?? selected?.url.split("/").at(-1);
    const withMtp = Boolean(template?.mtpChassis && isCityMtpScooterSlot(motorcycles, motoBudget) && (namedRiders.get(template.name) ?? 0) < 2);
    const custom = template ? cloneCityScooter(template, withMtp) : null;
    const chassis = custom?.chassis ?? selected!.chassis.clone(true);
    const wheels = [...(custom?.wheels ?? [])];
    if (selected) {
      // No need to skin a seated driver at a distance where the cabin is only a few pixels.
      const driverDetail = new THREE.LOD();
      driverDetail.addLevel(cloneSkinned(selected.driver), 0);
      driverDetail.addLevel(new THREE.Object3D(), 25, .12);
      chassis.add(driverDetail);
    }
    if (!custom) {
      chassis.traverse((node) => {
        if (selected?.pickup) {
          if (/^wheel_[FR][LR]$/i.test(node.name)) {
            node.rotation.reorder("YXZ");
            wheels.push(node);
          }
        } else if (wheels.length < 4 && /^wheel(?:_|$)/i.test(node.name) && !/mesh/i.test(node.name)) wheels.push(node);
      });
    }
    const lights = bindCityMovingVehicleLamps(chassis, halfWidth, halfLength, category);
    root.add(chassis);
    parent.add(root);
    const signs = wheels.length ? wheelSpinSigns(chassis, wheels, new THREE.Vector3(0, 0, 1)) : [];
    if (selected?.pickup) {
      for (let i=0;i<wheels.length;i++) {
        // The two right rims have a mirrored local axle in the source.
        if (/_([FR])R$/i.test(wheels[i].name)) signs[i] *= -1;
      }
    }
    const radius = custom
      ? (wheelRadius(wheels[0], 0.27) + wheelRadius(wheels[1], 0.27)) / 2
      : wheels[0] ? wheelRadius(wheels[0], category === 'moto' ? 0.27 : 0.33) : category === 'moto' ? 0.27 : 0.33;
    const wheelBase = custom ? wheels[0].position.z - wheels[1].position.z : selected?.pickup ? 3.2 : undefined;
    const crewHead = category === "moto" ? chassis.getObjectByName("head") ?? chassis.getObjectByName("Head") ??
      chassis.getObjectByName("Head_1") : undefined;

    try {
      traffic.spawnVehicle({
        id: `CITY_VEH_${spawned}`,
        category,
        edgeId:edge.id,
        s,
        laneIndex:spot.laneIndex,
        latOffset:spot.latOffset,
        wheelBase,
        halfWidth,
        halfLength,
        rig: {
          root,
          chassis,
          wheels: wheels.map((node, index) => ({
            node,
            sign: signs[index] ?? 1,
            isFront: /front|dianteira|_f[lr]$/i.test(node.name) || (category !== 'moto' && index < 2),
            baseYaw: node.rotation.y,
          })),
          wheelRadius: radius,
          renderDistance: category === "moto" ? (options.compatibility ? 66 : 92) : undefined,
          lights, crewHead, crewHeadRestQ:crewHead?.quaternion.clone(),
        },
      });
      if (category === 'moto') {
        result.motorcycles += 1;
        if (template && withMtp) namedRiders.set(template.name, (namedRiders.get(template.name) ?? 0) + 1);
      }
      else result.cars += 1;
      result.spawned += 1;
      acceptedPerEdge.set(edge.id,(acceptedPerEdge.get(edge.id)??0)+1);
      if(district)result.priority[district]=(result.priority[district]??0)+1;
      return true;
    } catch (err) {
      console.warn("[citymap] Unable to seed traffic on",edge.id,err);
      root.removeFromParent();
      return false;
    }
  };

  const priorityQueue=[...priority].map(([id,items])=>({id,items,cursor:0}));
  const stratifiedCount=Math.min(target,broad.length);
  // Keep the rest of the fleet citywide. Extra unused candidates backfill safe gaps.
  const pickBroad=Array.from({length:stratifiedCount},(_,i)=>Math.floor((i+.5)*broad.length/stratifiedCount));
  const orderedBroad=[...new Set([...pickBroad,...broad.map((_,i)=>i)])];
  let group=0,broadCursor=0,ord=0,done=false;
  const step=()=>{
    const t=performance.now();
    let count=0;
    // One slice may see traffic move: recheck occupancy at the insertion point, never teleport live vehicles.
    while(!options.isCancelled?.()&&result.spawned<target&&count++<18&&performance.now()-t<4.5){
      const next=priorityQueue[group++ % priorityQueue.length];
      if (next && next.cursor<next.items.length&&(result.priority[next.id]??0)<profile.priorityPerDistrict) {
        const {edge,s}=next.items[next.cursor++];
        trySpawn(edge,s,categoryAt(ord++),next.id);
        continue;
      }
      if(priorityQueue.some(q=>q.cursor<q.items.length&&(result.priority[q.id]??0)<profile.priorityPerDistrict))continue;
      const candidate=broad[orderedBroad[broadCursor++]];
      if(!candidate){done=true;break;}
      trySpawn(candidate.edge,candidate.s,categoryAt(ord++));
    }
    return done||options.isCancelled?.()||result.spawned>=target;
  };
  if(options.cooperative&&typeof window!=="undefined"){
    await new Promise<void>((resolve,reject)=>{
      const frame=()=>{
        try { if(step())resolve();else browserFrameWork.enqueue("ambient",frame); }
        catch(error){reject(error);}
      };
      browserFrameWork.enqueue("ambient",frame);
    });
  }else{while(!step()){ /* Node fixtures do not have a visual frame scheduler. */ }}
  return result;
}
