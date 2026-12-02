/** Shared terrain inks for the full map and the HUD minimap. */
export const MAP_INK = {
  ground: "#746e64",
  groundLight: "#867c6b",
  park: "#788b4b",
  water: "#397c87",
  island: "#8f9c57",
  sidewalk: "#c9bdaa",
  road: "#b7b6b0",
  building: "#b77f66",
  roofEdge: "#70564b",
} as const;

const ROOF_INKS = ["#b57c63", "#cd9a76", "#9e6c5c", "#bf8a6f", "#d0ab84"] as const;

export function roofInk(x: number, z: number) {
  const cell = (Math.imul(Math.round(x * 20), 1973) ^ Math.imul(Math.round(z * 20), 9277)) >>> 0;
  return ROOF_INKS[cell % ROOF_INKS.length] ?? ROOF_INKS[0];
}
