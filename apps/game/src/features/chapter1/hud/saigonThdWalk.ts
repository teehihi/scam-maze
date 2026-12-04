import type { CityRect, CityStreet } from "../../citymap/cityGen";
import type { CitySurface } from "../../citymap/citySurface";
import { THD_LINK_ID, THD_LINK_X0, THD_LINK_X1, THD_LINK_WALK, THD_LINK_Z } from "../../testbus/openworld/world/tranHungDaoLink";
import type { NavPoint, WalkingSurvey } from "./saigonRoutePlanner";

const northZ = THD_LINK_Z - 4.55;
const westX = THD_LINK_X0 + .6;
const eastX = THD_LINK_X1 - .6;
const points = [
  {x:-3.2,z:THD_LINK_Z}, {x:westX,z:THD_LINK_Z}, {x:westX,z:northZ},
  {x:eastX,z:northZ}, {x:eastX,z:THD_LINK_Z}, {x:53,z:THD_LINK_Z},
] as const;

const contains = (r: CityRect, p: NavPoint, pad = 0) =>
  p.x >= r.x0-pad && p.x <= r.x1+pad && p.z >= r.z0-pad && p.z <= r.z1+pad;

/**
 * A measured pedestrian route through the native Lý Thái Tổ / Hải Triều mouths.
 * The western capped branch is deliberately not connected. Do not enable this
 * until both native mouths and the generated north sidewalk are present.
 */
export function createSaigonThdWalk(
  streets: readonly CityStreet[],
  onSurface: CitySurface["onSurface"] | undefined,
  nativeMouths: boolean,
  blockers: readonly CityRect[],
  water: readonly CityRect[],
): WalkingSurvey | undefined {
  if (!nativeMouths || !onSurface || !streets.some(street => street.id === THD_LINK_ID)) return undefined;
  const local = {x0:-6,x1:56,z0:THD_LINK_Z-16,z1:THD_LINK_Z+16};
  const obstacles = [...blockers, ...water].filter(r =>
    r.x1 >= local.x0 && r.x0 <= local.x1 && r.z1 >= local.z0 && r.z0 <= local.z1);
  const tiles = Math.ceil((eastX-westX)/.2);
  for (let i=0; i<=tiles; i++) {
    const x=westX+(eastX-westX)*i/tiles;
    if (!onSurface(x,northZ,"sidewalk")) return undefined;
  }
  for (const [i, a] of points.slice(0,-1).entries()) {
    const b=points[i+1];
    if (obstacles.some(r=>r.x0<Math.max(a.x,b.x)+.26 && r.x1>Math.min(a.x,b.x)-.26 &&
      r.z0<Math.max(a.z,b.z)+.26 && r.z1>Math.min(a.z,b.z)-.26)) return undefined;
  }
  return {
    id:"thd-north-sidewalk",
    points,
    anchorEdgeIds:["LTT_N_NB","HT_N_SB"],
    blocksPoint:p=>contains(local,p) && obstacles.some(r=>contains(r,p)),
    canSnap:(p,q,segment)=>{
      if (segment !== 2 || Math.hypot(p.x-q.x,p.z-q.z)>THD_LINK_WALK) return false;
      return [0,.25,.5,.75,1].every(t=>{
        const sample={x:p.x+(q.x-p.x)*t,z:p.z+(q.z-p.z)*t};
        return onSurface(sample.x,sample.z,"sidewalk") && !obstacles.some(r=>contains(r,sample,.26));
      });
    },
  };
}
