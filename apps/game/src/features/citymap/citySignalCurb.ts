import type { SaigonRoadGraph } from "../testbus/openworld/traffic/roadGraph";
import { distanceToSegment, rightOf, type SignalApproach } from "../testbus/openworld/world/signalPlacement";

type Point = {x: number; z: number};
type CanPlace = (point: Point) => boolean;

export const CALMETTE_FOOTPRINT_HALF_SIZE = .20;

/**
 * The southwest Calmette frontage reaches the asphalt edge, with no room for a
 * mast before the zebra. Use the opposite corner on the same roadside rather
 * than putting the light before the building, 15 m back along the street.
 *
 * A second junction with the same generated names exists farther north, so
 * use the pole's surveyed crossing rather than a name or generated node index.
 */
export function calmetteFarSideSignal(
  graph: Pick<SaigonRoadGraph, "intersections" | "crosswalks">,
  a: SignalApproach, original: Point, canPlace: CanPlace,
): (Point & {out: number}) | undefined {
  const crossing = graph.intersections.get(a.intersectionId);
  if (!crossing ||
    Math.hypot(crossing.center.x - 266.69, crossing.center.z - 162.64) > .5 ||
    a.heading.dx < .99) return;
  const right = rightOf(a.heading);
  const walks = crossing.crosswalkIds.flatMap(id => {
    const walk = graph.crosswalks.get(id);
    return walk ? [walk] : [];
  });
  const farCrossing = walks.find(w => w.pedAxis !== a.axis &&
    (w.a.x - crossing.center.x) * a.heading.dx + (w.a.z - crossing.center.z) * a.heading.dz > 0);
  if (!farCrossing) return;
  const along = (farCrossing.a.x - original.x) * a.heading.dx + (farCrossing.a.z - original.z) * a.heading.dz;
  for (const gap of [1.15, 1.3, 1.55, 2]) {
    const forward = along + farCrossing.halfWidth + gap;
    for (const out of [-.25, -.4, -.15, 0, .15]) {
      const x = original.x + a.heading.dx * forward + right.x * out;
      const z = original.z + a.heading.dz * forward + right.z * out;
      // Keep the surveyed corner position even if a compact zebra shifts or narrows.
      if (canPlace({x,z}) && walks.every(w => distanceToSegment({x,z},w.a,w.b) > w.halfWidth + .42)) {
        return { x, z, out };
      }
    }
  }
}

export function selectGeneratedSignalSite(
  graph: Pick<SaigonRoadGraph, "intersections" | "crosswalks">,
  approach: SignalApproach,
  original: Point,
  canPlace: (x: number, z: number, radius: number) => boolean,
): (Point & {out: number; radius: number}) | undefined {
  const compact = calmetteFarSideSignal(graph, approach, original,
    ({ x, z }) => canPlace(x, z, CALMETTE_FOOTPRINT_HALF_SIZE));
  if (compact) return { ...compact, radius: CALMETTE_FOOTPRINT_HALF_SIZE };

  const right = rightOf(approach.heading);
  const node = graph.intersections.get(approach.intersectionId);
  const halfJunction = node
    ? (node.center.x - approach.stopLine.x) * approach.heading.dx +
      (node.center.z - approach.stopLine.z) * approach.heading.dz
    : 0;
  // The 0.8 m inset assumes wider authored pavement. Probe both sides of the
  // baseline; an opposite-corner mast must stay on the same roadside.
  const farSide = Math.max(9, 2 * halfJunction + 1.5);
  const alongOffsets = [0, .5, 1, -.5, 2, 3, -1, 4, 5, 6, 8, 10, 12, 15, 18, -farSide, -farSide - 2, -farSide - 4];
  const lateralOffsets = [0, -.15, .15, -.3, .3, -.45, .45, -.6, .6, -.75, .9, 1.2, 1.5, 1.8, 2.25, 2.7, 3.2];
  const radius = .28;
  for (const back of alongOffsets) {
    for (const out of lateralOffsets) {
      const x = original.x + right.x * out - approach.heading.dx * back;
      const z = original.z + right.z * out - approach.heading.dz * back;
      if (canPlace(x, z, radius)) return { x, z, out, radius };
    }
  }
}
