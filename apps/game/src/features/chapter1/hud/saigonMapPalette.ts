import market from "./assets/saigon-poi-market.webp";
import residence from "./assets/saigon-poi-residence.webp";
import fuel from "./assets/saigon-poi-fuel.webp";

/** Shared cartography inks for the full map and the circular driving radar. */
export const MAP_INK = {
  ground:"#746e64", park:"#788b4b", water:"#397c87", island:"#8f9c57",
  sidewalk:"#c9bdaa", road:"#b7b6b0", building:"#b77f66",
  roofEdge:"#70564b", route:"#5941a7", routeOutline:"#fff1d2", player:"#3b9dd9",
} as const;

export const MAP_ROOFS = ["#b57c63", "#cd9a76", "#9e6c5c", "#bf8a6f", "#d0ab84"] as const;

export function roofInk(x:number,z:number) {
  return MAP_ROOFS[((Math.imul(Math.round(x*20),1973)^Math.imul(Math.round(z*20),9277))>>>0) % MAP_ROOFS.length] ?? MAP_ROOFS[0];
}

export const MAP_POI_ART = {fuel,market,residence} as const;
export type ArtPlace=keyof typeof MAP_POI_ART;
