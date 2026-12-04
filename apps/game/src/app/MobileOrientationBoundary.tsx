import { useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { RotateCw, Smartphone } from "lucide-react";
import { useGameLocale } from "../i18n";

export const PRIMARY_TOUCH_QUERY = "(pointer: coarse) and (hover: none)";
export const PORTRAIT_QUERY = "(orientation: portrait)";

function matches(query: string) {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(query).matches;
}

function subscribe(listener: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  const media = [window.matchMedia(PRIMARY_TOUCH_QUERY), window.matchMedia(PORTRAIT_QUERY)];
  for (const query of media) {
    if (query.addEventListener) query.addEventListener("change", listener);
    else query.addListener?.(listener);
  }
  return () => {
    for (const query of media) {
      if (query.removeEventListener) query.removeEventListener("change", listener);
      else query.removeListener?.(listener);
    }
  };
}

const desktop = () => 0;
const viewport = () => (matches(PRIMARY_TOUCH_QUERY) ? 1 : 0) | (matches(PORTRAIT_QUERY) ? 2 : 0);

export interface MobileViewport {
  touchMode: boolean;
  orientationBlocked: boolean;
}

/** Don't start menu audio, room preloads or gameplay when the link first opens in portrait.
 * Once activated, preserve the same app and save if the player rotates back to portrait. */
export function MobileOrientationBoundary({ children }: { children: (viewport: MobileViewport) => ReactNode }) {
  const bits = useSyncExternalStore(subscribe, viewport, desktop);
  const touchMode = (bits & 1) !== 0;
  const orientationBlocked = bits === 3;
  const [hasStarted, setHasStarted] = useState(!orientationBlocked);
  useLayoutEffect(() => {
    if (!orientationBlocked) setHasStarted(true);
  }, [orientationBlocked]);
  const vi = useGameLocale() === "vi";
  return (
    <>
      {(hasStarted || !orientationBlocked) && (
        <div className="contents" inert={orientationBlocked || undefined} aria-hidden={orientationBlocked || undefined}>
          {children({ touchMode, orientationBlocked })}
        </div>
      )}
      {orientationBlocked && (
        <section className="fixed inset-0 z-[150] grid place-items-center overflow-hidden bg-[#13111f] px-8 text-center text-[#f3efe4]"
          role="status" aria-live="polite" data-testid="mobile-rotate-gate">
          <div className="max-w-sm">
            <div aria-hidden="true" className="mx-auto mb-7 grid size-20 place-items-center rounded-full border border-[#b9a5f5]/45 text-[#b9a5f5]">
              <div className="relative">
                <Smartphone size={36} strokeWidth={1.4} className="rotate-90" />
                <RotateCw size={15} strokeWidth={1.7} className="absolute -right-2 -top-2" />
              </div>
            </div>
            <h1 className="font-menu text-2xl font-semibold">{vi ? "Xoay ngang điện thoại" : "Rotate your phone"}</h1>
            <p className="mt-3 text-sm text-[#f3efe4]/70">{vi ? "SCAMMAZE chơi ở chế độ màn hình ngang." : "SCAMMAZE plays in landscape mode."}</p>
          </div>
        </section>
      )}
    </>
  );
}
