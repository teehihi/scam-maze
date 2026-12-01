import { sampleTurn, type SaigonRoadGraph } from "../testbus/openworld/traffic/roadGraph";
import type { CityTrafficExtension } from "./cityTraffic";
import type { SurfaceQuery } from "./cityJunctionLayout";

type Point = { x: number; z: number };
type TrafficIssue = { kind: "dangling-edge" | "broken-turn" | "turn-off-asphalt" | "blocked-landing" | "stop-overlap"; id: string; at: Point };
type AuditOptions = { hasAsphalt?: SurfaceQuery; hasSidewalk?: SurfaceQuery };

/** Development/test audit only. Never runs in the simulation frame loop. */
export function auditGeneratedTraffic(
  graph: SaigonRoadGraph,
  extension: CityTrafficExtension,
  { hasAsphalt, hasSidewalk }: AuditOptions = {},
) {
  const generated = new Set(extension.edgeIds);
  const issues: TrafficIssue[] = [];
  let turns = 0, crosswalks = 0;
  for (const edgeId of generated) {
    const edge = graph.edges.get(edgeId);
    if (!edge) continue;
    if (!edge.outgoingTurns.length) issues.push({ kind:"dangling-edge",id:edgeId,at:edge.end });
    for (const turnId of edge.outgoingTurns) {
      const turn = graph.turns.get(turnId);
      if (!turn || !generated.has(turn.toEdgeId)) continue; // Authored handoffs own their validation.
      turns++;
      const to = graph.edges.get(turn.toEdgeId);
      const start = sampleTurn(turn,0), end = sampleTurn(turn,turn.length);
      if (!to || Math.hypot(start.x-edge.end.x,start.z-edge.end.z) > .03 ||
          Math.hypot(end.x-to.start.x,end.z-to.start.z) > .03) {
        issues.push({ kind:"broken-turn",id:turnId,at:edge.end });
        continue;
      }
      if (!hasAsphalt) continue;
      for (let m=0; m<=Math.ceil(turn.length/.85); m++) {
        const p = sampleTurn(turn,turn.length*m/Math.ceil(turn.length/.85));
        // Audit a small car envelope, not just the geometric path center.
        if ([[0,0],[-.92,-2.2],[-.92,2.2],[.92,-2.2],[.92,2.2]].some(([r,t]) =>
          !hasAsphalt(p.x+p.tx*t+p.rx*r,p.z+p.tz*t+p.rz*r),
        )) { issues.push({kind:"turn-off-asphalt",id:turnId,at:p}); break; }
      }
    }
  }
  for (const id of extension.crosswalkIds) {
    const cw = graph.crosswalks.get(id);
    if (!cw) continue;
    crosswalks++;
    if (hasSidewalk && [cw.a,cw.b].some(p => !hasSidewalk(p.x,p.z))) {
      issues.push({kind:"blocked-landing",id,at:!hasSidewalk(cw.a.x,cw.a.z) ? cw.a : cw.b});
    }
    const tx=(cw.b.x-cw.a.x)/cw.length,tz=(cw.b.z-cw.a.z)/cw.length;
    for (const edgeId of generated) {
      const e=graph.edges.get(edgeId);
      if (e?.toNode !== cw.intersectionId || Math.abs(e.tx*tx+e.tz*tz) > .12) continue;
      const dx=e.end.x-cw.a.x,dz=e.end.z-cw.a.z;
      const along=dx*tx+dz*tz;
      if (along > 0 && along < cw.length && Math.abs(dx*tz-dz*tx) < cw.halfWidth + .10) {
        issues.push({kind:"stop-overlap",id:`${id}:${edgeId}`,at:e.end});
      }
    }
  }
  return { edgeCount:generated.size, turns, crosswalks, issues };
}
