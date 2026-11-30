import type { ChapterState } from "./types";

export const SAIGON_DOG_LEDGER_ID = "saigon-stray-dog";
export const SAIGON_DOG_ESCAPED_LABEL = "saigon-stray-dog-escaped";
export const SAIGON_DOG_BITTEN_LABEL = "saigon-stray-dog-bitten";
export const DOG_ESCAPE_REWARD_VND = [100_000, 250_000] as const;
export const DOG_BITE_COST_VND = [338_000, 538_000] as const;
export type DogEncounterOutcome = "escaped" | "bitten";

export function isSaigonDogAmount(outcome: unknown, amount: unknown): amount is number {
  if (outcome !== "escaped" && outcome !== "bitten") return false;
  const [min, max] = outcome === "escaped" ? DOG_ESCAPE_REWARD_VND : DOG_BITE_COST_VND;
  return typeof amount === "number" && Number.isInteger(amount) && amount >= min && amount <= max;
}

/**
 * Every bite charges its own clinic bill. For the required Bus 06 fare only,
 * evaluate affordability without the dog bills, so optional chases cannot strand the story.
 * This is not a refund or an overdraft for any other action.
 */
export function cashForDeviceAction(state: ChapterState, itemId: string, actionId: string): number {
  const { cash } = state.resources;
  if (itemId !== "travel.bus06" || actionId !== "pay-fare") return cash;
  return state.device.ledger.reduce((available, entry) =>
    entry.actionId === SAIGON_DOG_LEDGER_ID && entry.label === SAIGON_DOG_BITTEN_LABEL &&
    isSaigonDogAmount("bitten", -entry.amount) ? available - entry.amount : available, cash);
}
