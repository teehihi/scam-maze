export type FacadeBandKind = "full" | "ground" | "upper";

export interface FacadeBand {
  kind: FacadeBandKind;
  bottom: number;
  height: number;
}

export const FACADE_BAND_UV: Record<FacadeBandKind, readonly [number, number]> = {
  full: [0, 1],
  ground: [0, 0.47],
  upper: [0.47, 1],
};

/** Keep the ground-floor shop doors at street scale. Taller walls repeat only upper-floor details. */
export function q10FacadeBands(height: number): FacadeBand[] {
  const base = 0.045;
  const wall = height - base - 0.18;
  if (wall < 5.35) return [{ kind: "ground", bottom: base, height: wall }];
  const upperCount = Math.max(1, Math.round((wall - 3.25) / 2.65));
  const floorHeight = (wall - 3.25) / upperCount;
  const bands: FacadeBand[] = [{ kind: "ground", bottom: base, height: 3.25 }];
  for (let floor = 0; floor < upperCount; floor += 1) {
    bands.push({ kind: "upper", bottom: base + 3.25 + floor * floorHeight, height: floorHeight });
  }
  return bands;
}
