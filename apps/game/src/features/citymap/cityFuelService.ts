import { fuelSmooth } from "./cityFuelBoarding";
import { FUEL_VISITS, type FuelVisitModel } from "./cityFuelQuantities";

/** One clock per customer. The nozzle stays docked until the driver opens the
 * real lid, and the meter never advances while the employee is drawing the hose. */
export function fuelServiceAt(model: FuelVisitModel, seconds: number) {
  const walk = model === "corolla" ? 6.1 : model === "pcx" ? 1.0 : 0;
  const open = walk + .80;
  const inserted = open + 1.10;
  const complete = inserted + FUEL_VISITS[model].targetLiters / FUEL_VISITS[model].flowLitersPerSecond;
  const docked = complete + 1.55;
  const closed = docked + .70;
  const elapsed = Math.max(0, seconds);
  return {
    walk, open, inserted, complete, docked, closed,
    lid: fuelSmooth((elapsed-walk)/(open-walk))*(1-fuelSmooth((elapsed-docked)/(closed-docked))),
    pistol: elapsed <= complete ? fuelSmooth((elapsed-open)/(inserted-open)) : 1-fuelSmooth((elapsed-complete)/(docked-complete)),
    pumped: Math.min(complete-inserted+1e-8, Math.max(0,elapsed-inserted)),
    employeeOwnsNozzle: elapsed>=open&&elapsed<docked,
  };
}
