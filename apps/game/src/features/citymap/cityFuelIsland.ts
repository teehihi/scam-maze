import { fuelSmooth } from "./cityFuelBoarding";

export const FUEL_ISLAND_X = [-3.72,3.72] as const;
export const FUEL_ISLAND_Z = -1.15;
// Forecourt geometry and shoe contact use the same real dimensions. The
// lower outer plinth isn't as tall as the smaller bright deck on top.
export const FUEL_ISLAND_LAYERS = [
  { y:.092, height:.18, width:2.08, depth:4.58 },
  { y:.184, height:.014, width:1.98, depth:4.48 },
  { y:.201, height:.034, width:1.80, depth:4.28 },
] as const;

/** Conservative planar envelope around the supplied attendant's boot. Probe
 * heel and toe, not the ankle: either end can reach an edge as the NPC turns. */
export function fuelIslandStepHeight(x:number,z:number,yaw:number) {
  const sin=Math.sin(yaw), cos=Math.cos(yaw);
  // Boot extends 22 cm forwards and 12 cm back of its ankle.
  const cx=x+.051*sin, cz=z+.051*cos;
  const hx=.103*Math.abs(cos)+.174*Math.abs(sin);
  const hz=.103*Math.abs(sin)+.174*Math.abs(cos);
  let deck=.014;
  for (const ix of FUEL_ISLAND_X) {
    if (Math.abs(ix-cx)>1.5) continue;
    for (const layer of FUEL_ISLAND_LAYERS) {
      const dx=Math.max(0,Math.abs(ix-cx)-layer.width/2-hx);
      const dz=Math.max(0,Math.abs(FUEL_ISLAND_Z-cz)-layer.depth/2-hz);
      // Start the swing before the boot crosses the fascia; never blend its
      // sole through the slab at the moment the footprint overlaps.
      const step=fuelSmooth(1-Math.hypot(dx,dz)/.15);
      deck=Math.max(deck,.014+(layer.y+layer.height/2+.008-.014)*step);
    }
  }
  return deck;
}
