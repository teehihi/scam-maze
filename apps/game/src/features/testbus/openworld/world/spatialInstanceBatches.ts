/**
 * Bucket authored instances without changing their transforms, order within a cell,
 * visibility flags, or content. Cull bounds come from the geometry + all instance matrices,
 * so cells do not clip objects that extend across boundaries.
 */
export function spatialInstanceBatches<T extends { x: number; z: number }>(
  placements: readonly T[],
  meters: number,
): readonly (readonly T[])[] {
  if (!Number.isFinite(meters) || meters <= 0 || placements.length < 2) return [placements];
  const cells = new Map<string, T[]>();
  for (const v of placements) {
    // Leave non-finite/invalid inputs to the existing instancing consumer.
    if (!Number.isFinite(v.x) || !Number.isFinite(v.z)) return [placements];
    const key = `${Math.floor(v.x/meters)}:${Math.floor(v.z/meters)}`;
    const cell = cells.get(key);
    if (cell) cell.push(v);
    else cells.set(key, [v]);
  }
  return [...cells.values()];
}
