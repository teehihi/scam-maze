import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { waitForLoadingPaint } from "../../game/loading/loadingTaskBoundary";

export const NEW_GAME_DISCLAIMER_MIN_MS = 15_000;

export function NewGameDisclaimer({
  onRead,
  onCancel,
}: {
  onRead: () => void;
  onCancel?: () => void;
}) {
  const { t } = useTranslation(["loading", "common"]);
  // Count reading time only after the notice has had a chance to paint. The
  // caller still owns the independent first-frame gate.
  useEffect(() => {
    const scope = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    void waitForLoadingPaint(scope.signal).then(() => {
      if (!scope.signal.aborted) timer = setTimeout(onRead, NEW_GAME_DISCLAIMER_MIN_MS);
    });
    return () => {
      scope.abort();
      clearTimeout(timer);
    };
  }, [onRead]);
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
