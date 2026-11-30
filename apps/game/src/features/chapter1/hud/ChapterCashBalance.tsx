import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useGameLocale } from "../../../i18n";
import { SHADOW } from "../../prologue/PrologueHud";

const CASH_ICON = "/assets/ui/hud/cashicon.webp";
const ROLL_MS = 720;
const FLOAT_MS = 1100;

export function ChapterCashBalance({ cash }: { cash: number }) {
  const { t } = useTranslation("chapter1");
  const locale = useGameLocale();
  const money = useMemo(() => new Intl.NumberFormat(locale), [locale]);
  const [shown, setShown] = useState(cash);
  const [gain, setGain] = useState<{ delta: number; id: number } | null>(null);
  const prior = useRef(cash);
  const visibleCash = useRef(cash);
  const nextId = useRef(0);

  useLayoutEffect(() => {
    const previous = prior.current;
    prior.current = cash;
    if (cash <= previous) {
      visibleCash.current = cash;
      setShown(cash);
      setGain(null);
      return;
    }
    const from = visibleCash.current;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
    const started = performance.now();
    let frame = 0;
    setGain({ delta: cash - previous, id: ++nextId.current });
    if (reduced) {
      visibleCash.current = cash;
      setShown(cash);
    } else {
      const tick = (now: number) => {
        const fraction = Math.max(0, Math.min(1, (now - started) / ROLL_MS));
        const value = Math.round(from + (cash - from) * (1 - (1 - fraction) ** 3));
        visibleCash.current = value;
        setShown(value);
        if (fraction < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }
    const clear = window.setTimeout(() => setGain(null), FLOAT_MS);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(clear);
    };
  }, [cash]);

  return (
    <p className={`relative pointer-events-none flex h-full items-center gap-2 ${SHADOW}`} data-testid="resource-cash" role="group"
      aria-label={`${t("hud.status.cash")}: ${money.format(cash)} ${t("hud.status.cashUnit")}`}>
      {gain && <span aria-hidden="true" key={`outline-${gain.id}`} className="chapter-cash-gain-outline" />}
      <img src={CASH_ICON} alt="" aria-hidden="true" draggable={false} className="h-full w-auto select-none drop-shadow-[0_2px_6px_rgba(0,0,0,0.6)]" />
      <span key={gain ? `number-${gain.id}` : "rest"} className={`font-menu text-xl font-bold leading-none tracking-[0.06em] tabular-nums ${cash < 0 ? "text-[#f07a6a]" : "text-[#f3efe4]"}${gain ? " chapter-cash-gain-number" : ""}`}
        data-testid="chapter-cash-amount" aria-hidden="true">
        {money.format(shown)}
      </span>{" "}
      <span className="font-menu text-xl font-semibold uppercase leading-none tracking-[0.14em] text-zinc-300" aria-hidden="true">{t("hud.status.cashUnit")}</span>
      {gain && (
        <span aria-hidden="true" key={`delta-${gain.id}`} className="chapter-cash-gain-delta font-menu tabular-nums" data-testid="chapter-cash-gain">
          +{money.format(gain.delta)}
        </span>
      )}
    </p>
  );
}
