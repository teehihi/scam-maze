// Small controls that every phone screen shares: the close button and the home indicator.
import React, { useRef } from "react";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { PHONE_COLORS } from "./phoneTheme";

const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8fe0e8]";

/**
 * True on the phone held with P: it has no Close button, because P (or Escape) puts it away, as on
 * a phone in the hand (owner).
 */
export const PhoneCloseHiddenContext = React.createContext(false);
/** Closes the phone (the player puts it down). The accessible name stays "Close phone". */
export const PhoneCloseButton: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { t } = useTranslation("chapter1");
  const hidden = React.useContext(PhoneCloseHiddenContext);
  if (hidden) return null;
  return (
    <button
      type="button"
      onClick={onClose}
      aria-label={t("phone.overlay.close")}
      data-testid="phone-close"
      className={`flex h-8 shrink-0 items-center gap-1 rounded-full bg-black/25 px-2.5 text-xs font-semibold text-[#f2f7fb] motion-safe:transition-colors hover:bg-black/45 cursor-pointer ${FOCUS}`}
    >
      <X className="h-3.5 w-3.5" aria-hidden="true" />
      <span aria-hidden="true">{t("phone.overlay.closeLabel")}</span>
    </button>
  );
};

/** Drag the home indicator upward. Other apps still support clicking, and keyboard activation works everywhere. */
export const PhoneHomeIndicator: React.FC<{ onHome: () => void; swipeOnly?: boolean }> = ({ onHome, swipeOnly = false }) => {
  const { t } = useTranslation("chapter1");
  const start = useRef<{ id: number; x: number; y: number } | null>(null);
  return (
    <button
      type="button"
      onClick={(event) => { if (!swipeOnly || event.detail === 0) onHome(); }}
      onPointerDown={(event) => {
        if (event.button !== 0 || start.current !== null) return;
        start.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
        event.currentTarget.setPointerCapture?.(event.pointerId);
      }}
      onPointerUp={(event) => {
        const down = start.current;
        if (down === null || down.id !== event.pointerId) return;
        start.current = null;
        const up = down.y - event.clientY;
        if (up >= 26 && up > Math.abs(event.clientX - down.x)) onHome();
      }}
      onLostPointerCapture={() => { start.current = null; }}
      onPointerCancel={() => { start.current = null; }}
      aria-label={t("phone.nav.home")}
      data-testid="phone-home-indicator"
      data-touch
      className={`group flex h-7 touch-none select-none w-full shrink-0 items-center justify-center cursor-pointer ${FOCUS}`}
      style={{ background: "rgba(0,0,0,0.28)" }}
    >
      <span
        aria-hidden="true"
        className="block h-1 w-24 rounded-full motion-safe:transition-transform group-hover:scale-x-110"
        style={{ background: PHONE_COLORS.indicator }}
      />
    </button>
  );
};
