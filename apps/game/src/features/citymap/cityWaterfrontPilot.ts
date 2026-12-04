import type { CityBuilding, CityPoi, CityProp, CityRect, CityStreet } from "./cityGen";
import type { CityPlanWater } from "./cityPlan";
import { CITY_STREET_SURFACE_CAP_M, sidewalkWidthOf } from "./roadSpec";

export const WATERFRONT_ACCESS_ID = "st-x-713";
export const WATERFRONT_ACCESS_NAME = "Đường ven sông";
export const WATERFRONT_SPOKE_IDS = ["st-z--87", "st-z-115"] as const;
const ALLEY_ID = "hem-h-685-23-50";
const SHORE_SETBACK_M = 7;
const ROAD_WIDTH_M = 8;
const EPS = 0.001;

type Inputs = {
  streets: CityStreet[];
  buildings: CityBuilding[];
  pois: CityPoi[];
  props: CityProp[];
  water: readonly CityPlanWater[];
  protectedBounds: readonly CityRect[];
  propBounds: (prop: CityProp) => CityRect;
};

const overlaps = (a: CityRect, b: CityRect) =>
  Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > EPS &&
  Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > EPS;

const at = (bounds: CityRect, x: number, z: number) =>
  x >= bounds.x0 && x <= bounds.x1 && z >= bounds.z0 && z <= bounds.z1;

/** Conservative dry-land reservation for the paved bands and their shoulders. */
function band(street: CityStreet): CityRect {
  const [[x0, z0], [x1, z1]] = street.points;
  const half = street.widthM / 2 + sidewalkWidthOf(street);
  const cap = CITY_STREET_SURFACE_CAP_M;
  const northSouth = Math.abs(x1 - x0) < EPS;
  return {
    x0: Math.min(x0, x1) - (northSouth ? half : cap),
    x1: Math.max(x0, x1) + (northSouth ? half : cap),
    z0: Math.min(z0, z1) - (northSouth ? cap : half),
    z1: Math.max(z0, z1) + (northSouth ? cap : half),
  };
}

/**
 * Preserve the authored city and replace two generated roads that visually run into
 * the river with a single local bank connection. Refit only the affected frontage
 * at the end of generation so that unrelated seeded roads, buildings and missions
 * do not reroll. A foreign seed that cannot satisfy this surveyed handoff is left as-is.
 */
export function planCityWaterfrontPilot(input: Inputs) {
  const { streets, water, protectedBounds, buildings, pois, props, propBounds } = input;
  const bank = water.find(w => w.id === "saigon-river");
  if (!bank || streets.some(street => street.id === WATERFRONT_ACCESS_ID)) return null;
  const north = streets.find(street => street.id === WATERFRONT_SPOKE_IDS[0]);
  const south = streets.find(street => street.id === WATERFRONT_SPOKE_IDS[1]);
  const alley = streets.find(street => street.id === ALLEY_ID);
  if (!north || !south || !alley || ![north, south].every(street => {
    const [a, b] = street.points;
    return street.klass === "street" && !street.insideBlock &&
      street.points.length === 2 && Math.abs(a[1] - b[1]) < EPS &&
      Math.abs(b[0] - bank.x0) < EPS && a[0] < bank.x0 - 20;
  })) return null;
  const x = bank.x0 - SHORE_SETBACK_M;
  const nz = north.points[0][1], sz = south.points[0][1];
  const [alleyStart, alleyEnd] = alley.points;
  if (sz - nz < 100 || alley.klass !== "alley" || !alley.insideBlock ||
      alley.points.length !== 2 || Math.abs(alleyStart[1] - alleyEnd[1]) >= EPS ||
      alleyEnd[1] - nz < 20 || sz - alleyEnd[1] < 20 ||
      alleyEnd[0] >= x || x - alleyEnd[0] > 10 || alleyStart[0] >= alleyEnd[0]) return null;

  const access: CityStreet = {
    id: WATERFRONT_ACCESS_ID, name: WATERFRONT_ACCESS_NAME, klass: "street",
    widthM: ROAD_WIDTH_M, points: [[x, nz], [x, sz]],
  };
  const replacements = new Map([north, south, alley].map(street =>
    [street.id, { ...street, points: [street.points[0], [x, street.points[1][1]]] } as CityStreet]));
  const shoreBand = band(access);
  const alleyBand = band({ ...alley, points: [alleyEnd, [x, alleyEnd[1]]] });
  const roads = [shoreBand, alleyBand];
  const meetsAny = (r: CityRect) => roads.some(road => overlaps(road, r));
  if ([...water, ...protectedBounds].some(meetsAny)) return null;
  const displaced = buildings.filter(meetsAny);
  if (displaced.some(building => building.anchor || building.walkable || building.on === "court") ||
      pois.some(poi => poi.tier === "venue" && roads.some(road => at(road, poi.x, poi.z)))) return null;

  // Old bank-end bins, stalls and signs must not survive inside either new bend.
  // The full street furniture pass will populate the now-canonical sidewalks.
  const cornerTrim = (z: number): CityRect => ({
    x0: x - 9, x1: shoreBand.x1, z0: z - 8, z1: z + 8,
  });
  const propClearance = [...roads, cornerTrim(nz), cornerTrim(sz)];
  const removed = new Set(displaced.map(building => building.id));
  const shopIds = new Set(displaced.map(building => building.poi).filter(Boolean));
  return {
    streets: [...streets.map(street => replacements.get(street.id) ?? street), access],
    buildings: buildings.filter(building => !removed.has(building.id)),
    pois: pois.filter(poi => !shopIds.has(poi.id)),
    props: props.filter(prop => !propClearance.some(box => overlaps(box, propBounds(prop)))),
  };
}
