import type { DogCollisionPoint as Point, DogTraversal } from "../../../citymap/dogStaticCollision";

const CELL = .65;
const MAX_EXPANSIONS = 520;
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

interface Node { x: number; z: number; point: Point; g: number; f: number; parent?: Node }

/** Short obstacle detours using exactly the same swept footprint as the moving dog. */
function plan(from: Point, goal: Point, clear: DogTraversal): Point[] {
  const start: Node = { x: 0, z: 0, point: from, g: 0, f: dist(from, goal) };
  const open = [start], costs = new Map<string, number>([["0:0", 0]]);
  let best = start;
  for (let i = 0; i < MAX_EXPANSIONS && open.length; i++) {
    let min = 0;
    for (let j = 1; j < open.length; j++) if (open[j].f < open[min].f) min = j;
    const current = open[min];
    open[min] = open[open.length - 1];
    open.pop();
    if (costs.get(`${current.x}:${current.z}`) !== current.g) continue;
    if (clear(current.point, goal)) {
      best = { ...current, point: { ...goal }, parent: current };
      break;
    }
    if (dist(current.point, goal) < dist(best.point, goal) - .02) best = current;
    for (const [dx, dz] of STEPS) {
      const x = current.x + dx, z = current.z + dz;
      const key = `${x}:${z}`;
      const g = current.g + CELL * (dx && dz ? Math.SQRT2 : 1);
      if (g >= (costs.get(key) ?? Infinity)) continue;
      const point = { x: from.x + x * CELL, z: from.z + z * CELL };
      if (!clear(current.point, point)) continue;
      costs.set(key, g);
      open.push({ x, z, point, g, f: g + dist(point, goal) * 1.1, parent: current });
    }
  }
  const points: Point[] = [];
  for (let n: Node | undefined = best; n?.parent; n = n.parent) points.push(n.point);
  points.reverse();
  // Pull the path taut so a run doesn't zigzag along grid nodes.
  const smooth: Point[] = [];
  for (let at = from, i = 0; i < points.length;) {
    let far = points.length - 1;
    while (far > i && !clear(at, points[far])) far--;
    smooth.push(at = points[far]);
    i = far + 1;
  }
  return smooth;
}

export class DogRoute {
  private waypoints: Point[] = [];
  private target: Point | null = null;
  private refresh = 0;

  step(from: Point, goal: Point, stride: number, dt: number, clear: DogTraversal): Point {
    if (stride <= 0) return from;
    const length = dist(from, goal);
    if (length < .001) return from;
    this.refresh -= dt;
    if (clear(from, goal)) {
      this.waypoints = [];
      this.target = null;
      return strideTo(from, goal, stride);
    }
    if (!this.target || (this.refresh <= 0 && (dist(this.target, goal) > .85 || !this.waypoints.length))) {
      this.target = { ...goal };
      this.waypoints = plan(from, goal, clear);
      this.refresh = .48;
    }
    while (this.waypoints[0] && dist(from, this.waypoints[0]) < .025) this.waypoints.shift();
    const waypoint = this.waypoints[0];
    if (!waypoint) return from;
    const point = strideTo(from, waypoint, stride);
    if (!clear(from, point)) { this.waypoints = []; return from; }
    return point;
  }
}

function strideTo(from: Point, to: Point, stride: number): Point {
  const length = dist(from, to);
  if (length <= stride) return { ...to };
  const k = stride / length;
  return { x: from.x + (to.x - from.x) * k, z: from.z + (to.z - from.z) * k };
}
