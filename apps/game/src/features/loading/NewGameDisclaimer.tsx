import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { waitForLoadingPaint } from "../../game/loading/loadingTaskBoundary";

export const NEW_GAME_DISCLAIMER_MIN_MS = 30_000;

export function NewGameDisclaimer({
  onContinue,
  onCancel,
}: {
  onContinue: () => void;
  onCancel?: () => void;
}) {
  const { t } = useTranslation(["loading", "common"]);
  const [canContinue, setCanContinue] = useState(false);
  const [accepted, setAccepted] = useState(false);
  // Count reading time only after the notice has had a chance to paint. The
  // caller still owns the independent first-frame gate.
  useEffect(() => {
    const scope = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    void waitForLoadingPaint(scope.signal).then(() => {
      if (!scope.signal.aborted) timer = setTimeout(() => setCanContinue(true), NEW_GAME_DISCLAIMER_MIN_MS);
    });
    return () => {
      scope.abort();
      clearTimeout(timer);
    };
  }, []);
  useEffect(() => {
    if (!onCancel) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.repeat) onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <section
      className="relative flex h-full min-h-0 w-full flex-col overflow-y-auto bg-[#100d18] px-6 py-14 text-center text-stone-100"
      aria-labelledby="new-game-disclaimer-title"
      data-testid="new-game-disclaimer"
    >
      <div className="mx-auto my-auto w-full max-w-2xl shrink-0">
        <p className="font-menu text-sm font-semibold tracking-[0.28em] text-[#c9bbf7]">SCAMMAZE</p>
        <span className="mx-auto mt-5 block h-px w-12 bg-[#9074d5]" aria-hidden="true" />
        <h2 id="new-game-disclaimer-title" className="mt-5 font-menu text-2xl font-semibold tracking-wide sm:text-4xl">
          {t("loading:newGameDisclaimer.title")}
        </h2>
        <div className="mt-5 space-y-3 text-sm leading-relaxed text-stone-300 sm:text-base">
          <p>{t("loading:newGameDisclaimer.intro")}</p>
          <p>{t("loading:newGameDisclaimer.fictionalization")}</p>
          <p>{t("loading:newGameDisclaimer.themes")}</p>
          <p>{t("loading:newGameDisclaimer.discretion")}</p>
        </div>
        <div className="mt-6 space-y-2 border-t border-[#9074d5]/35 pt-4 text-sm leading-relaxed text-[#e4d8ff] sm:text-base">
          <p><em>{t("loading:newGameDisclaimer.storyTagline")}</em></p>
          <p><em>{t("loading:newGameDisclaimer.restartTagline")}</em></p>
        </div>
        <div className="mt-7 flex flex-col items-center gap-2">
          <button type="button" disabled={!canContinue || accepted}
            onClick={() => { setAccepted(true); onContinue(); }}
            className="rounded border border-[#9074d5] px-6 py-2.5 font-semibold text-[#e4d8ff] hover:bg-[#9074d5]/20 focus-visible:outline focus-visible:outline-[#c9bbf7] disabled:cursor-default disabled:border-[#9074d5]/40 disabled:text-stone-400">
            {accepted ? t("loading:newGameDisclaimer.preparing") : t("common:actions.continue")}
          </button>
          {!canContinue && <p className="text-xs text-stone-400">
            {t("loading:newGameDisclaimer.readingTime", { seconds: NEW_GAME_DISCLAIMER_MIN_MS / 1000 })}
          </p>}
        </div>
      </div>
      {onCancel && (
        <button type="button" onClick={onCancel}
          className="absolute right-4 top-4 rounded px-3 py-2 text-xs text-stone-300 hover:text-white focus-visible:outline focus-visible:outline-[#c9bbf7]">
          {t("common:actions.cancel")}
        </button>
      )}
    </section>
  );
}
