/** Surveyed local connector between the two retained Hải Triều commercial towers.
 * The generated road owns x=[0,50]; the existing asphalt owns either end. */
export const THD_OLD_STREET_ID = "st-z--176";
export const THD_LINK_ID = "thd-ly-thai-to-hai-trieu";
export const THD_LINK_Z = -188;
export const THD_LINK_HALF = 3.6;
export const THD_LINK_WALK = 1.6;
/** End the west segment before the existing rear facades, not at the collision line. */
export const THD_WEST_END_X = -28;
export const THD_LINK_X0 = 0, THD_LINK_X1 = 50;
export const THD_LINK_CAP = 0.075;

export function atThdMouth(z: number, padding = 0): boolean {
  return Math.abs(z - THD_LINK_Z) < THD_LINK_HALF + padding;
}

export function inThdLink(x: number, z: number): boolean {
  return x >= THD_LINK_X0 && x <= THD_LINK_X1 && atThdMouth(z);
}

/** Surveyed forecourt dressing, outside the full public sidewalk and both junction mouths. */
export const THD_FORECOURTS = [-1, 1].map(side => ({
  x0: 8.0, x1: 45.25,
  z: THD_LINK_Z + side * 6.48,
  width: 2.56, side,
}));
export const THD_PLANT_BEDS = [
  { x: 15.6, z: THD_LINK_Z - 6.98, length: 5.2, width: 1.22, trees: [{ x: 15, scale: .57 }] },
  { x: 22.8, z: THD_LINK_Z + 6.98, length: 4.9, width: 1.22, trees: [{ x: 22.6, scale: .60 }] },
];
export const THD_FORECOURT_LIGHTS = [
  { x: 10.9, z: THD_LINK_Z - 6.8, side: 1 },
  { x: 43.8, z: THD_LINK_Z + 6.8, side: -1 },
];
