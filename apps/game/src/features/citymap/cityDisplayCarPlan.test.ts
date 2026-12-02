import { describe, expect, it } from "vitest";
import { benchStandPosition, seatedFeetY } from "../testbus/openworld/simulation/benchSeats";
import { DISPLAY_MODELS, displayCarFootprint, displayCarSeat, GARAGE_DISPLAY_CARS, nearDisplayCarDoor, SHOWROOM_DISPLAY_CARS } from "./cityDisplayCarPlan";
import { garageCheckpoint, garageCollision, RESIDENCE_GARAGE } from "./cityResidenceAmenitiesPlan";
import { VEHICLES } from "./cityShowroom";
import { VINFAST_BUILDING, VINFAST_CARS, VINFAST_FLOOR_Y, VINFAST_X, vinfastWallColliders } from "./vinfastShowroomSite";
import type { CityRect } from "./cityGen";

function overlaps(a: CityRect, b: CityRect) {
  return a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
}

describe("parked Lexus and Mercedes exhibits in playable Saigon", () => {
  it("fits both garage exhibits off the ramp, with collision and walkable exits", () => {
    const { y, ramp } = RESIDENCE_GARAGE;
    for (const spot of GARAGE_DISPLAY_CARS) {
      expect(overlaps(displayCarFootprint(spot), ramp)).toBe(false);
      const exit = benchStandPosition(displayCarSeat(spot, y));
      expect(garageCheckpoint(exit.x, y, exit.z)).toBe(true);
      expect(garageCheckpoint(spot.x, y, spot.z)).toBe(false);
      expect(garageCollision(spot.x, spot.z, { ...exit, y })).not.toEqual({ x: spot.x, z: spot.z });
    }
  });

  it("preserves the showroom's existing cars, walls, reception and door-to-display aisle", () => {
    const originals = VINFAST_CARS.map(({model, x, z, yaw}) => {
      const { width, length } = VEHICLES[model];
      const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw));
      const dx = (width * c + length * s) / 2, dz = (width * s + length * c) / 2;
      return { x0: x - dx, x1: x + dx, z0: z - dz, z1: z + dz };
    });
    const deskX = VINFAST_BUILDING.x1 - 3.16, deskZ = VINFAST_BUILDING.z1 - 2.30;
    const desk = { x0: deskX - 1.77, x1: deskX + 1.77, z0: deskZ - .48, z1: deskZ + .48 };
    const aisle = { x0: VINFAST_X - 1.5, x1: VINFAST_X + 1.5, z0: VINFAST_BUILDING.z0, z1: -49.2 };
    for (const spot of SHOWROOM_DISPLAY_CARS) {
      const body = displayCarFootprint(spot);
      const { x, z } = benchStandPosition(displayCarSeat(spot, VINFAST_FLOOR_Y));
      const stand = { x0: x - .26, x1: x + .26, z0: z - .26, z1: z + .26 };
      for (const blocked of [...originals, ...vinfastWallColliders(), desk]) {
        expect(overlaps(body, blocked)).toBe(false);
        expect(overlaps(stand, blocked)).toBe(false);
      }
      expect(overlaps(body, aisle)).toBe(false);
    }
  });

  it("starts facing the actual dashboard and gates each door by floor and side", () => {
    for (const spot of [...GARAGE_DISPLAY_CARS, ...SHOWROOM_DISPLAY_CARS]) {
      const floor = spot.id.startsWith("b1") ? RESIDENCE_GARAGE.y : VINFAST_FLOOR_Y;
      const seat = displayCarSeat(spot, floor);
      const exit = benchStandPosition(seat);
      expect(seatedFeetY(seat, 1.62) + 1.62 - floor).toBeCloseTo(DISPLAY_MODELS[spot.model].eye[1]);
      expect(-Math.sin(seat.pose!.yaw)).toBeCloseTo(Math.sin(spot.yaw));
      expect(-Math.cos(seat.pose!.yaw)).toBeCloseTo(Math.cos(spot.yaw));
      expect(nearDisplayCarDoor(seat, floor, exit.x, floor, exit.z)).toBe(0);
      expect(nearDisplayCarDoor(seat, floor, exit.x, floor + 2.8, exit.z)).toBe(Infinity);
      expect(nearDisplayCarDoor(seat, floor, 2 * spot.x - exit.x, floor, 2 * spot.z - exit.z)).toBeGreaterThan(2.5);
    }
  });
});
