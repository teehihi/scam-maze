import { BEN_SONG_CONNECTOR_ID } from "./cityBenSongConnector";
import { hasLttLandmarkBypass, LTT_SOUTH_LINK } from "./cityLttLandmarkBypass";
import { isBuiThiXuanBank } from "./cityBuiThiXuan";
import { PASTEUR_CORNER_WALK } from "./cityLttRearFrontage";
import { THD_LINK_ID, THD_OLD_STREET_ID, THD_WEST_END_X } from "../testbus/openworld/world/tranHungDaoLink";
import { LTT_SOUTH_FRONTAGE } from "../testbus/openworld/simulation/lttSouthFrontage";
import { LTT_TAIL_ASPHALT_END_Z } from "./cityLttSouthSeam";
import type { City, CityRect, CityStreet } from "./cityGen";
import { residenceGateApron } from "./cityResidenceAmenitiesPlan";
import { REAL_WORLD_RECTS } from "./realWorldFootprint";
import { ROAD_WIDTH } from "../testbus/openworld/simulation/boarding";
import { DISTRICT_START } from "../testbus/openworld/simulation/q10-plan";
import { CITY_STREET_SURFACE_CAP_M, D32_EAST_CENTER_Z, D32_EAST_LINK_ID, D32_EAST_ROAD_END_X, D32_EAST_SIDEWALK_M, D32_EAST_WIDTH_M, sidewalkWidthOf } from "./roadSpec";

// The walkable boundary ends at z=48, but the authored survey asphalt continues to z=99
// (STREET_MAX in simulation/street.ts). Protect the physical surface rather than drawing over it.
export const AUTHORED_ROAD_TAIL: CityRect = { x0: -ROAD_WIDTH, x1: 0, z0: DISTRICT_START, z1: LTT_TAIL_ASPHALT_END_Z };
export const CITY_ASPHALT_TILE_METERS = ROAD_WIDTH;
export const CITY_SURFACE_CELL_METERS = 64;

export type SurfacePoint = readonly [x: number, z: number];
type Polygon = SurfacePoint[];
type Sample = { streetId: string; x: number; z: number };
export interface SurfaceTile {
  asphalt: Polygon[];
  sidewalk: Polygon[];
}

const CELL = CITY_SURFACE_CELL_METERS;
const EPS = 1e-7;
const point = (x: number, z: number): SurfacePoint => [x, z];
const cross = (a: SurfacePoint, b: SurfacePoint, c: SurfacePoint) =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const area = (p: Polygon) => p.slice(1).reduce((sum, v, i) => sum + cross(p[0], p[i], v), 0) / 2;
const valid = (p: Polygon) => p.length >= 3 && Math.abs(area(p)) > EPS;
const ccw = (p: Polygon) => area(p) < 0 ? p.toReversed() : p;
const rectPoly = ({ x0, x1, z0, z1 }: CityRect): Polygon =>
  [point(x0, z0), point(x1, z0), point(x1, z1), point(x0, z1)];
const cachedBounds = new WeakMap<Polygon, CityRect>();
const bounds = (p: Polygon): CityRect => {
  const cached = cachedBounds.get(p);
  if (cached) return cached;
  const r = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
  for (const [x, z] of p) {
    r.x0 = Math.min(r.x0, x); r.x1 = Math.max(r.x1, x);
    r.z0 = Math.min(r.z0, z); r.z1 = Math.max(r.z1, z);
  }
  cachedBounds.set(p, r);
  return r;
};
const boundsOverlap = (a: CityRect, b: CityRect) =>
  Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > EPS &&
  Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > EPS;
const contains = (polygon: Polygon, p: SurfacePoint) => polygon.every((v, i) =>
  cross(v, polygon[(i + 1) % polygon.length], p) >= -EPS);
const key = (x: number, z: number) => `${x}:${z}`;
const cell = (value: number) => Math.floor(value / CELL);

function halfPlane(p: Polygon, a: SurfacePoint, b: SurfacePoint, inside: boolean): Polygon {
  const out: Polygon = [];
  const signed = (v: SurfacePoint) => (inside ? 1 : -1) * cross(a, b, v);
  for (let i = 0; i < p.length; i += 1) {
    const from = p[i], to = p[(i + 1) % p.length];
    const d0 = signed(from), d1 = signed(to);
    const in0 = d0 >= -EPS, in1 = d1 >= -EPS;
    if (in0) out.push(from);
    if (in0 !== in1) {
      const t = Math.max(0, Math.min(1, d0 / (d0 - d1)));
      out.push(point(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t));
    }
  }
  return out;
}

