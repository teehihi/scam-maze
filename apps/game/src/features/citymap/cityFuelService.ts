import { fuelSmooth } from "./cityFuelBoarding";
import { FUEL_VISITS, type FuelVisitModel } from "./cityFuelQuantities";

/** One clock per customer. The nozzle stays docked until the driver opens the
 * real lid, and the meter never advances while the employee is drawing the hose. */
export function fuelServiceAt(model: FuelVisitModel, seconds: number) {
  const walk = model === "corolla" ? 6.1 : model === "pcx" ? 1.0 : 0;
  const open = walk + .80;
  const inserted = open + 1.10;
  const complete = inserted + FUEL_VISITS[model].targetLiters / FUEL_VISITS[model].flowLitersPerSecond;
  const retract = complete + .44;
  const docked = retract + 1.55;
  const closed = docked + .70;
  const elapsed = Math.max(0, seconds);
  const glance = (start:number, rise:number, hold:number, fall:number) =>
    fuelSmooth((elapsed-start)/rise)*(1-fuelSmooth((elapsed-start-rise-hold)/fall));
  const fillSeconds=complete-inserted;
  const quickCheck=glance(inserted+fillSeconds*.25,.24,.27,.28);
  const longFillCheck=fillSeconds>5 ? glance(inserted+fillSeconds*.60,.23,.32,.30) : 0;
  const finalCheck=glance(complete-.24,.24,.17,.27);
  return {
    walk, open, inserted, complete, retract, docked, closed,
    meterGlance: Math.max(quickCheck,longFillCheck,finalCheck),
    lid: fuelSmooth((elapsed-walk)/(open-walk))*(1-fuelSmooth((elapsed-docked)/(closed-docked))),
    pistol: elapsed <= retract ? fuelSmooth((elapsed-open)/(inserted-open)) : 1-fuelSmooth((elapsed-retract)/(docked-retract)),
    pumped: Math.min(complete-inserted+1e-8, Math.max(0,elapsed-inserted)),
    employeeOwnsNozzle: elapsed>=open&&elapsed<docked,
  };
}
