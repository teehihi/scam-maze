import { ArrowLeft, ArrowUpRight, Check, CircleHelp, Landmark, LockKeyhole, QrCode, ReceiptText, Wallet } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { formatNumber } from "../../../i18n/format";
import { useGameLocale } from "../../../i18n/useGameLocale";
import { CART_RECEIPT } from "../../../game/narrative/streetCartLedger";

/** World state and intent callbacks for the local-only, fictional cart transfer. */
export interface CartBankContext {
  scanned: boolean;
  paid: boolean;
  price: number;
  onOpenScanner: () => void;
  /** Returns true only when the game ledger committed the simulated debit. */
  onTransfer: () => boolean;
}

const { payer: PAYER, recipient: RECIPIENT, account: ACCOUNT, bank: BENEFICIARY_BANK } = CART_RECEIPT;
const BACKGROUND = "radial-gradient(ellipse at 100% 0%, #174236 0%, transparent 40%), radial-gradient(ellipse at 100% 70%, #251b42 0%, transparent 50%), #081322";
const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d3f376]";
const BASE_BUTTON = `flex min-h-10 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold ${FOCUS}`;
const PRIMARY = `${BASE_BUTTON} bg-gradient-to-r from-[#a4df9d] to-[#e1f771] text-[#15250e] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45`;
const SECONDARY = `${BASE_BUTTON} border border-[#3b4b5c] bg-[#152234] text-[#e5edf7] hover:bg-[#1d3044]`;
const LABEL = "text-[11px] leading-snug text-[#afbecc]";
const PANEL = "rounded-xl border border-[#3b4b5c]/70 bg-[#162334]/90";