function intersection(p: Polygon, cutter: Polygon): Polygon {
  return cutter.reduce((poly, a, i) => halfPlane(poly, a, cutter[(i + 1) % cutter.length], true), p);
}

/** Peel off each exterior half-plane. The returned convex pieces have disjoint interiors. */
function difference(p: Polygon, cutter: Polygon): Polygon[] {
  if (!boundsOverlap(bounds(p), bounds(cutter)) || !valid(intersection(p, cutter))) return [p];
  const out: Polygon[] = [];
  let remaining = p;
  for (let i = 0; i < cutter.length && valid(remaining); i += 1) {
    const a = cutter[i], b = cutter[(i + 1) % cutter.length];
    const outside = halfPlane(remaining, a, b, false);
    if (valid(outside)) out.push(outside);
    remaining = halfPlane(remaining, a, b, true);
  }
  return out;
}

// Match the last authored boulevard sidewalk for a short landing. Stop at a stable curb
// joint before switching to the warmer, independently laid paving of the new block.
export const D32_PAVING_CHANGE_X = 143;
const d32Half = D32_EAST_WIDTH_M / 2;
const d32Landing = [-1, 1].map((side) => {
  const a = D32_EAST_CENTER_Z + side * d32Half;
  const b = a + side * D32_EAST_SIDEWALK_M;
  return rectPoly({x0:D32_EAST_ROAD_END_X,x1:D32_PAVING_CHANGE_X,z0:Math.min(a,b),z1:Math.max(a,b)});
});
export function partitionSidewalkPaving(polygon: Polygon): { landing: Polygon[]; street: Polygon[] } {
  const landing = d32Landing.map((cut)=>intersection(polygon,cut)).filter(valid);
  const street = d32Landing.reduce((parts,cut)=>parts.flatMap((p)=>difference(p,cut)),[polygon]);
  return {landing,street};
}

/** Q10 TestBus apron UVs: a world-aligned repeat every 1 / 0.66 metres. */
export function q10ApronUV(x: number, z: number): [number, number] {
  return [x * 0.66, -z * 0.66];
}

interface Segment { street: CityStreet; a: SurfacePoint; b: SurfacePoint; ux: number; uz: number; length: number }
const at = (s: Segment, along: number, across: number) =>
  point(s.a[0] + s.ux * along - s.uz * across, s.a[1] + s.uz * along + s.ux * across);
const strip = (s: Segment, lo: number, hi: number): Polygon =>
  [at(s, -CITY_STREET_SURFACE_CAP_M, lo), at(s, s.length + CITY_STREET_SURFACE_CAP_M, lo),
    at(s, s.length + CITY_STREET_SURFACE_CAP_M, hi), at(s, -CITY_STREET_SURFACE_CAP_M, hi)];

