import type { SaigonTrafficManager } from "../testbus/openworld/traffic";

export const BITEXCO_JUNCTION = "J_HT_DBP";

/**
 * Keep the mixed-traffic box clear in /saigon. The base impatience timeout is useful elsewhere,
 * but near Bitexco it admits a conflicting turn while the previous vehicle still occupies the box.
 */
export function protectBitexcoJunction(traffic: SaigonTrafficManager): void {
  const evaluate = traffic.intersections.evaluateEntry.bind(traffic.intersections);
  traffic.intersections.evaluateEntry = (vehicle, turn, distance, grip, vehicles, pedestrians) => {
    const verdict = evaluate(vehicle, turn, distance, grip, vehicles, pedestrians);
    if (!verdict.allowed || verdict.committed || turn.intersectionId !== BITEXCO_JUNCTION || distance > 9) return verdict;

    const conflict = vehicles.some((other) => {
      if (other === vehicle || !other.onTurn || !other.turnId) return false;
      const active = traffic.graph.turns.get(other.turnId);
      return active?.intersectionId === BITEXCO_JUNCTION &&
        (turn.conflicts.has(active.id) || active.toEdgeId === turn.toEdgeId);
    });
    if (conflict) return { allowed: false, committed: false, speedCap: 0, reason: "conflict" };

    const destination = traffic.graph.edges.get(turn.toEdgeId);
    const expectedLane = vehicle.category === "moto" || !destination
      ? vehicle.latOffset : destination.carLaneOffsets[vehicle.laneIndex];
    const blocked = vehicles.some((other) => other !== vehicle && !other.onTurn &&
      other.edgeId === turn.toEdgeId && other.speed < 1.2 &&
      other.s - other.halfLength < vehicle.halfLength * 2 + 2 &&
      Math.abs(other.latOffset - expectedLane) < vehicle.halfWidth + other.halfWidth + 0.35);
    return blocked ? { allowed: false, committed: false, speedCap: 0, reason: "box_full" } : verdict;
  };
}
