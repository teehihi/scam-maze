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
    expect(fuelServiceAt(model,t.complete)).toMatchObject({pistol:1,meterGlance:1,employeeOwnsNozzle:true});
    expect(fuelServiceAt(model,t.complete+.25).pistol).toBe(1);
    expect(fuelServiceAt(model,t.retract+.20).pistol).toBeLessThan(1);
    const check = t.inserted + (t.complete-t.inserted)*.25+.25;
    expect(fuelServiceAt(model,check).meterGlance).toBeCloseTo(1);
    expect(fuelServiceAt(model,check+.62).meterGlance).toBe(0);
    expect(fuelMeterDeciliters(model,fuelServiceAt(model,t.complete).pumped)).toBe(FUEL_VISITS[model].targetLiters*10);
    expect(fuelServiceAt(model,t.docked)).toMatchObject({lid:1,pistol:0,employeeOwnsNozzle:false});
    expect(fuelServiceAt(model,t.closed).lid).toBe(0);
  });
});
