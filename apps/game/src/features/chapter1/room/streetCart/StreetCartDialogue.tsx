import { useEffect } from "react";
import { ChapterStreetDialogue } from "../ChapterStreetDialogue";
import { CART_PRICE, CART_RECEIPT } from "../../../../game/narrative/streetCartLedger";
import { CART_MENU, CART_SPEAKER, cartDialogueLine, type CartDrink, type CartTurn } from "./cartDialogue";

const ACTION: Record<CartTurn, { vi: string; en: string }> = {
  order: { vi: "Gọi cà phê sữa đá · 15.000 ₫", en: "Order iced milk coffee · ₫15,000" },
  serve: { vi: "Để con quét mã", en: "I'll scan the code" },
  question: { vi: "Trả tiền mặt · 15.000 ₫", en: "Pay cash · ₫15,000" },
  "call-back": { vi: "Cho cô xem người nhận", en: "Show the recipient" },
  "check-payment": { vi: "Trả thêm tiền mặt · 15.000 ₫", en: "Pay again in cash · ₫15,000" },
  "cash-safe": { vi: "Đi tiếp", en: "Leave" },
  "cash-twice": { vi: "Đi tiếp", en: "Leave" },
};

export function StreetCartDialogue({ locale, turn, drink = null, inspectionPending = false, insufficient, choose }: {
  locale: "vi" | "en"; turn: CartTurn; drink?: CartDrink | null; inspectionPending?: boolean; insufficient: boolean; choose?: (turn: CartTurn, drink?: CartDrink) => void;
}) {
  const line = cartDialogueLine(turn, drink);
  const total = turn === "cash-safe" ? CART_PRICE : turn === "cash-twice" ? 2 * CART_PRICE : null;
  const amount = total === null ? null : new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US", {
    style: "currency", currency: "VND", maximumFractionDigits: 0,
  }).format(total);
  const serving = turn === "serve";
  const closing = turn === "cash-safe" || turn === "cash-twice";
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (serving || inspectionPending) return;
      const option = CART_MENU[Number(event.code.match(/^Digit([1-3])$/)?.[1]) - 1];
      if (!(closing ? event.code === "KeyE" : turn === "order" ? option !== undefined : event.code === "Digit1") ||
        event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [contenteditable=true]")) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) choose?.(turn, turn === "order" ? option?.id : undefined);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [closing, choose, inspectionPending, serving, turn]);

  const receiptAmount = new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US", {
    style: "currency", currency: "VND", maximumFractionDigits: 0,
  }).format(CART_PRICE);

  return <ChapterStreetDialogue
    id="coffee-vendor" turnKey={turn} language={locale}
    speaker={CART_SPEAKER[locale]} text={line.vendor[locale]}
    replies={closing || serving || inspectionPending ? [] : turn === "order" ? CART_MENU.map((item, index) => ({
      id: item.id, label: `${item[locale]} · ${receiptAmount}`, index,
    })) : [{ id: turn, label: ACTION[turn][locale], index: 0 }]}
    onSelectReply={(index) => choose?.(turn, turn === "order" ? CART_MENU[index]?.id : undefined)}
    close={closing ? { label: ACTION[turn][locale], onClick: () => choose?.(turn) } : undefined}
    subtitleBefore={line.alex && <p className="mb-2 text-xs text-white/80">Alex: {line.alex[locale]}</p>}
    subtitleAfter={<>
      {turn === "check-payment" && <p data-testid="street-cart-receipt" className="mt-1 text-xs text-white/80">
        {locale === "vi" ? "Biên lai trong game" : "In-game receipt"} · {CART_RECEIPT.bank} · {CART_RECEIPT.recipient} · {receiptAmount}
      </p>}
      {amount && <p className="mt-1 text-xs tabular-nums text-amber-200">
        {locale === "vi" ? "Tổng trừ trong ví game:" : "Total from in-game wallet:"} −{amount}
      </p>}
      {insufficient && <p role="alert" className="mt-1 text-xs text-amber-300">
        {locale === "vi" ? "Không đủ tiền trong ví game." : "Not enough in-game cash."}
      </p>}
    </>}
  />;
}
