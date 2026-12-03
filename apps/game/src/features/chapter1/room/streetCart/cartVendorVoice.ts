import type { GameLocale } from "@scammaze/shared-types";
import type { CartTurn } from "./cartDialogue";

export type CartVendorCue = CartTurn | "callout";

export const CART_VENDOR_VOICE_STEMS = {
  callout: "vendor_callout",
  order: "vendor_menu",
  serve: "vendor_serve",
  question: "vendor_mismatch",
  "call-back": "vendor_callback",
  "check-payment": "vendor_receipt",
  "cash-safe": "vendor_cash_safe",
  "cash-twice": "vendor_cash_twice",
} as const satisfies Readonly<Record<CartVendorCue, string>>;

export function cartVendorVoiceUrl(cue: CartVendorCue, locale: GameLocale) {
  return `/audio/chapter1/phin-nho/${locale}/${CART_VENDOR_VOICE_STEMS[cue]}.mp3`;
}

// Run these automatic beats for the length of the actual recordings plus a short
// playback-start allowance. Player-controlled replies may still advance a line.
export const CART_VENDOR_CALL_MS: Record<GameLocale, number> = { vi: 3500, en: 2800 };
export const CART_VENDOR_SERVICE_SECONDS: Record<GameLocale, number> = { vi: 6.05, en: 4.60 };
