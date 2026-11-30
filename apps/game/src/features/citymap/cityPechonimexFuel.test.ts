import { describe, expect, it } from "vitest";
import { fuelBayRect, PECHONIMEX_FUEL_BAYS, pechonimexFuelLiters } from "./cityPechonimexFuel";
import { fuelServiceAt } from "./cityFuelService";
import { FUEL_VISITS } from "./cityFuelQuantities";
import { PETROLIMEX_ISLAND_X, PETROLIMEX_LOT, PETROLIMEX_PUMP_ROWS } from "./cityPetrolimex";

describe("Pechonimex forecourt fuel customers", () => {
  it("parks the car and scooter at opposite dispensers, clear of each island and the front apron", () => {
    const car = fuelBayRect(PECHONIMEX_FUEL_BAYS.car);
    const moto = fuelBayRect(PECHONIMEX_FUEL_BAYS.scooter);
    expect(car.x0-moto.x1).toBeGreaterThan(1.9);
    const leftIsland = PETROLIMEX_ISLAND_X[0]+2.08/2;
    const rightIsland = PETROLIMEX_ISLAND_X[1]-2.08/2;
    expect(moto.x0-leftIsland).toBeGreaterThan(.4);
    expect(rightIsland-car.x1).toBeGreaterThan(.3);
    const halfDepth = (PETROLIMEX_LOT.z1-PETROLIMEX_LOT.z0)/2;
    for (const bay of [car,moto]) {
      expect(bay.z0).toBeGreaterThan(-4.7);
      expect(bay.z1).toBeLessThan(halfDepth-4);
      expect(-1.15+PETROLIMEX_PUMP_ROWS[1]).toBeGreaterThan(bay.z0);
      expect(-1.15+PETROLIMEX_PUMP_ROWS[1]).toBeLessThan(bay.z1);
    }
  });

  it("delays dispensing, raises liters over time and finishes without a looping charge", () => {
    expect(pechonimexFuelLiters(1)).toBe(0);
    expect(pechonimexFuelLiters(fuelServiceAt("corolla",0).inserted+10)).toBeCloseTo(Math.floor(FUEL_VISITS.corolla.flowLitersPerSecond*100)/10);
    expect(pechonimexFuelLiters(100)).toBe(FUEL_VISITS.corolla.targetLiters);
    expect(pechonimexFuelLiters(500)).toBe(FUEL_VISITS.corolla.targetLiters);
  });
});
