/** East side of the Lý Thái Tổ south tie-in only. Coordinates are in engine metres. */
export const LTT_SOUTH_FRONTAGE = {
  taperStartZ: 47,
  startZ: 67,
  fullWidthZ: 81,
  endZ: 99,
  addedWidth: 4.8,
  sidewalkWidth: 6.8,
  shopSetback: 6.6,
} as const;

function smoothProfile(z: number, a: number, b: number): number {
  const t = Math.min(1, Math.max(0, (z - a) / (b - a)));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** A long C2 taper leaves the curb straight along the widened frontage and never projects into the road. */
export function lttSouthCurbX(z: number): number {
  const { taperStartZ, fullWidthZ, endZ, addedWidth } = LTT_SOUTH_FRONTAGE;
  return z > endZ ? 0 : smoothProfile(z, taperStartZ, fullWidthZ) * addedWidth;
}

/** Keep the back of the walk straight against the unchanged then set-back frontage. */
export function lttSouthWalkBackX(z: number): number {
  const { startZ, fullWidthZ, endZ, addedWidth, sidewalkWidth } = LTT_SOUTH_FRONTAGE;
  return sidewalkWidth + (z > endZ ? 0 : smoothProfile(z, startZ - 7, fullWidthZ) * addedWidth);
}

/** Place furniture relative to the original walk width without dragging it off the tapered slab. */
export function lttSouthWalkX(x: number, z: number): number {
  const front = lttSouthCurbX(z);
  return front + (lttSouthWalkBackX(z) - front) * x / LTT_SOUTH_FRONTAGE.sidewalkWidth;
}

export function onLttSouthShoulder(x: number, z: number): boolean {
  return x >= 0 && x < lttSouthCurbX(z);
}
