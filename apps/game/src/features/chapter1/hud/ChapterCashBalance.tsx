import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useGameLocale } from "../../../i18n";
import { SHADOW } from "../../prologue/PrologueHud";

const CASH_ICON = "/assets/ui/hud/cashicon.webp";
const ROLL_MS = 720;
const FLOAT_MS = 1100;

export function ChapterCashBalance({ cash, dogDebitSeq }: { cash: number; dogDebitSeq?: number }) {
  const { t } = useTranslation("chapter1");
  const locale = useGameLocale();
  const money = useMemo(() => new Intl.NumberFormat(locale), [locale]);
  const [shown, setShown] = useState(cash);
  const [change, setChange] = useState<{ delta: number; id: number } | null>(null);
  const prior = useRef({ cash, dogDebitSeq });
  const visibleCash = useRef(cash);
  const nextId = useRef(0);

  useLayoutEffect(() => {
    const previous = prior.current;
    prior.current = { cash, dogDebitSeq };
    const delta = cash - previous.cash;
    const dogDebit = dogDebitSeq !== undefined && dogDebitSeq !== previous.dogDebitSeq;
    if (delta <= 0 && !(delta < 0 && dogDebit)) {
      visibleCash.current = cash;
      setShown(cash);
      setChange(null);
      return;
    }
    const from = visibleCash.current;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
    const started = performance.now();
    let frame = 0;
    setChange({ delta, id: ++nextId.current });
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
    const clear = window.setTimeout(() => setChange(null), FLOAT_MS);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(clear);
    };
  }, [cash, dogDebitSeq]);

  return (
    <p className={`relative pointer-events-none flex h-full items-center gap-2 ${SHADOW}`} data-testid="resource-cash" data-change={change ? change.delta > 0 ? "gain" : "loss" : undefined} role="group"
      aria-label={`${t("hud.status.cash")}: ${money.format(cash)} ${t("hud.status.cashUnit")}`}>
      {change && <span aria-hidden="true" key={`outline-${change.id}`} className="chapter-cash-gain-outline" />}
      <img src={CASH_ICON} alt="" aria-hidden="true" draggable={false} className="h-full w-auto select-none drop-shadow-[0_2px_6px_rgba(0,0,0,0.6)]" />
      <span key={change ? `number-${change.id}` : "rest"} className={`font-menu text-xl font-bold leading-none tracking-[0.06em] tabular-nums ${cash < 0 ? "text-[#f07a6a]" : "text-[#f3efe4]"}${change ? " chapter-cash-gain-number" : ""}`}
        data-testid="chapter-cash-amount" aria-hidden="true">
        {money.format(shown)}
      </span>{" "}
      <span className="font-menu text-xl font-semibold uppercase leading-none tracking-[0.14em] text-zinc-300" aria-hidden="true">{t("hud.status.cashUnit")}</span>
      {change && (
        <span aria-hidden="true" key={`delta-${change.id}`} className="chapter-cash-gain-delta font-menu tabular-nums" data-testid={change.delta > 0 ? "chapter-cash-gain" : "chapter-cash-loss"}>
          {change.delta > 0 ? "+" : "−"}{money.format(Math.abs(change.delta))}
        </span>
      )}
    </p>
  );
}
