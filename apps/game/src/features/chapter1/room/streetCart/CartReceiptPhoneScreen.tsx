import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { CART_PRICE } from "../../../../game/narrative/streetCartLedger";
import { cartReceiptLayout } from "../../call/callLayout";
import { PhoneScreenHost } from "../../call/PhoneScreenHost";
import type { PhoneScreenSink } from "../../call/phoneScreenSink";
import { useViewport } from "../../call/useViewport";
import { CartBankApp, type CartBankContext } from "../../phone/CartBankApp";

const RECEIPT: CartBankContext = {
  scanned: true, paid: true, price: CART_PRICE,
  onOpenScanner: () => {}, onTransfer: () => false,
};

/** Read-only copy of the game's committed transfer, projected onto the same glass Alex uses with P. */
export function CartReceiptPhoneScreen({ modelAllowed, screenSink }: {
  modelAllowed: boolean;
  screenSink: PhoneScreenSink;
}) {
  const { t } = useTranslation("chapter1");
  const viewport = useViewport();
  const layout = useMemo(() => cartReceiptLayout(viewport), [viewport]);
  const [projecting, setProjecting] = useState(() => screenSink.current() !== null);
  useEffect(() => {
    if (!modelAllowed) return;
    setProjecting(screenSink.current() !== null);
    return screenSink.subscribe((rect) => setProjecting(rect !== null));
  }, [modelAllowed, screenSink]);

  return (
    <div className="pointer-events-none fixed inset-0 z-[39]" role="group"
      aria-label={t("phone.cartBank.recipientGroup")} data-testid="cart-held-receipt">
      <PhoneScreenHost mode={!modelAllowed ? "fallback" : projecting ? "model" : "pending"} layout={layout} screenSink={screenSink}>
        <div className="flex h-full overflow-hidden" style={{ borderRadius: "inherit" }}>
          <CartBankApp context={RECEIPT} receiptOnly />
        </div>
      </PhoneScreenHost>
    </div>
  );
}
