/* Authored hall bounds are shared by the market and the surrounding street scenery. */
export const BINH_TAY = {
  x0: -38.32, x1: -19.86, z0: -151.1, z1: -107.65,
  entry: -136, sideEntrances: [-145, -113],
  court: { x0: -34.38, x1: -27.38, z0: -138.35, z1: -126.15 },
} as const;

/** Includes the public forecourt and the rooftop/fascia overhangs outside the walls. */
export const BINH_TAY_KEEP_CLEAR = {
  x0: BINH_TAY.x0 - 1.2, x1: -12.56, z0: BINH_TAY.z0 - 1.25, z1: BINH_TAY.z1 + 1.25,
} as const;

type Bounds = { x0: number; x1: number; z0: number; z1: number };

export function overlapsBinhTayParcel(rect: Bounds): boolean {
  const r = BINH_TAY_KEEP_CLEAR;
  return rect.x0 < r.x1 && rect.x1 > r.x0 && rect.z0 < r.z1 && rect.z1 > r.z0;
}

/** Decorative depth blocks have no collision and cannot occupy the hall, its roof or its plaza. */
export function planWestSkyline() {
  return Array.from({ length: 12 }, (_, i) => {
    const z = -175 + i * 19.5;
    const originalX = -29 - (i % 3) * 6;
    const width = 8 + (i % 3) * 2.5;
    const height = 11 + (i % 4) * 3.5;
    const depth = 10;
    const boundsAt = (x: number): Bounds => ({
      x0: x - width / 2, x1: x + width / 2 + .05, // include the applied window façade
      z0: z - depth / 2, z1: z + depth / 2,
    });
    const x = overlapsBinhTayParcel(boundsAt(originalX))
      ? BINH_TAY_KEEP_CLEAR.x0 - width / 2 - .4
      : originalX;
    return { x, z, width, height, depth, bounds: boundsAt(x) };
  });
}