export function CartBankApp({ context, receiptOnly = false }: { context: CartBankContext; receiptOnly?: boolean }) {
  const { t } = useTranslation("chapter1");
  const locale = useGameLocale();
  const { paid, scanned, price, onOpenScanner, onTransfer } = context;
  const [authorizing, setAuthorizing] = useState(false);
  const [codeReady, setCodeReady] = useState(false);
  const [committed, setCommitted] = useState(false);
  const [failed, setFailed] = useState(false);
  const commitLock = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const verifyButton = useRef<HTMLButtonElement>(null);
  const step = receiptOnly || paid || committed ? "receipt" : !scanned ? "home" : authorizing ? "otp" : "review";
  const amount = formatNumber(locale, price, { style: "currency", currency: "VND", maximumFractionDigits: 0 });

  useEffect(() => {
    if (!receiptOnly) heading.current?.focus();
  }, [step, receiptOnly]);
  useEffect(() => {
    if (step === "otp" && codeReady) verifyButton.current?.focus();
  }, [codeReady, step]);

  const beginVerification = () => {
    setCodeReady(false);
    setFailed(false);
    setAuthorizing(true);
  };

  const verify = () => {
    if (step !== "otp" || !codeReady || commitLock.current) return;
    commitLock.current = true;
    if (onTransfer()) {
      setCommitted(true);
    } else {
      commitLock.current = false;
      setFailed(true);
    }
  };

  const otpKeys = (event: KeyboardEvent<HTMLElement>) => {
    if (step !== "otp" || (event.key !== " " && event.key !== "Enter")) return;
    // Holding Enter to fill the demo code must not reach the now-focused verify button.
    if (event.repeat) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    // Use the native button activation when focused. The screen title also supports a keypress.
    if (event.target instanceof HTMLElement && event.target.closest("button")) return;
    event.preventDefault();
    event.stopPropagation();
    if (!codeReady) setCodeReady(true);
    else if (event.key === "Enter") verify();
  };

  const details = (
    <dl className={`${PANEL} mt-2 divide-y divide-[#3b4b5c]/65`}>
      <div className="flex items-start justify-between gap-2 px-2.5 py-1.5">
        <dt className={LABEL}>{t("phone.cartBank.bank")}</dt>
        <dd className="text-xs font-bold leading-snug">{BENEFICIARY_BANK}</dd>
      </div>
      <div className="flex items-start justify-between gap-2 px-2.5 py-1.5">
        <dt className={LABEL}>{t("phone.cartBank.recipientLabel")}</dt>
        <dd className="min-w-0 break-words text-right text-xs font-bold leading-snug">{RECIPIENT}</dd>
      </div>
      <div className="flex items-start justify-between gap-2 px-2.5 py-1.5">
        <dt className={LABEL}>{t("phone.cartBank.recipientAccount")}</dt>
        <dd className="shrink-0 text-xs font-semibold tabular-nums leading-snug">{ACCOUNT}</dd>
      </div>
    </dl>
  );

  return (
    <section
      className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain text-[#f4f7fa]"
      style={{ background: BACKGROUND }}
      aria-label={t("phone.cartBank.title")}
      onKeyDown={otpKeys}
    >
      <div className="flex flex-1 flex-col px-3 py-2.5">
        {step === "home" ? (
          <>
            <div className="relative min-h-[126px] overflow-hidden rounded-2xl border border-[#4d776e] bg-gradient-to-br from-[#152c50] via-[#0d373b] to-[#263050] p-3.5">
              <span aria-hidden="true" className="absolute -right-5 -top-8 h-28 w-28 rounded-full border-[12px] border-[#80d7a1]/25 shadow-[0_0_32px_#73e5b460]" />
              <p className="text-[10px] font-semibold uppercase tracking-[.15em] text-[#c3efbc]">{t("phone.cartBank.homeEyebrow")}</p>
              <h3 ref={heading} tabIndex={-1} className="mt-2 max-w-[90%] text-lg font-bold leading-tight outline-none">
                {t("phone.cartBank.homeTitle")}
              </h3>
              <p className="mt-1.5 max-w-[90%] text-xs leading-relaxed text-[#d9ede8]">{t("phone.cartBank.homeHint")}</p>
            </div>
            <section className={`${PANEL} mt-2.5 flex items-center gap-2.5 px-2.5 py-2`} aria-label={t("phone.cartBank.source")}>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#284440] text-[#c9f394]">
                <Wallet className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className={LABEL}>{t("phone.cartBank.source")}</p>
                <p className="mt-0.5 break-words text-sm font-bold leading-tight">{PAYER}</p>
                <p className={LABEL}>•••• ••••</p>
              </div>
            </section>
            <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-[#b9c8d4]">
              <CircleHelp className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
              {t("phone.cartBank.scanHint")}
            </p>
            <div className="mt-auto flex items-stretch gap-2 pt-3">
              <button type="button" className={`${PRIMARY} flex-1`} onClick={onOpenScanner}>
                <QrCode className="h-5 w-5 shrink-0" aria-hidden="true" />
                {t("phone.cartBank.scan")}
              </button>
            </div>
          </>
        ) : step === "review" ? (
          <>
            <h3 ref={heading} tabIndex={-1} className="text-lg font-bold leading-tight outline-none">
              {t("phone.cartBank.reviewTitle")}
            </h3>
            <section className={`${PANEL} mt-2 flex items-center gap-2 px-2.5 py-1.5`} aria-label={t("phone.cartBank.source")}>
              <Wallet className="h-4 w-4 shrink-0 text-[#ccf083]" aria-hidden="true" />
              <div className="min-w-0">
                <p className={LABEL}>{t("phone.cartBank.source")}</p>
                <p className="break-words text-xs font-bold leading-snug">{PAYER}</p>
              </div>
            </section>
            <p className="mt-2.5 flex items-center gap-1.5 text-xs font-semibold text-[#e1ebf0]">
              <Landmark className="h-3.5 w-3.5 text-[#ccf083]" aria-hidden="true" />
              {t("phone.cartBank.recipientGroup")}
            </p>
            {details}
            <div className={`${PANEL} mt-2.5 flex flex-wrap items-center justify-between gap-x-2 px-2.5 py-2`}>
              <p className={LABEL}>{t("phone.cartBank.amount")}</p>
              <p className="text-base font-bold tabular-nums text-[#dcf58c]">{amount}</p>
            </div>
            <div className="mt-auto space-y-1.5 pt-2.5">
              <button type="button" className={`${PRIMARY} w-full`} onClick={beginVerification}>
                {t("phone.cartBank.confirm")}
                <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </>
        ) : step === "otp" ? (
          <div className={`${PANEL} mt-1 p-3`}>
            <button type="button" className={`flex min-h-8 items-center gap-1 rounded-md text-xs font-semibold text-[#dce7f0] ${FOCUS}`} onClick={() => setAuthorizing(false)}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              {t("phone.cartBank.back")}
            </button>
            <div className="mx-auto mt-1.5 flex h-9 w-9 items-center justify-center rounded-full bg-[#293c29] text-[#dbf78b]">
              <LockKeyhole className="h-4 w-4" aria-hidden="true" />
            </div>
            <h3 ref={heading} tabIndex={-1} className="mt-2 text-center text-lg font-bold leading-tight outline-none">
              {t("phone.cartBank.verifyTitle")}
            </h3>
            <p className="mt-1.5 text-center text-xs leading-relaxed text-[#c7d4de]">
              {t("phone.cartBank.otpHint")}
            </p>
            <div className="mt-2.5 grid grid-cols-6 gap-1" aria-hidden="true">
              {Array.from({ length: 6 }, (_, i) => (
                <span key={i} className="flex h-8 items-center justify-center rounded-md border border-[#4a5f6e] bg-[#1c2a3c] text-sm text-[#dbf78b]">
                  {codeReady ? "•" : ""}
                </span>
              ))}
            </div>
            {!codeReady ? (
              <button type="button" className={`${SECONDARY} mt-2.5 w-full`} onClick={() => setCodeReady(true)}>
                {t("phone.cartBank.demoCode")}
              </button>
            ) : (
              <button ref={verifyButton} type="button" className={`${PRIMARY} mt-2.5 w-full`} onClick={verify}>
                {t("phone.cartBank.verify")}
              </button>
            )}
            {failed && <p role="alert" className="mt-2 text-xs font-medium text-[#f9bba4]">{t("phone.cartBank.notSent")}</p>}
          </div>
        ) : (
          <>
            <div className="mt-1.5 flex flex-col items-center text-center">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#394e30] text-[#d8fb7a]">
                <Check className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 ref={heading} tabIndex={-1} className="mt-2 text-lg font-bold leading-tight outline-none">
                {t("phone.cartBank.receiptTitle")}
              </h3>
              <p className="mt-1 text-xl font-bold tabular-nums text-[#dcf58c]">{amount}</p>
            </div>
            <p className="mt-2.5 flex items-center gap-1.5 text-xs font-semibold text-[#e1ebf0]">
              <ReceiptText className="h-3.5 w-3.5 text-[#ccf083]" aria-hidden="true" />
              {t("phone.cartBank.recipientGroup")}
            </p>
            {details}
          </>
        )}
        <p className="mt-2 text-center text-[10px] leading-tight text-[#afbecc]">
          {t("phone.cartBank.simulated")}
        </p>
      </div>
    </section>
  );
}
