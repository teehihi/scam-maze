import { displayCarFootprint, GARAGE_DISPLAY_CARS } from "./cityDisplayCarPlan";
import type { CityRect } from "./cityGen";
import { RESIDENCE_PUBLIC_SETBACK } from "./cityApartmentClearance";
import { growPoolOutline, poolBankSolidStrips, poolEntryBank, sculptPool } from "./cityResidencePoolShape";
import { GATE, isIn } from "./cityResidencePlan";

const r=(x0:number,x1:number,z0:number,z1:number):CityRect=>({x0,x1,z0,z1});
const resortBasin=sculptPool([230.35,43.35],[
  [[231.00,42.15],[233.80,41.77],[236.40,41.88]],
  [[239.88,41.85],[242.43,43.80],[242.62,47.15]],
  [[242.83,54.90],[241.98,60.25],[242.48,67.20]],
  [[243.00,72.85],[242.15,75.50],[239.58,75.79]],
  [[237.12,76.09],[231.63,75.17],[230.76,73.40]],
  [[229.70,71.25],[229.57,68.04],[229.83,64.72]],
  [[230.14,61.85],[229.66,59.13],[229.70,56.77]],
  [[229.58,54.96],[230.30,53.89],[230.36,52.55]],
  [[230.44,51.07],[229.21,49.26],[229.29,47.58]],
  [[229.20,45.72],[229.46,44.40],[230.35,43.35]],
]);

// The pale shallow bay follows the western bank. A continuous swimming lane
// runs east of it; there is no public walkway between the two depths.
const sunShelf=sculptPool([230.48,65.84],[
  [[230.84,63.64],[232.54,63.52],[234.12,64.67]],
  [[236.17,65.63],[236.85,67.33],[236.42,69.26]],
  [[236.13,71.71],[234.73,73.49],[233.27,73.54]],
  [[231.53,73.56],[230.71,71.69],[230.52,69.58]],
  [[230.36,68.43],[230.29,67.06],[230.48,65.84]],
]);
export const RESIDENCE_POOL_SURFACE_Y=.335;
export const RESIDENCE_POOL_ENTRY={
  z:67.34,halfWidth:.91,bow:.14,
  treads:[{edge:.035,y:.359},{edge:.40,y:.309},{edge:.76,y:.253},{edge:1.12,y:.197}],
} as const;
export const RESIDENCE_POOL = {
  deck:r(226,248.5,35.5,81.5),
  main:poolEntryBank(resortBasin,sunShelf,RESIDENCE_POOL_ENTRY.z),
  kids:sunShelf,
};
export const RESIDENCE_POOL_ISLANDS = [
  {x:232.35,z:48.85,radius:1.66,soilY:.585,copingY:.659,yaw:.40,scale:1.00},
  {x:233.10,z:57.23,radius:1.54,soilY:.585,copingY:.659,yaw:-.97,scale:.88},
] as const;
/** Grounded inside the children’s shelf; each jet lands on its own wet apron. */
export const RESIDENCE_POOL_BUBBLERS = [
  {x:233.18,z:65.90,dx:.32,dz:.34,height:.41},
  {x:233.82,z:70.40,dx:.43,dz:-.27,height:.34},
] as const;
/** Three low aerators along the east bank, away from the children's shelf and swim lane. */
export const RESIDENCE_POOL_MAIN_AERATORS = [
  {x:241.25,z:49.15},
  {x:241.30,z:50.33},
  {x:241.26,z:51.51},
] as const;
export const RESIDENCE_GARAGE = {
  box:r(140.6,169.1,83.2,118.45),
  ramp:r(146,154,118.15,137.6),
  y:-2.75,
  grade:.16,
};
export const RESIDENCE_DRIVEWAY = {
  parkEdge: 175.85,
  gateEdge: GATE.x + GATE.halfWidth,
  north: [24, 30],
  south: [138, 144],
} as const;

export function residenceGateApron(parcel:CityRect):CityRect {
  return r(GATE.x-GATE.halfWidth, GATE.x+GATE.halfWidth, parcel.z0-RESIDENCE_PUBLIC_SETBACK, parcel.z0);
}
export function planResidenceDriveway(parcel:CityRect) {
  const west = parcel.x0 + 1.90; // inside the fence and west of the A podium
  const { parkEdge, gateEdge, north, south } = RESIDENCE_DRIVEWAY;
  const ramp = RESIDENCE_GARAGE.ramp;
  // A continuous two-lane loop on the west side of the park. The old east
  // leg actually crossed tower B; it is a pedestrian frontage, not a road.
  return {
    gate: r(GATE.x - GATE.halfWidth, gateEdge, parcel.z0, north[1]),
    north: r(west, gateEdge, ...north),
    west: r(west, west + 5.6, north[0], south[1]),
    park: r(parkEdge - 6, parkEdge, north[0], south[1]),
    south: r(west, parkEdge, ...south),
    garage: r(ramp.x0, ramp.x1, ramp.z1, south[1]),
  };
}
export function residenceDriveFootprints(parcel:CityRect):CityRect[] {
  return [...Object.values(planResidenceDriveway(parcel)),residenceGateApron(parcel)];
}

export const RESIDENCE_GARAGE_FIXTURES = [
  r(140.6,141.12,83.2,118.45), r(168.58,169.1,83.2,118.45),
  r(140.6,169.1,83.2,83.72),
  r(140.6,146.02,118.02,118.45), r(153.98,169.1,118.02,118.45),
  ...[91.9,103.2,113.6].flatMap(z=>[r(145.22,145.82,z-.40,z+.40),r(160.01,160.61,z-.40,z+.40)]),
];
export const RESIDENCE_GARAGE_CARS = [[143.4,86.5],[143.4,94.9],[143.4,110.5],
  [164.35,89.1],[164.35,104.5],[164.35,115.1]] as const;
const parkedCars=[...RESIDENCE_GARAGE_CARS.map(([x,z])=>r(x-2.04,x+2.04,z-.90,z+.90)), ...GARAGE_DISPLAY_CARS.map(displayCarFootprint)];
const RAMP_WALLS=[r(145.60,146.00,118.15,137.6),r(154.00,154.40,118.15,137.6)];
export const RESIDENCE_POOL_SOLIDS = [
  ...poolBankSolidStrips(growPoolOutline(RESIDENCE_POOL.main,.24)),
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
