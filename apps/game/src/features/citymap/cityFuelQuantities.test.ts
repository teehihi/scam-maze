import { describe, expect, it } from "vitest";
import { FUEL_VISITS, fuelMeterDeciliters, fuelVisitComplete } from "./cityFuelQuantities";

describe("Pechonimex quantities", () => {
  it.each([["corolla", 25], ["vision", 2.5], ["pcx", 4]] as const)(
    "never allows %s to finish before the exact %s-litre reading",
    (model, liters) => {
      const visit = FUEL_VISITS[model];
      const seconds = liters / visit.flowLitersPerSecond;
      expect(visit.targetLiters).toBe(liters);
      expect(visit.startingLiters).toBeGreaterThan(0);
      expect(visit.startingLiters + liters).toBeLessThan(visit.tankLiters);
      expect(fuelMeterDeciliters(model, seconds - .002)).toBe(liters * 10 - 1);
      expect(fuelVisitComplete(model, seconds - .002)).toBe(false);
      expect(fuelVisitComplete(model, seconds)).toBe(true);
      expect(fuelMeterDeciliters(model, seconds)).toBe(liters * 10);
      expect(fuelMeterDeciliters(model, 999)).toBe(liters * 10);
      expect(fuelMeterDeciliters(model, -1)).toBe(0);
    },
  );
});
