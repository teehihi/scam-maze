import React from "react";
import { useTranslation } from "react-i18next";
import { formatPercent, useGameLocale } from "../../i18n";

interface LoadingProgressProps {
  /** 0..1 for measured progress; null shows an indeterminate bar. */
  progress: number | null;
  /** What is happening now. Announced politely to screen readers when it changes. */
  status: string;
  /** Optional secondary detail, for example a file count. */
  detail?: string;
  ready?: boolean;
  estimate?: boolean;
}

export const LoadingProgress: React.FC<LoadingProgressProps> = ({ progress, status, detail, ready = false, estimate = false }) => {
  const fraction = ready ? 1 : progress !== null && Number.isFinite(progress)
    ? Math.min(Math.max(progress, 0), 1) : null;
  const determinate = fraction !== null;
  const percent = fraction === null ? null : (fraction === 1 ? 100 : Math.min(99, Math.round(fraction * 100)));
  const { t } = useTranslation("loading");
  const locale = useGameLocale();
  const percentText = percent === null ? null : formatPercent(locale, percent / 100);

  return (
    <div className="w-full space-y-3">
      <div className="flex min-h-6 items-center justify-between gap-4 font-menu">
        <p className="flex min-w-0 items-start gap-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-200 sm:text-sm" aria-live="polite">
          <span className="mt-[.35em] h-1.5 w-1.5 shrink-0 rounded-full bg-[#b49bef] shadow-[0_0_10px_#936be8]" aria-hidden="true" />
          <span>
            {status}
            {detail && <span className="ml-2 font-medium normal-case tracking-normal text-zinc-400">· {detail}</span>}
          </span>
        </p>
        {percentText !== null && (
          <span className="shrink-0 text-lg font-bold tabular-nums leading-none text-[#f3efe4]" aria-hidden="true">
            {percentText}
          </span>
        )}
      </div>

      <div
        role="progressbar"
        aria-label={t("progressLabel")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent ?? undefined}
        aria-valuetext={percentText === null ? status : estimate ? t("estimatedPercent", {percent: percentText}) : percentText}
        aria-busy={!ready && (percent === null || percent < 100)}
        data-state={determinate ? "determinate" : "indeterminate"}
        className="relative h-1.5 w-full overflow-hidden rounded-full bg-[#c4b0ef]/20"
      >
        <div
          data-testid="loading-progress-fill"
          className={`absolute inset-0 origin-left rounded-full bg-gradient-to-r from-[#7654d6] to-[#e2d8fb] ${fraction === 1 ? "" : "motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out"}`}
          style={{ transform: `scaleX(${fraction ?? 0})` }}
        />
        {!determinate && (
          <>
            {/* Only the small moving segment animates; the artwork is a static image. */}
            <div className="absolute inset-y-0 left-0 w-1/3 rounded-full bg-gradient-to-r from-transparent via-[#cdb8ff] to-transparent motion-safe:animate-loading-sweep motion-reduce:hidden" />
            <div className="absolute inset-0 hidden rounded-full bg-[#7654d6]/45 motion-reduce:block" />
          </>
        )}
      </div>
    </div>
  );
};
