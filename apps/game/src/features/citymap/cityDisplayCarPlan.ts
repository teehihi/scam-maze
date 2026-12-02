import type { BenchSeat } from "../testbus/openworld/simulation/benchSeats";
import { SEATED_EYE_ABOVE_SEAT } from "../testbus/openworld/simulation/benchSeats";
import type { CityRect } from "./cityGen";

/** Calibrated in metres from the existing UEH and Huế cockpits after centering on the tire contact plane. */
export const DISPLAY_MODELS = {
  lexus: { name: "Lexus GX 550", width: 2.128, length: 4.95, eye: [.401, 1.467, -.102] },
  merc: { name: "Mercedes-AMG A45 S", width: 2.012, length: 4.446, eye: [.355, 1.134, -.259] },
} as const;
export type DisplayModel = keyof typeof DISPLAY_MODELS;
export interface DisplayCarSpot {
  id: string;
  model: DisplayModel;
  x: number;
  z: number;
  /** Model nose points along its +Z. */
  yaw: number;
}

export const GARAGE_DISPLAY_CARS: readonly DisplayCarSpot[] = [
  { id: "b1-lexus", model: "lexus", x: 144.05, z: 100.60, yaw: Math.PI / 2 },
  { id: "b1-merc", model: "merc", x: 165.25, z: 107.89, yaw: -Math.PI / 2 },
];

export const SHOWROOM_DISPLAY_CARS: readonly DisplayCarSpot[] = [
  { id: "vinfast-lexus", model: "lexus", x: 163.0, z: -46.85, yaw: Math.PI },
  { id: "vinfast-merc", model: "merc", x: 167.5, z: -46.63, yaw: Math.PI },
];

export function displayCarFootprint(spot: DisplayCarSpot): CityRect {
  const { width, length } = DISPLAY_MODELS[spot.model];
  const s = Math.abs(Math.sin(spot.yaw)), c = Math.abs(Math.cos(spot.yaw));
  const hx = (width * c + length * s) / 2;
  const hz = (length * c + width * s) / 2;
  return { x0: spot.x - hx, x1: spot.x + hx, z0: spot.z - hz, z1: spot.z + hz };
}

export function displayCarSeat(spot: DisplayCarSpot, floorY: number): BenchSeat {
  const model = DISPLAY_MODELS[spot.model];
  const { eye, width } = model;
  const s = Math.sin(spot.yaw), c = Math.cos(spot.yaw);
  const side = width / 2 + .57;
  return {
    id: spot.id,
    x: spot.x + eye[0] * c + eye[2] * s,
    top: floorY + eye[1] - SEATED_EYE_ABOVE_SEAT,
    z: spot.z - eye[0] * s + eye[2] * c,
    pose: {
      yaw: spot.yaw - Math.PI,
      standX: spot.x + side * c + eye[2] * s,
      standZ: spot.z - side * s + eye[2] * c,
    },
    vehicleName: model.name,
  };
}

export function nearDisplayCarDoor(seat: BenchSeat, floorY: number, x: number, y: number, z: number) {
  if (!seat.pose || Math.abs(y - floorY) > .29) return Infinity;
  return Math.hypot(x - seat.pose.standX, z - seat.pose.standZ);
}
