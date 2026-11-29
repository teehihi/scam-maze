import type { City, CityRect } from "./cityGen";
import type { CitySurface } from "./citySurface";
import { rectHitsRealWorld } from "./realWorldFootprint";

export const VINFAST_LOT = { x0: 159.63, x1: 176.16, z0: -65.27, z1: -43.18 } as const;
export const VINFAST_BUILDING = { x0: 159.94, x1: 175.81, z0: -63.55, z1: -43.85 } as const;
export const VINFAST_X = (VINFAST_BUILDING.x0 + VINFAST_BUILDING.x1) / 2;
export const VINFAST_DOOR_WIDTH = 3.26;
export const VINFAST_FLOOR_Y = .158;

export const VINFAST_CARS = [
  { model:"vf5", x:162.35, z:-58.61, yaw:Math.PI+.16 },
  { model:"vf3-red", x:172.39, z:-59.12, yaw:Math.PI-.16 },
  { model:"vf3-white", x:162.53, z:-51.23, yaw:Math.PI-.16 },
  { model:"vf5", x:172.26, z:-51.66, yaw:Math.PI+.16 },
] as const;

export function overlapsVinfastLot(b: CityRect) {
  const r = VINFAST_LOT;
  return r.x0 < b.x1 && r.x1 > b.x0 && r.z0 < b.z1 && r.z1 > b.z0;
}

export function insideVinfastLot(x: number, z: number) {
  const r = VINFAST_LOT;
  return x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;
}

export function vinfastLotClear(city: Pick<City, "buildings" | "water" | "core">,
  surface: Pick<CitySurface,"clipGroundOverlay"|"intersectsReservation">, protectedSolids: readonly CityRect[]) {
  const r = VINFAST_LOT;
  if (rectHitsRealWorld(r,0) || overlapsVinfastLot(city.core) ||
    city.buildings.some(b => !b.walkable && overlapsVinfastLot(b)) || city.water.some(overlapsVinfastLot) ||
    protectedSolids.some(overlapsVinfastLot) || surface.intersectsReservation(r)) return false;
  const covered = surface.clipGroundOverlay(r).reduce((sum, p) => sum + Math.abs(p.reduce((area,[x,z],i) => {
    const [nx,nz] = p[(i+1)%p.length];
    return area+x*nz-z*nx;
  },0))*.5,0);
  return covered >= (r.x1-r.x0)*(r.z1-r.z0)-.01;
}

export function vinfastWallColliders(): CityRect[] {
  const {x0,x1,z0,z1} = VINFAST_BUILDING;
  const door = VINFAST_DOOR_WIDTH/2, thick = .20;
  return [
    {x0,x1:x0+thick,z0,z1},
    {x0:x1-thick,x1,z0,z1},
    {x0,x1,z0:z1-thick,z1},
    {x0,x1:VINFAST_X-door,z0:z0-.06,z1:z0+thick},
    {x0:VINFAST_X+door,x1,z0:z0-.06,z1:z0+thick},
  ];
}
