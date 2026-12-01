import type { City, CityBuilding, CityRect, CityStreet } from "./cityGen";

const SITE_STREETS = ["st-x-120", "st-x-267", "st-z-9", "st-z-163"] as const;
const CLOSED_ALLEYS = ["hem-v-205-58-37", "hem-h-205-58-37"];
export const RESIDENCE_PUBLIC_SETBACK = 2.55;
// The owner marked the first part of the block across the south Calmette, not the west frontage.
export const APARTMENT_RELOCATION_BLOCK = { x0: 127, x1: 228, z0: 169.55, z1: 225 };

export interface CityApartmentClearance {
  parcel: CityRect;
  homes: CityBuilding[];
  removedCount: number;
}

export const clearanceOverlaps = (a: CityRect, b: CityRect): boolean =>
  a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;

const contains = (r: CityRect, x: number, z: number) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;
const axisOf = (r: CityBuilding) => r.facing === "n" || r.facing === "s" ? "x" : "z";
const span = (r: CityBuilding) => axisOf(r) === "x" ? r.x1-r.x0 : r.z1-r.z0;
const depth = (r: CityBuilding) => axisOf(r) === "x" ? r.z1-r.z0 : r.x1-r.x0;

/** Survey the established site after roads exist, before connectors or lots can claim it. */
export function surveyApartmentParcel(
  streets: readonly CityStreet[],
  protectedRects: readonly CityRect[],
  hitsStreet: (r: CityRect, s: CityStreet) => boolean,
): { parcel: CityRect; alleys: CityStreet[] } | undefined {
  const [west, east, north, south] = SITE_STREETS.map(id => streets.find(s => s.id === id));
  const alleys = streets.filter(s => CLOSED_ALLEYS.includes(s.id));
  if (!west || !east || !north || !south || alleys.length !== 2) return;
  const westX = west.points[0][0], eastX = east.points[0][0], northZ = north.points[0][1], southZ = south.points[0][1];
  const parcel = {
    x0: westX + west.widthM / 2 + RESIDENCE_PUBLIC_SETBACK,
    x1: eastX - east.widthM / 2 - RESIDENCE_PUBLIC_SETBACK,
    z0: northZ + north.widthM / 2 + RESIDENCE_PUBLIC_SETBACK,
    z1: southZ - south.widthM / 2 - RESIDENCE_PUBLIC_SETBACK,
  };
  if (parcel.x1 - parcel.x0 < 125 || parcel.z1 - parcel.z0 < 130) return;
  if (protectedRects.some(r => clearanceOverlaps(r, parcel))) return;
  if (streets.some(s => !alleys.includes(s) && hitsStreet(parcel, s))) return;
  return { parcel, alleys };
}

/** Keep the generated city deterministic outside the authored redevelopment, including POI IDs. */
export function planApartmentClearance(
  city: Pick<City, "buildings" | "streets" | "pois" | "props" | "blocks">,
  protectedRects: readonly CityRect[],
  hitsStreet: (r: CityRect, s: CityStreet) => boolean,
): CityApartmentClearance | undefined {
  const survey = surveyApartmentParcel(city.streets, protectedRects, hitsStreet);
  if (!survey) return;
  const { parcel, alleys } = survey;
  if (city.pois.some(p => p.tier === "venue" && contains(parcel, p.x, p.z))) return;
  const cleared = city.buildings.filter(b => clearanceOverlaps(parcel, b));
  if (cleared.some(b => b.anchor || b.walkable)) return;

  const donors = cleared.filter(b => b.on !== "court" && b.floors <= 5 && span(b) >= 2.8);
  const area = APARTMENT_RELOCATION_BLOCK;
  const slots = city.buildings.filter(b =>
    !b.anchor && !b.walkable && b.on !== "court" &&
    b.x0 >= area.x0 && b.x1 <= area.x1 && b.z0 >= area.z0 && b.z1 <= area.z1 &&
    !protectedRects.some(r => clearanceOverlaps(r, b)) &&
    !city.pois.some(p => p.tier === "venue" && contains(b, p.x, p.z)))
    .sort((a, b) => a.z0 - b.z0 || a.x0-b.x0);
  const homes: CityBuilding[] = [];
  const replaced: CityBuilding[] = [];
  for (const slot of slots) {
    if (!donors.length) break;
    const alongX = axisOf(slot) === "x", frontage = span(slot);
    // Replace wider old buildings with a narrow pair, using only their old footprint.
    const houseCount = frontage >= 7.25 && donors.length > 1 ? 2 : 1;
    const turnSize = frontage / houseCount;
    const faceAt = slot.facing === "n" ? slot.z0 : slot.facing === "s" ? slot.z1 :
      slot.facing === "w" ? slot.x0 : slot.x1;
    let mounted = false;
    for (let i = 0; i < houseCount; i++) {
      const score = (b: CityBuilding) => Math.abs(turnSize - span(b)) * 4 + Math.abs(depth(slot) - depth(b)) * .21;
      donors.sort((a,b) => score(a)-score(b));
      const donor = donors.shift()!;
      const width = Math.min(turnSize-.06, span(donor)), newDepth = Math.min(depth(slot),depth(donor));
      const center = (alongX ? slot.x0 : slot.z0) + turnSize*(i+.5);
      const u0 = center-width/2, u1 = center+width/2;
      const protrudesPositive = slot.facing === "n" || slot.facing === "w";
      const v0 = protrudesPositive ? faceAt : faceAt-newDepth;
      const v1 = protrudesPositive ? faceAt+newDepth : faceAt;
      const footprint = alongX ? {x0:u0,x1:u1,z0:v0,z1:v1} : {x0:v0,x1:v1,z0:u0,z1:u1};
      const home: CityBuilding = {
        ...donor, ...footprint, district: slot.district, street: slot.street,
        on: slot.on, facing: slot.facing, shuttered: true, poi: undefined,
      };
      if (city.streets.some(s => hitsStreet(home, s))) continue;
      homes.push(home);
      mounted = true;
    }
    if (mounted) replaced.push(slot);
  }
  if (homes.length < 8) return;

  const removedIds = new Set([...cleared, ...replaced].flatMap(b => b.poi ? [b.poi] : []));
  const removedBuildings = new Set([...cleared, ...replaced]);
  city.buildings = city.buildings.filter(b => !removedBuildings.has(b)).concat(homes);
  // Both obsolete hẻm segments begin and end on the retained public perimeter. Removing them
  // here means the mesh, pedestrian corridors and traffic graph all consume the same closure.
  city.streets = city.streets.filter(s => !alleys.includes(s));
  city.blocks = city.blocks.filter(b => !(b.hemName === alleys[0].name && contains(parcel, b.hemCross.x, b.hemCross.z)));
  city.pois = city.pois.filter(p => p.tier === "venue" || (!removedIds.has(p.id) && !contains(parcel,p.x,p.z)));
  city.props = city.props.filter(p => !contains(parcel,p.x,p.z) && (!p.streetId || !CLOSED_ALLEYS.includes(p.streetId)) &&
    (!["stall", "moto", "sign"].includes(p.kind) || !homes.some(b => {
      const edge = b.facing === "n" ? { ...b, z0: b.z0-1.35, z1: b.z0 }
        : b.facing === "s" ? { ...b, z0: b.z1, z1: b.z1+1.35 }
        : b.facing === "w" ? { ...b, x0: b.x0-1.35, x1: b.x0 }
        : { ...b, x0: b.x1, x1: b.x1+1.35 };
      return contains(edge, p.x, p.z);
    })));
  return { parcel, homes, removedCount: cleared.length };
}
