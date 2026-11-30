import { describe, expect, it } from "vitest";
import { fuelServiceAt } from "./cityFuelService";
import { fuelMeterDeciliters, FUEL_VISITS } from "./cityFuelQuantities";

describe("attendant refueling order", () => {
  for (const model of ["corolla","pcx","vision"] as const) it(`${model} opens, pumps, docks and only then closes`, () => {
    const t=fuelServiceAt(model,0);
    expect(t.lid).toBe(0);
    expect(t.pistol).toBe(0);
    expect(fuelServiceAt(model,t.open).lid).toBe(1);
    expect(fuelServiceAt(model,t.open).employeeOwnsNozzle).toBe(true);
    expect(fuelServiceAt(model,t.inserted).pumped).toBe(0);
    expect(fuelServiceAt(model,t.inserted).pistol).toBe(1);
    expect(fuelServiceAt(model,t.complete).pistol).toBe(1);
    expect(fuelMeterDeciliters(model,fuelServiceAt(model,t.complete).pumped)).toBe(FUEL_VISITS[model].targetLiters*10);
    expect(fuelServiceAt(model,t.docked)).toMatchObject({lid:1,pistol:0,employeeOwnsNozzle:false});
    expect(fuelServiceAt(model,t.closed).lid).toBe(0);
  });
});
