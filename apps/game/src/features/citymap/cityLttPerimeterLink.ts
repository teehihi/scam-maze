import type { City, CityProp, CityRect, CityStreet } from "./cityGen";
import type { CitySurface } from "./citySurface";
import { CITY_AVENUE_WIDTH, CITY_STREET_SURFACE_CAP_M, sidewalkWidthOf } from "./roadSpec";

export const LTT_PERIMETER_STREET_ID = "st-x-0";
export const SOUTH_PERIMETER_STREET_ID = "st-z-320";
const ORIGINAL_END = 300;
const X = 0;
const Z = 320;
const EPS = .001;

type Layout = Pick<City, "streets" | "frame">;
const overlaps = (a: CityRect,b: CityRect) =>
  Math.min(a.x1,b.x1)-Math.max(a.x0,b.x0)>EPS && Math.min(a.z1,b.z1)-Math.max(a.z0,b.z0)>EPS;

function survey({streets,frame}: Layout, end: number) {
  const source=streets.find(s=>s.id===LTT_PERIMETER_STREET_ID);
  const ring=streets.find(s=>s.id===SOUTH_PERIMETER_STREET_ID);
  if(!source || !ring || frame.z1!==Z || [source,ring].some(s=>
    s.points.length!==2 || s.klass!=="avenue" || Math.abs(s.widthM-CITY_AVENUE_WIDTH)>EPS)) return;
  const [[sx,sz],[ex,ez]]=source.points;
  const [[rx,rz],[qx,qz]]=ring.points;
  if(sx!==X || ex!==X || sz>=ORIGINAL_END || ez!==end || rz!==Z || qz!==Z || rx>=X-30 || qx<=X+30) return;
  return {source,ring};
}

/** Complete only the surveyed dry termination. The late pass never re-seeds or moves any lot. */
export function planLttPerimeterLink(input: Layout & {
  blockers: readonly CityRect[];
  props: CityProp[];
  propBounds:(p:CityProp)=>CityRect;
}) {
  const verified=survey(input,ORIGINAL_END);
  if(!verified)return;
  const {source,ring}=verified;
  const half=source.widthM/2+sidewalkWidthOf(source);
  const extension={x0:X-half,x1:X+half,z0:ORIGINAL_END-CITY_STREET_SURFACE_CAP_M,z1:Z+CITY_STREET_SURFACE_CAP_M};
  const ringHalf=ring.widthM/2+sidewalkWidthOf(ring);
  // Reserve the junction/landing as well as the new 20 m centerline interval.
  const corner={x0:X-half-1.6,x1:X+half+1.6,z0:Z-ringHalf,z1:Z+ringHalf};
  if(input.blockers.some(r=>overlaps(r,extension)||overlaps(r,corner)))return;
  const updated:CityStreet={...source,points:[source.points[0],[X,Z]]};
  return {
    streets:input.streets.map(s=>s===source?updated:s),
    props:input.props.filter(p=>!overlaps(input.propBounds(p),extension)),
  };
}

/** The existing perimeter's outside carriageway is not new terrain. Allow only its
 * actual dry asphalt/sidewalk instead of expanding the whole rectangular city. */
export function lttPerimeterPavementBounds(city:Layout): CityRect|undefined {
  const active=survey(city,Z);
  if(!active)return;
  const {ring}=active;
  return {
    x0:ring.points[0][0],x1:ring.points[1][0],z0:Z,z1:Z+ring.widthM/2+sidewalkWidthOf(ring),
  };
}

export function canFinishLttAtPerimeter(city:Layout,street:CityStreet,highZ:number) {
  return street.id===LTT_PERIMETER_STREET_ID && highZ===Z && !!survey(city,Z);
}

export function makeLttPerimeterBoundary(
  city:Layout&Pick<City,"water">, surface:Pick<CitySurface,"onSurface">,
): ((x:number,z:number)=>boolean)|undefined {
  const band=lttPerimeterPavementBounds(city);
  if(!band)return;
  return (x,z)=>x>=band.x0 && x<=band.x1 && z>band.z0 && z<=band.z1 &&
    !city.water.some(r=>x>=r.x0&&x<=r.x1&&z>=r.z0&&z<=r.z1) &&
    (surface.onSurface(x,z) || surface.onSurface(x,z,"sidewalk"));
}