export function buildCitySurface(
  city: Pick<City, "streets" | "water" | "core" | "apartmentClearance" | "urbanRoadPlan" | "lttSouthSetback"> & Partial<Pick<City,"buildings">>,
  options: {
    protectedSolids?: readonly CityRect[];
    authoredBounds?: readonly CityRect[];
    coreAttached?: boolean;
    cornerPads?: readonly CityRect[];
  } = {},
) {
  const segments: Segment[] = [];
  const authored = (options.authoredBounds ?? [...REAL_WORLD_RECTS, AUTHORED_ROAD_TAIL]).map(rectPoly);
  // Only the explicit 3/2 link owns the four metres between the last asphalt and the
  // wider authored walkable rectangle. Generic city slabs still respect all authored bounds.
  const d32Authored = options.authoredBounds ? authored
    : [...REAL_WORLD_RECTS.map((r) => r.id === "dai-lo-1" ? { ...r, x1: D32_EAST_ROAD_END_X } : r), AUTHORED_ROAD_TAIL].map(rectPoly);
  // The native street now owns this east-side frontage, including its new asphalt and curb.
  // Do not layer a second street or raised sidewalk over it. Pasteur starts past this reservation.
  if(city.lttSouthSetback && !options.authoredBounds) {
    const frontage=rectPoly({x0:0,x1:12.5,z0:LTT_SOUTH_FRONTAGE.taperStartZ,z1:LTT_SOUTH_FRONTAGE.endZ});
    authored.push(frontage);
    d32Authored.push(frontage);
  }
  // This surveyed handoff deliberately opens the two authored sidewalk mouths.
  // It still clips against real building/fixture solids and water; other streets
  // must not punch through authored reservations.
  // The generated avenue envelope is centered on x=0, but the surveyed
  // Lý Thái Tổ carriageway is entirely west of x=0 here. The eastern fringe
  // is raised pavement and existing shop lots, not a second vehicle road.
  const northBypass=hasLttLandmarkBypass(city);
  const lttNativeEastFringe = (options.coreAttached||northBypass) && !options.authoredBounds
    ? rectPoly({ x0: 7, x1: 14, z0: northBypass?-312:DISTRICT_START, z1: 48 }) : undefined;
  const lttAuthored = lttNativeEastFringe ? [...authored, lttNativeEastFringe] : authored;
  const riversideWestAuthored = options.authoredBounds ? authored
    : [...REAL_WORLD_RECTS.map(r=>(r.id==="ly-thai-to" || r.id==="riverside")
      ? {...r,x0:-12.8}:r),AUTHORED_ROAD_TAIL].map(rectPoly);
  const authoredFor = (s: Segment) => s.street.id === THD_LINK_ID ? []
    : s.street.id===LTT_SOUTH_LINK ? riversideWestAuthored
    : s.street.id === D32_EAST_LINK_ID ? d32Authored : s.street.id === "st-x-0" ? lttAuthored : authored;
  const blockers = (options.protectedSolids ?? []).map(rectPoly);
  const water = city.water.map(rectPoly);
  const core = options.coreAttached && city.core.streetId
    ? rectPoly({ ...city.core, z0: city.core.z - 5, z1: city.core.z + 5 })
    : null;
  const tiles = new Map<string, SurfaceTile>();
  const reservations = new Map<string, Polygon[]>();
  const blockersFor = (s: Segment) => [
    ...authoredFor(s), ...blockers, ...(s.street.klass === "bridge" ? [] : water),
    ...(core && s.street.id === city.core.streetId ? [core] : []),
  ];
  const forCells = (p: Polygon, fn: (part: Polygon, tile: SurfaceTile, id: string) => void) => {
    const r = bounds(p);
    for (let x = cell(r.x0); x <= cell(r.x1); x += 1) {
      for (let z = cell(r.z0); z <= cell(r.z1); z += 1) {
        const part = intersection(p, rectPoly({ x0: x * CELL, x1: (x + 1) * CELL, z0: z * CELL, z1: (z + 1) * CELL }));
        if (!valid(part)) continue;
        const id = key(x, z);
        let tile = tiles.get(id);
        if (!tile) { tile = { asphalt: [], sidewalk: [] }; tiles.set(id, tile); }
        fn(part, tile, id);
      }
    }
  };
  const reserve = (p: Polygon) => forCells(p, (part, _tile, id) => {
    const list = reservations.get(id) ?? [];
    list.push(part);
    reservations.set(id, list);
  });
  const cover = (p: Polygon, type: keyof SurfaceTile, cuts: Polygon[]) =>
    forCells(p, (part, tile) => {
      const partBounds = bounds(part);
      let out: Polygon[] | undefined;
      // Pieces can only shrink. A non-overlapping cutter can be skipped before
      // allocating pieces, while preserving the original clipping order.
      const apply = (obstacles: Polygon[]) => {
        for(const cutter of obstacles) {
          if(!boundsOverlap(partBounds,bounds(cutter)))continue;
          out = out ? out.flatMap(v=>difference(v,cutter)) : difference(part,cutter);
          if(!out.length)break;
        }
      };
      apply(cuts);
      if(out?.length!==0)apply(tile.asphalt);
      if(type==="sidewalk"&&out?.length!==0)apply(tile.sidewalk);
      if(out)tile[type].push(...out); else tile[type].push(part);
    });

  for (const street of city.streets) {
    let previous: Segment | undefined;
    const half = street.widthM / 2;
    for (let i = 1; i < street.points.length; i += 1) {
      const a = street.points[i - 1], b = street.points[i];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const length = Math.hypot(dx, dz);
      if (length < 0.01) continue;
      const s = { street, a, b, ux: dx / length, uz: dz / length, length };
      segments.push(s);
      const road = strip(s, -half, half);
      reserve(road);
      if(!street.pedestrianOnly)cover(road, "asphalt", blockersFor(s));
      // Connect the outside shoulders at a bend using their actual endpoints.
      if (previous) {
        for (const side of [-1, 1]) {
          const bend = ccw([a, at(previous, previous.length, half * side), at(s, 0, half * side)]);
          if (valid(bend)) {
            reserve(bend);
            if(!street.pedestrianOnly)cover(bend, "asphalt", blockersFor(s));
          }
        }
      }
      previous = s;
    }
  }
  // At a two-leg bend the pair of centerline strips can omit the outside shoulder.
  // Close that wedge with the same non-overlap compositor, not an overlay mesh.
  // Authored junctions keep their existing surfaces.
  const footwayIds=new Set(city.streets.filter(s=>s.pedestrianOnly).map(s=>s.id));
  for(const junction of city.urbanRoadPlan?.junctions??[]){
    const motorArms=junction.arms.filter(a=>!footwayIds.has(a.streetId));
    if(motorArms.length!==2)continue;
    const [x,z]=junction.at,[a,b]=motorArms;
    if(a.x*b.x+a.z*b.z<-.92||authored.some(p=>contains(p,[x,z])))continue;
    const r=junction.radius;
    const shoulder:Polygon=Array.from({length:12},(_,i)=>{
      const angle=i*Math.PI/6;return [x+Math.cos(angle)*r,z+Math.sin(angle)*r];
    });
    reserve(shoulder);
    cover(shoulder,"asphalt",[...authored,...blockers,...water]);
  }
  // Reserve the driveway mouth from the sidewalk/kerb pass, not the public asphalt.
  const driveApron = city.apartmentClearance && rectPoly(residenceGateApron(city.apartmentClearance.parcel));
  for (const [index,s] of segments.entries()) {
    const half = s.street.widthM / 2;
    const walk = sidewalkWidthOf(s.street);
    const cuts = driveApron ? [...blockersFor(s), driveApron] : blockersFor(s);
    if(s.street.pedestrianOnly){
      // All drivable strips are already placed; never tile over a lane at the landing.
      cover(strip(s,-half,half),"sidewalk",cuts);
      const prev=segments[index-1];
      if(prev?.street===s.street)for(const edge of [-1,1]){
        const bend=ccw([s.a,at(prev,prev.length,half*edge),at(s,0,half*edge)]);
        if(valid(bend))cover(bend,"sidewalk",cuts);
      }
      continue;
    }
    cover(strip(s, -half - walk, -half), "sidewalk", cuts);
    cover(strip(s, half, half + walk), "sidewalk", cuts);
    const before=segments[index-1];
    if((isBuiThiXuanBank(s.street)||s.street.id===BEN_SONG_CONNECTOR_ID)&&before?.street===s.street){
      for(const side of [-1,1]){
        const p=ccw([
          at(before,before.length,side*half),at(before,before.length,side*(half+walk)),
          at(s,0,side*(half+walk)),at(s,0,side*half),
        ]);
        if(valid(p)){reserve(p);cover(p,"sidewalk",cuts);}
      }
    }
    // Cap deliberate ends using the same compositing owner as the two side strips.
    for(const end of ["start","end"] as const){
      const tail=end==="end";
      const surveyedWest = tail && s.street.id===THD_OLD_STREET_ID && Math.abs(s.b[0]-THD_WEST_END_X)<.001;
      const endpoint = tail ? s.b===s.street.points.at(-1) : s.a===s.street.points[0];
      if(!endpoint || !surveyedWest && !s.street.pavedTermini?.includes(end))continue;
      const inner = tail ? s.length+CITY_STREET_SURFACE_CAP_M : -CITY_STREET_SURFACE_CAP_M;
      const outer = tail ? s.length+walk : -walk;
      const cap=ccw([at(s,inner,-half-walk),at(s,outer,-half-walk),at(s,outer,half+walk),at(s,inner,half+walk)]);
      reserve(cap);
      cover(cap,"sidewalk",cuts);
    }
  }
  if (city.lttSouthSetback && options.coreAttached && city.buildings?.length && !options.authoredBounds) {
    const pad=PASTEUR_CORNER_WALK;
    const actualSolids=city.buildings.filter(b=>!b.walkable&&b.x0<pad.x1&&b.x1>pad.x0&&b.z0<pad.z1&&b.z1>pad.z0).map(rectPoly);
    cover(rectPoly(pad),"sidewalk",[...authored,...blockers,...water,...actualSolids]);
  }
  for (const corner of options.cornerPads ?? []) {
    cover(rectPoly(corner), "sidewalk", [...authored, ...blockers, ...water, ...(driveApron ? [driveApron] : [])]);
  }
  const onSurface = (x: number, z: number, type: keyof SurfaceTile = "asphalt") => {
    const p = point(x, z);
    for (let ix = cell(x - EPS); ix <= cell(x + EPS); ix += 1) {
      for (let iz = cell(z - EPS); iz <= cell(z + EPS); iz += 1) {
        if (tiles.get(key(ix, iz))?.[type].some((polygon) => contains(polygon, p))) return true;
      }
    }
    return false;
  };
  const onSidewalkFootprint = (r: CityRect) => [
    [r.x0, r.z0], [r.x0, r.z1], [r.x1, r.z0], [r.x1, r.z1],
    [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2],
  ].every(([x, z]) => onSurface(x, z, "sidewalk"));
  const intersectsReservation = (rect: CityRect) => {
    const p = rectPoly(rect);
    for (let x = cell(rect.x0); x <= cell(rect.x1); x += 1) {
      for (let z = cell(rect.z0); z <= cell(rect.z1); z += 1) {
        if (reservations.get(key(x, z))?.some((road) => valid(intersection(p, road)))) return true;
      }
    }
    return false;
  };
  // Park reservations can be authored before a street is extended. Cut their visible
  // turf and footpaths against the final, rendered polygons rather than trusting lot order.
  const clipGroundPolygon = (points: SurfacePoint[]): Array<SurfacePoint[]> => {
    if (!valid(points)) return [];
    const raw = ccw(points);
    const r = bounds(raw);
    const result: Polygon[] = [];
    for (let x=cell(r.x0);x<=cell(r.x1);x++) {
      for (let z=cell(r.z0);z<=cell(r.z1);z++) {
        const local = intersection(raw,rectPoly({x0:x*CELL,x1:(x+1)*CELL,z0:z*CELL,z1:(z+1)*CELL}));
        if (!valid(local)) continue;
        const tile=tiles.get(key(x,z));
        const paved=tile ? [...tile.asphalt,...tile.sidewalk] : [];
        result.push(...paved.reduce((pieces,cut)=>pieces.flatMap(p=>difference(p,cut)),[local]));
      }
    }
    return result;
  };
  const clipGroundOverlay = (r: CityRect) => clipGroundPolygon(rectPoly(r));
  return {
    tiles, reservations, segments, onSurface, onSidewalkFootprint, intersectsReservation, clipGroundOverlay, clipGroundPolygon,
    audit() {
      const missing: Sample[] = [];
      const blocked: Sample[] = [];
      let samples = 0;
      for (const s of segments) {
        const count = Math.ceil(s.length / 3);
        for (let i = 0; i <= count; i += 1) {
          for (const side of [-0.44, -0.25, 0, 0.25, 0.44]) {
            const p = at(s, (s.length * i) / count, side * s.street.widthM);
            if (authoredFor(s).some((r) => contains(r, p)) || (core && s.street.id === city.core.streetId && contains(core, p))) continue;
            if (s.street.klass !== "bridge" && water.some((r) => contains(r, p))) continue;
            samples += 1;
            const sample = { streetId: s.street.id, x: p[0], z: p[1] };
            if (blockers.some((r) => contains(r, p))) blocked.push(sample);
            else if (!onSurface(p[0], p[1]) && !(s.street.pedestrianOnly && onSurface(p[0],p[1],"sidewalk"))) missing.push(sample);
          }
        }
      }
      return { samples, missing, blocked };
    },
  };
}

export type CitySurface = ReturnType<typeof buildCitySurface>;
