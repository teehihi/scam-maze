type Point = readonly [number, number];

interface Edge {
  z0: number;
  z1: number;
  x0: number;
  slope: number;
  polygon: number;
  order: number;
}

const EPS = 1e-6;
const at = (edge: Edge, z: number) => edge.x0 + (z - edge.z0) * edge.slope;

/** Unite overlapping path ribbons before tiling their faces. Tile UVs stay in world space. */
export function unionResidencePaving(polygons: readonly (readonly Point[])[]): Point[][] {
  let edgeOrder = 0;
  const ordered = polygons.flatMap((polygon, polygonIndex) => polygon.flatMap(([x, z], i): Edge[] => {
    const [nextX, nextZ] = polygon[(i + 1) % polygon.length];
    if (Math.abs(z - nextZ) <= EPS) return [];
    return [{
      z0: Math.min(z, nextZ), z1: Math.max(z, nextZ),
      x0: z < nextZ ? x : nextX, slope: (nextX - x) / (nextZ - z),
      polygon: polygonIndex, order: edgeOrder++,
    }];
  })).sort((a, b) => a.z0 - b.z0);
  const breaks = polygons.flatMap(polygon => polygon.map(([, z]) => z));
  // Split a strip at edge intersections, so the ordering doesn't change inside it.
  for (const [i, a] of ordered.entries()) {
    for (let j = i + 1; j < ordered.length && ordered[j].z0 < a.z1 - EPS; j++) {
      const b = ordered[j];
      if (Math.abs(a.slope - b.slope) <= EPS) continue;
      const z = b.z0 + (b.x0 - at(a, b.z0)) / (a.slope - b.slope);
      if (z > b.z0 + EPS && z < Math.min(a.z1, b.z1) - EPS) breaks.push(z);
    }
  }
  const rows = breaks.sort((a, b) => a - b).filter((z, i, all) => i === 0 || z - all[i - 1] > EPS);
  const result: Point[][] = [];
  const closing = [...ordered].sort((a, b) => a.z1 - b.z1);
  const active = new Map<number,Edge[]>();
  const spans: [Edge, Edge][] = [];
  let startIndex = 0, endIndex = 0;
  for (let i = 1; i < rows.length; i++) {
    const bottom = rows[i - 1], top = rows[i], z = (bottom + top) * .5;
    // Midpoints are monotone. Keep only active edges instead of filtering every source
    // polygon for every strip. Original source order is the explicitly stable tie-break.
    while (startIndex < ordered.length && ordered[startIndex].z0 < z) {
      const edge = ordered[startIndex++];
      let group = active.get(edge.polygon);
      if (!group) active.set(edge.polygon,group=[]);
      group.push(edge);
    }
    while (endIndex < closing.length && closing[endIndex].z1 <= z) {
      const edge = closing[endIndex++];
      const group = active.get(edge.polygon);
      if (!group) continue;
      const index = group.indexOf(edge);
      if (index >= 0) group.splice(index,1);
      if (group.length === 0) active.delete(edge.polygon);
    }
    spans.length = 0;
    for (const group of active.values()) {
      group.sort((a,b) => at(a,z)-at(b,z) || a.order-b.order);
      for (let j = 1; j < group.length; j += 2) spans.push([group[j-1],group[j]]);
    }
    spans.sort(([a],[b]) => at(a,z)-at(b,z) || a.polygon-b.polygon || a.order-b.order);
    const emit = (l: Edge, r: Edge) => {
      if (at(r, z) - at(l, z) <= EPS) return;
      const quad: Point[] = [[at(l, bottom), bottom], [at(r, bottom), bottom], [at(r, top), top], [at(l, top), top]];
      result.push(quad.filter(([x, zz], j) => {
        const [nextX, nextZ] = quad[(j + 1) % quad.length];
        return Math.abs(x - nextX) > EPS || Math.abs(zz - nextZ) > EPS;
      }));
    };
    let left: Edge | undefined, right: Edge | undefined;
    for (const [l, r] of spans) {
      if (!right || at(l, z) > at(right, z) + EPS) {
        if (left && right) emit(left, right);
        left = l; right = r;
      } else if (at(r, z) > at(right, z)) right = r;
    }
    if (left && right) emit(left, right);
  }
  return result;
}
