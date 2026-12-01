import type { CityRect } from "./cityGen";
import { isIn } from "./cityResidencePlan";

const r=(x0:number,x1:number,z0:number,z1:number):CityRect=>({x0,x1,z0,z1});
export const RESIDENCE_POOL = {
  deck: r(226,248.5,35.5,81.5),
  main: r(230.4,242.4,42.15,67.35),
  kids: r(233.85,242.4,68.15,75.65),
};
export const RESIDENCE_GARAGE = {
  box:r(140.6,169.1,83.2,118.45),
  ramp:r(146,154,118.15,137.6),
  y:-2.75,
  grade:.16,
};
export const RESIDENCE_DRIVEWAY = {
  gateLink: r(190.9,197.6,15.1708,26.7),
  garageLink: r(146,154,137.58,143.3),
};
export const RESIDENCE_GARAGE_FIXTURES = [
  r(140.6,141.12,83.2,118.45), r(168.58,169.1,83.2,118.45),
  r(140.6,169.1,83.2,83.72),
  r(140.6,146.02,118.02,118.45), r(153.98,169.1,118.02,118.45),
  ...[91.9,103.2,113.6].flatMap(z=>[r(145.22,145.82,z-.40,z+.40),r(160.01,160.61,z-.40,z+.40)]),
];
export const RESIDENCE_GARAGE_CARS = [[143.4,86.5],[143.4,94.9],[143.4,110.5],
  [164.35,89.1],[164.35,104.5],[164.35,115.1]] as const;
const parkedCars=RESIDENCE_GARAGE_CARS.map(([x,z])=>r(x-2.04,x+2.04,z-.90,z+.90));
const RAMP_WALLS=[r(145.60,146.00,118.15,137.6),r(154.00,154.40,118.15,137.6)];
export const RESIDENCE_POOL_SOLIDS = [
  RESIDENCE_POOL.main, RESIDENCE_POOL.kids,
  r(234.76,239.44,40.68,41.06),
];

export const garageRampY=(z:number)=>{
  const {ramp,grade,y}=RESIDENCE_GARAGE;
  const t=Math.max(0, Math.min(1, (z-ramp.z0)/(ramp.z1-ramp.z0)));
  // Short eased joins avoid a sudden velocity / vertical discontinuity at either end.
  const eased=t<.08?t*t/.16:t>.92?1-(1-t)*(1-t)/.16:(t-.04)/.92;
  // Blend a linear center to the ramps at .08 and .92 continuously.
  const u=t<.08?eased/.92:t>.92?1-(1-eased)/.92:eased;
  return y+(grade-y)*u;
};

export function garageFloorAt(x:number,z:number,y:number) {
  const {ramp,box}=RESIDENCE_GARAGE;
  if(isIn(ramp,x,z)) return garageRampY(z);
  if(y<-.18 && isIn(box,x,z)) return RESIDENCE_GARAGE.y;
  return undefined;
}

export function garageCollision(x:number,z:number,feet:{x:number;z:number;y:number},radius=.26){
  const {ramp,box}=RESIDENCE_GARAGE;
  const inRamp=isIn(ramp,feet.x,feet.z);
  const inGarage=feet.y<-.18&&isIn(box,feet.x,feet.z,radius);
  const nearRamp=isIn(ramp,x,z,radius+.37)||isIn(ramp,feet.x,feet.z,radius+.37);
  if(!inGarage&&!inRamp&&!nearRamp) return undefined;
  const allow=(a:number,b:number)=>{
    if(RAMP_WALLS.some(w=>isIn(w,a,b,radius))) return false;
    if(inGarage || inRamp&&feet.y<-.18) {
      if(isIn(ramp,a,b) || (b>=ramp.z1 && b<ramp.z1+1 && garageRampY(feet.z)>-.28)) return true;
      return isIn(box,a,b,-radius*.35)
        && !RESIDENCE_GARAGE_FIXTURES.some(w=>isIn(w,a,b,radius))
        && !parkedCars.some(w=>isIn(w,a,b,radius));
    }
    // At grade the opening can only be entered from the high end, not over the deep ledge.
    if(isIn(ramp,a,b,radius) && !inRamp && feet.z<ramp.z1-radius) return false;
    return true;
  };
  const nx=allow(x,feet.z)?x:feet.x,nz=allow(nx,z)?z:feet.z;
  return {x:nx,z:nz};
}

export function garageCheckpoint(x:number,y:number,z:number){
  const expected=garageFloorAt(x,z,y);
  if(expected===undefined) return undefined;
  if(Math.abs(y-expected)>.24) return false;
  if(RESIDENCE_GARAGE_FIXTURES.some(w=>isIn(w,x,z,.26))||RAMP_WALLS.some(w=>isIn(w,x,z,.26))
     ||parkedCars.some(w=>isIn(w,x,z,.26)))return false;
  return true;
}
