import { describe, expect, it } from "vitest";
import { generateCity } from "./cityGen";
import { buildCitySurface } from "./citySurface";
import { VINFAST_CARS, VINFAST_FLOOR_Y, VINFAST_DOOR_WIDTH, VINFAST_X, VINFAST_BUILDING, vinfastWallColliders } from "./vinfastShowroomSite";
import { VEHICLES } from "./cityShowroom";
import { vinfastStaffRoute, vinfastStaffRouteClear, VinfastStaffShift } from "./cityVinfastStaff";

describe("VinFast staff shifts and door-to-sidewalk route", () => {
  it("walks out at midnight without teleporting, even if the debug clock is frozen", () => {
    const staff = new VinfastStaffShift(45, 1, 0);
    expect(staff.update(.05, 23.99)).toBe(0);
    expect(staff.distance).toBe(0);
    expect(staff.update(.05, 0)).toBeCloseTo(.05);
    for (let i=0; i<1200; i++) staff.update(.05,0);
    expect(staff.distance).toBe(45);
    expect(staff.atHome).toBe(true);
    expect(staff.update(.05,0)).toBe(0);
    expect(staff.update(.05,8)).toBeCloseTo(-.05);
    expect(staff.atHome).toBe(false);
    for (let i=0; i<1200; i++) staff.update(.05,8.1);
    expect(staff.distance).toBe(0);
  });

  it("staggers the second advisor and leaves staff home when joining at night", () => {
    const staff = new VinfastStaffShift(45,1,2.1);
    staff.update(.05,23.99);
    for (let i=0;i<40;i++) staff.update(.05,0);
    expect(staff.distance).toBe(0);
    for (let i=0;i<6;i++) staff.update(.05,0);
    expect(staff.distance).toBeGreaterThan(0);
    const overnight = new VinfastStaffShift(45,1,0);
    overnight.update(.05,3);
    expect(overnight.atHome).toBe(true);
  });

  it("walks through the real door and avoids vehicles, walls, city buildings and asphalt", () => {
    const city = generateCity(undefined, {realWorld:true});
    const surface = buildCitySurface(city,{coreAttached:true});
    const vehicleBounds = VINFAST_CARS.map(car => {
      const {width,length} = VEHICLES[car.model];
      const cos = Math.abs(Math.cos(car.yaw)), sin = Math.abs(Math.sin(car.yaw));
      const halfX = (width*cos+length*sin)/2, halfZ = (width*sin+length*cos)/2;
      return {x0:car.x-halfX,x1:car.x+halfX,z0:car.z-halfZ,z1:car.z+halfZ};
    });
    const colliders = [...vehicleBounds,...vinfastWallColliders(),
      ...city.buildings.filter(b=>!b.walkable && b.x0<176 && b.x1>127 && b.z0 < -29 && b.z1> -68)];
    const homes = [city.buildings.find(b=>b.id==="bd-1209"),city.buildings.find(b=>b.id==="bd-1210")];
    for (let i=0; i<2; i++) {
      const route=vinfastStaffRoute(i);
      const samples = route.getSpacedPoints(480);
      expect(vinfastStaffRouteClear(route,surface)).toBe(true);
      expect(samples[0].y).toBeCloseTo(VINFAST_FLOOR_Y,2);
      expect(samples.some(p => Math.abs(p.z-VINFAST_BUILDING.z0)<.1)).toBe(true);
      const home = homes[i]!;
      const end = samples.at(-1)!;
      expect(home.facing).toBe("w");
      expect(end.z).toBeGreaterThan(home.z0);
      expect(end.z).toBeLessThan(home.z1);
      expect(home.x0-end.x).toBeGreaterThan(.22);
      expect(home.x0-end.x).toBeLessThan(.28);
      expect(surface.onSurface(end.x,end.z,"sidewalk")).toBe(true);
      expect(samples.filter(p=>Math.abs(p.z-VINFAST_BUILDING.z0)<.16 && p.x>164).every(p =>
        Math.abs(p.x-VINFAST_X)< VINFAST_DOOR_WIDTH/2-.27)).toBe(true);
      for (const p of samples) {
        expect(colliders.some(o=>p.x>o.x0-.22&&p.x<o.x1+.22&&p.z>o.z0-.22&&p.z<o.z1+.22)).toBe(false);
      }
    }
  },15000);
});
