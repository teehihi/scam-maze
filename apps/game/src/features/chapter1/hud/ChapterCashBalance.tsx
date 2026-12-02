import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useReducedMotion } from "../../../components/ui/useReducedMotion";
import { useGameLocale } from "../../../i18n";
import { SHADOW } from "../../prologue/PrologueHud";
import "./ChapterCashBalance.css";

const CASH_ICON = "/assets/ui/hud/cashicon.webp";
const ROLL_MS = 900;
const SAMPLE_MS = 48;
const FLOAT_MS = 1250;

interface Sample {
  amount: number;
  before: number;
  step: number;
}

interface Change {
  delta: number;
  id: number;
  start: number;
}

/** Only the visible HUD samples the transition; the gameplay ledger and announced amount stay exact. */
export function ChapterCashBalance({ cash }: { cash: number }) {
  const { t } = useTranslation("chapter1");
  const locale = useGameLocale();
  const reduced = useReducedMotion();
  const money = useMemo(() => new Intl.NumberFormat(locale), [locale]);
  const [shown, setShown] = useState<Sample>({ amount: cash, before: cash, step: 0 });
  const [change, setChange] = useState<Change | null>(null);
  const prior = useRef(cash);
  const visibleCash = useRef(cash);
  const nextId = useRef(0);

  useLayoutEffect(() => {
    const previous = prior.current;
    const delta = cash - previous;
    prior.current = cash;
    // If an opposite transaction arrives before the old roll catches up, start from
    // the previously applied balance so a debit wheel never runs an increasing total.
    const from = delta && Math.sign(cash - visibleCash.current) !== Math.sign(delta)
      ? previous
      : visibleCash.current;
    if (delta) {
      visibleCash.current = from;
      setShown({ amount: from, before: from, step: 0 });
      setChange({ delta, id: ++nextId.current, start: from });
    }

    // Also settle an interrupted roll immediately if the motion preference changes.
    if (!delta || reduced || from === cash) {
      if (from !== cash) {
        visibleCash.current = cash;
        setShown({ amount: cash, before: cash, step: 0 });
      }
      return;
    }

    const started = performance.now();
    let lastSample = started;
    let frame = 0;
    let step = 0;
    const tick = (now: number) => {
      const fraction = Math.max(0, Math.min(1, (now - started) / ROLL_MS));
      if (fraction === 1 || now - lastSample >= SAMPLE_MS) {
        const amount = fraction === 1 ? cash : Math.round(from + (cash - from) * (1 - (1 - fraction) ** 3));
        lastSample = now;
        if (visibleCash.current !== amount) {
          setShown({ amount, before: visibleCash.current, step: ++step });
          visibleCash.current = amount;
        }
      }
      if (fraction < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [cash, reduced]);

  useEffect(() => {
    if (!change) return;
    const timer = window.setTimeout(() => setChange(null), FLOAT_MS);
    return () => window.clearTimeout(timer);
  }, [change]);

  const formattedCash = money.format(cash);
  const formattedShown = money.format(shown.amount);
  const formattedStart = change ? money.format(change.start) : formattedCash;
  const sign = change ? change.delta > 0 ? "gain" : "loss" : undefined;
  const unit = t("hud.status.cashUnit");

  return (
    <p
      className={`chapter-cash-wallet relative pointer-events-none flex h-full items-center gap-2 ${SHADOW}`}
      data-testid="resource-cash"
      data-change={sign}
      data-reduced-motion={reduced}
      role="group"
      aria-label={t("hud.status.cash")}
    >
      {/* Announce the real balance once per ledger change, never each reel frame. */}
      <span className="sr-only" role="status">{formattedCash} {unit}</span>
      {change && <span aria-hidden="true" key={`outline-${change.id}`} className="chapter-cash-outline" />}
      <img src={CASH_ICON} alt="" aria-hidden="true" draggable={false} className="h-full w-auto select-none drop-shadow-[0_2px_6px_rgba(0,0,0,0.6)]" />
      <span
        key={change ? `number-${change.id}` : "rest"}
        className={`chapter-cash-amount font-menu text-xl font-bold leading-none tracking-[0.06em] tabular-nums ${cash < 0 ? "text-[#f07a6a]" : "text-[#f3efe4]"}`}
        data-testid="chapter-cash-amount"
        data-amount={shown.amount}
        aria-hidden="true"
      >
        {(change && !reduced && formattedStart.length !== formattedCash.length) && (
          <span className="chapter-cash-width" aria-hidden="true">{formattedStart.length > formattedCash.length ? formattedStart : formattedCash}</span>
        )}
        <span className="chapter-cash-number">
          {change && !reduced && shown.before !== shown.amount
            ? renderDigitReels(money, shown, sign === "loss")
            : formattedShown}
        </span>
      </span>
      <span className="font-menu text-xl font-semibold uppercase leading-none tracking-[0.14em] text-zinc-300" aria-hidden="true">{unit}</span>
      {change && (
        <span aria-hidden="true" key={`delta-${change.id}`} className="chapter-cash-delta font-menu tabular-nums" data-testid={sign === "gain" ? "chapter-cash-gain" : "chapter-cash-loss"}>
          {sign === "gain" ? "+" : "−"}{money.format(Math.abs(change.delta))}
        </span>
      )}
    </p>
  );
}

/** Match columns by place value, not by string index (grouping and a minus sign can move). */
function renderDigitReels(money: Intl.NumberFormat, sample: Sample, down: boolean) {
  const parts = money.formatToParts(sample.amount);
  const previous = money.formatToParts(sample.before).flatMap((part) => part.type === "integer" ? Array.from(part.value) : []);
  const count = parts.reduce((total, part) => total + (part.type === "integer" ? Array.from(part.value).length : 0), 0);
  let place = count;
  return parts.flatMap((part, index) => {
    if (part.type !== "integer") return <span key={`literal-${index}`}>{part.value}</span>;
    return Array.from(part.value, (digit) => {
      const key = --place;
      const before = previous[previous.length - 1 - key];
      if (!before || before === digit) return <span key={key}>{digit}</span>;
      return (
        <span className="chapter-cash-reel" key={key} data-cash-reel={down ? "down" : "up"}>
          <span key={sample.step} className="chapter-cash-reel-step">
            {down ? <><span>{digit}</span><span>{before}</span></> : <><span>{before}</span><span>{digit}</span></>}
          </span>
        </span>
      );
    });
  });
}
