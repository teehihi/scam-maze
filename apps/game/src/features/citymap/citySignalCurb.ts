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
