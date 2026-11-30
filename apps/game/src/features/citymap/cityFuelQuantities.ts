/**
 * Measured tank capacities are distinct from the scripted quantity dispensed per visit.
 * The rates below are intentionally compressed for a short in-world service cycle.
 */
export const FUEL_TANK_LITERS = {
  // Toyota Vietnam Corolla Altis petrol 1.8G/V, not the 43 L hybrid.
  corolla: 50,
  // Honda Vietnam Vision product specification.
  vision: 4.8,
  // Honda Brazil 2023 PCX 160 DLX ABS, the source model's Brazilian specification.
  pcx: 8,
  // Honda Vietnam: both Vario 125 and Vario 160 have the same published capacity.
  vario: 5.5,
  waveAlpha110: 3.7,
  superCubC125: 3.7,
} as const;

export const FUEL_VISITS = {
  corolla: { tankLiters: FUEL_TANK_LITERS.corolla, startingLiters: 15, targetLiters: 25, flowLitersPerSecond: .90 },
  vision: { tankLiters: FUEL_TANK_LITERS.vision, startingLiters: 1.2, targetLiters: 2.5, flowLitersPerSecond: .40 },
  pcx: { tankLiters: FUEL_TANK_LITERS.pcx, startingLiters: 2, targetLiters: 4, flowLitersPerSecond: .50 },
} as const;

export type FuelVisitModel = keyof typeof FUEL_VISITS;

function visitAmountDeciliters(model: FuelVisitModel): number {
  const visit = FUEL_VISITS[model];
  const freeSpace = Math.round(visit.tankLiters * 10) - Math.round(visit.startingLiters * 10);
  return Math.max(0, Math.min(freeSpace, Math.round(visit.targetLiters * 10)));
}

/** Use the same integer counter for the visible meter and the departure gate. */
export function fuelMeterDeciliters(model: FuelVisitModel, pumpingSeconds: number): number {
  const visit = FUEL_VISITS[model];
  if (!Number.isFinite(pumpingSeconds) || pumpingSeconds <= 0) return 0;
  const maximum = visitAmountDeciliters(model);
  return Math.min(maximum, Math.floor(pumpingSeconds * visit.flowLitersPerSecond * 10 + 1e-9));
}

export function fuelVisitComplete(model: FuelVisitModel, pumpingSeconds: number): boolean {
  return fuelMeterDeciliters(model, pumpingSeconds) === visitAmountDeciliters(model);
}
