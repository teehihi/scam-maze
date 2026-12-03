import type { ChapterState } from "./types";

export const CART_PRICE = 15_000;
export const CART_RECEIPT = {
  payer: "ALEX NGUYEN",
  recipient: "LE QUOC KHANH",
  account: "0000009217",
  bank: "VCB",
} as const;
export const CART_LEDGER_ID = "saigon-coffee-cart";
// Retain enough cash for the mandatory Bus 06 fare after either optional outcome.
const TRANSIT_RESERVE = 7_000;
export type CartPayment = "transfer" | "cash";
export type CartPaymentState = "unpaid" | "cash-owed" | "settled";

export function cartPaymentState(state: Pick<ChapterState, "device">): CartPaymentState {
  const entry = state.device.ledger.findLast((row) => row.itemId === CART_LEDGER_ID);
  return entry?.actionId === "cash" ? "settled" : entry?.actionId === "transfer" ? "cash-owed" : "unpaid";
}

export function canPayStreetCart(state: ChapterState, method: CartPayment): boolean {
  if (state.status !== "playing" || state.outcome !== null || state.call.current !== null || state.conversation !== null) return false;
  const current = cartPaymentState(state);
  if (current === "settled" || (method === "transfer" && current !== "unpaid")) return false;
  // Once an order has been transferred, the cash resolution must always remain reachable.
  if (current === "cash-owed") return method === "cash";
  const cost = method === "transfer" ? 2 * CART_PRICE : CART_PRICE;
  return state.resources.cash >= cost + TRANSIT_RESERVE;
}
