import type { SaigonTrafficManager } from "../testbus/openworld/traffic";
import { sampleEdge, sampleTurn, type SaigonRoadGraph } from "../testbus/openworld/traffic/roadGraph";
import type { RoadEdge, TurnArc } from "../testbus/openworld/traffic/types";

/** A procedural scooter must bring its whole body through the turn, not just the front wheel. */
const HALF_WIDTH = .44;
const HALF_LENGTH = 1.04;
const MERGE_DISTANCE_M = 22;
type Range = readonly [number, number];
type OnAsphalt = (x: number, z: number) => boolean;

function turnSupports(turn: TurnArc, lateral: number, hasAsphalt: OnAsphalt) {
  const steps = Math.max(4, Math.ceil(turn.length / .22));
  for (let i = 0; i <= steps; i++) {
    const p = sampleTurn(turn, turn.length*i/steps, lateral);
    if (!hasAsphalt(p.x,p.z)) return false;
    for (const f of [-HALF_LENGTH,HALF_LENGTH]) for (const r of [-HALF_WIDTH,HALF_WIDTH]) {
      if (!hasAsphalt(p.x+p.tx*f+p.rx*r,p.z+p.tz*f+p.rz*r)) return false;
    }
  }
  return true;
}

export function cityMotoTurnRanges(graph: SaigonRoadGraph, hasAsphalt: OnAsphalt): Map<string, Range> {
  const ranges = new Map<string, Range>();
  for (const turn of graph.turns.values()) {
    if (turn.kind !== "left" && turn.kind !== "right") continue;
    if (!turn.fromEdgeId.startsWith("CTY_") || !turn.toEdgeId.startsWith("CTY_")) continue;
    const from = graph.edges.get(turn.fromEdgeId);
    const to = graph.edges.get(turn.toEdgeId);
    if (!from || !to || from.width <= to.width + .25) continue;
    const limit = (side: 0 | 1) => {
      const sign = side ? 1 : -1;
      let hi = Math.max(0, Math.min(sign*from.motoLatRange[side], sign*to.motoLatRange[side]));
      if (turnSupports(turn, sign*hi, hasAsphalt)) return sign*hi;
      let lo = 0;
      // If the center arc itself lies outside the pavement, relative offsets cannot
      // fix that arc; keep to its center rather than widening into the footpath.
      for (let probe = 0; probe < 8 && hi-lo > .01; probe++) {
        const mid = (lo+hi)/2;
        if (turnSupports(turn, sign*mid, hasAsphalt)) lo = mid;
        else hi = mid;
      }
      return sign*lo;
    };
    ranges.set(turn.id, [limit(0),limit(1)]);
  }
  return ranges;
}

function boundsWhileApproaching(edge: RoadEdge, range: Range, progress: number): Range {
  const t = Math.max(0, Math.min(1, (progress-edge.length+MERGE_DISTANCE_M)/MERGE_DISTANCE_M));
  const blend = t*t*(3-2*t);
  return [
    edge.motoLatRange[0]+(range[0]-edge.motoLatRange[0])*blend,
    edge.motoLatRange[1]+(range[1]-edge.motoLatRange[1])*blend,
  ];
}

/**
 * Keep the shared TestBus traffic implementation intact. Only the /saigon instance
 * merges generated scooters out of wide outer sublanes before a narrow turn.
 */
export function installCityMotoTurnGuard(traffic: SaigonTrafficManager, hasAsphalt: OnAsphalt): () => void {
  const ranges = cityMotoTurnRanges(traffic.graph,hasAsphalt);
  if (!ranges.size) return () => {};
  const fallback = new Map<string, Range>();
  for (const [id,[lo,hi]] of ranges) {
    const edgeId = traffic.graph.turns.get(id)!.fromEdgeId;
    const prev = fallback.get(edgeId);
    fallback.set(edgeId, prev ? [Math.max(lo,prev[0]),Math.min(hi,prev[1])] : [lo,hi]);
  }
  const step = traffic.step;
  const guardedStep: typeof step = (input) => {
    for (const v of traffic.vehicles) {
      if (v.category !== "moto" || v.externalControl) continue;
      const activeTurn = v.onTurn && v.turnId ? traffic.graph.turns.get(v.turnId) : undefined;
      const range = activeTurn ? ranges.get(activeTurn.id)
        : v.nextTurnId ? ranges.get(v.nextTurnId) : fallback.get(v.edgeId);
      if (!range) continue;
      const edge = activeTurn ? undefined : traffic.graph.edges.get(v.edgeId);
      const progress = v.s + Math.max(0,v.speed)*input.dt + 3*input.dt*input.dt;
      if (edge && progress <= edge.length-MERGE_DISTANCE_M) continue;
      const [min,max] = edge ? boundsWhileApproaching(edge,range,progress) : range;
      const lat = Math.max(min,Math.min(max,v.latOffset));
      v.targetLatOffset = Math.max(min,Math.min(max,v.targetLatOffset));
      // The shared sublane planner must not reselect the wide curb gap while
      // a scooter is already merging onto its narrower chosen exit.
      if (edge) v.laneChangeCooldown = Math.max(v.laneChangeCooldown,input.dt+.01);
      if (lat !== v.latOffset) {
        if (lat < v.latOffset) v.latVel = Math.min(0,v.latVel);
        else v.latVel = Math.max(0,v.latVel);
        v.latOffset = lat;
        const pose = activeTurn ? sampleTurn(activeTurn,v.s,lat) : edge ? sampleEdge(edge,v.s,lat) : undefined;
        if (pose) { v.x = pose.x; v.z = pose.z; }
      }
    }
    step.call(traffic,input);
  };
  traffic.step = guardedStep;
  return () => { if (traffic.step === guardedStep) traffic.step = step; };
}
