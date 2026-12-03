import type { CityBuilding, CityPoi, CityRect, CitySide, CityStreet } from "./cityGen";

export const CONSTRUCTION_KIND = "neighborhood-construction";

type SurveyedLot = CityRect & {id: string; streetId: string; facing: CitySide};

/** Surveyed empty parcels only. Keep parks, playable properties and minor access lanes. */
export const CONSTRUCTION_LOTS: readonly SurveyedLot[] = [
  {id: "construction-hoa-hung-opposite", streetId: "hem-h--51-28-4", facing: "s", x0: -81.5, x1: -72.5, z0: 17, z1: 25},
  {id: "construction-hoa-hung-corner", streetId: "hem-h--51-28-4", facing: "s", x0: -70, x1: -58, z0: 15, z1: 25},
  {id: "construction-hem-184-north", streetId: "hem-h--131-36-24", facing: "s", x0: -122.5, x1: -109.5, z0: 20, z1: 32},
  {id: "construction-ltt-market", streetId: "st-x-0", facing: "w", x0: 13.5, x1: 26.9, z0: -175.5, z1: -158.5},
];

const grow = (r: CityRect, by: number): CityRect => ({x0: r.x0 - by, x1: r.x1 + by, z0: r.z0 - by, z1: r.z1 + by});
const overlaps = (a: CityRect, b: CityRect) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;

export function planNeighborhoodConstruction(
  occupied: readonly CityRect[], streets: readonly CityStreet[], pois: readonly CityPoi[],
  roadHit: (lot: CityRect, street: CityStreet) => boolean,
): CityBuilding[] {
  return CONSTRUCTION_LOTS.flatMap(({streetId, id, facing, x0, x1, z0, z1}) => {
    const street = streets.find(s => s.id === streetId);
    const lot = {x0, x1, z0, z1};
    const buffer = grow(lot, .55);
    const poiBuffer = grow(lot, 5);
    if (!street || occupied.some(r => overlaps(buffer, r)) ||
        streets.some(s => roadHit(lot, {...s, widthM: s.widthM + (s.klass === "alley" ? 3.4 : 5.4)})) ||
        pois.some(p => p.x > poiBuffer.x0 && p.x < poiBuffer.x1 && p.z > poiBuffer.z0 && p.z < poiBuffer.z1)) return [];
    return [{...lot, id, kind: CONSTRUCTION_KIND, district: "", floors: 2, heightM: Math.min(x1-x0,z1-z0) < 12 ? 5.6 : 7,
      facing, on: street.klass === "alley" ? "hem" : "street", street: street.name}];
  });
}
