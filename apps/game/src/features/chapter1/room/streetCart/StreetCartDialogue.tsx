import { useEffect, useRef } from "react";
import { CART_PRICE, CART_RECEIPT } from "../../../../game/narrative/streetCartLedger";
import { CART_LINES, CART_SPEAKER, type CartTurn } from "./cartDialogue";

const ACTION: Record<CartTurn, { vi: string; en: string }> = {
  order: { vi: "Gọi cà phê sữa đá · 15.000 ₫", en: "Order iced milk coffee · ₫15,000" },
  serve: { vi: "Để con quét mã", en: "I'll scan the code" },
  question: { vi: "Trả tiền mặt · 15.000 ₫", en: "Pay cash · ₫15,000" },
  "call-back": { vi: "Cho cô xem người nhận", en: "Show the recipient" },
  "check-payment": { vi: "Trả thêm tiền mặt · 15.000 ₫", en: "Pay again in cash · ₫15,000" },
  "cash-safe": { vi: "Đi tiếp", en: "Leave" },
  "cash-twice": { vi: "Đi tiếp", en: "Leave" },
};

export function StreetCartDialogue({ locale, turn, insufficient, choose }: {
  locale: "vi" | "en"; turn: CartTurn; insufficient: boolean; choose?: () => void;
}) {
  const line = CART_LINES[turn];
  const total = turn === "cash-safe" ? CART_PRICE : turn === "cash-twice" ? 2 * CART_PRICE : null;
  const amount = total === null ? null : new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US", {
    style: "currency", currency: "VND", maximumFractionDigits: 0,
  }).format(total);
  const action = useRef<HTMLButtonElement>(null);
  useEffect(() => { action.current?.focus({ preventScroll: true }); }, [turn]);
  return (
    <section className="pointer-events-none absolute inset-x-0 bottom-8 mx-auto flex w-[min(90%,34rem)] flex-col items-center gap-3 text-center text-white"
      aria-label={CART_SPEAKER[locale]} data-testid="street-cart-dialogue">
      <div aria-live="polite" className="w-full rounded-xl bg-black/75 px-5 py-3 shadow-xl">
        {line.alex && <p className="mb-2 text-sm text-white/85"><b>Alex:</b> {line.alex[locale]}</p>}
        <p className="text-sm font-medium"><b>{CART_SPEAKER[locale]}:</b> {line.vendor[locale]}</p>
        {turn === "check-payment" && <p data-testid="street-cart-receipt" className="mx-auto mt-3 w-fit rounded-md border border-emerald-200/30 bg-emerald-950/70 px-3 py-2 text-xs text-emerald-100">
          {locale === "vi" ? "Biên lai trong game" : "In-game receipt"} · {CART_RECEIPT.bank} · {CART_RECEIPT.recipient} · 15.000 ₫
        </p>}
        {amount && <p className="mt-2 text-xs tabular-nums text-amber-200">
          {locale === "vi" ? "Tổng trừ trong ví game:" : "Total from in-game wallet:"} −{amount}
        </p>}
        {insufficient && <p role="alert" className="mt-2 text-xs text-amber-300">{locale === "vi" ? "Không đủ tiền trong ví game." : "Not enough in-game cash."}</p>}
      </div>
      <button ref={action} type="button" className="pointer-events-auto rounded-full border border-white/30 bg-zinc-950/90 px-5 py-2 text-sm hover:border-white focus-visible:outline-2"
        onClick={choose}>{ACTION[turn][locale]}</button>
    </section>
  );
}
