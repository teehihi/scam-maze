import { useCallback, useLayoutEffect, useRef } from "react";

interface Props {
  id: string;
  phoneFrame: React.RefObject<HTMLDivElement | null>;
  onHost: (host: HTMLDivElement | null) => void;
}

/** Viewport-space slot for conversation choices, never part of the projected phone glass. */
export function PhoneReplyLayer({ id, phoneFrame, onHost }: Props) {
  const layer = useRef<HTMLDivElement | null>(null);

  const bindHost = useCallback((element: HTMLDivElement | null) => { layer.current = element; onHost(element); }, [onHost]);

  useLayoutEffect(() => {
    const target = layer.current;
    if (!target) return;
    let frame = 0;
    let last = "";
    const place = () => {
      const rect = phoneFrame.current?.getBoundingClientRect();
      if (rect?.width && target.firstElementChild) {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const leftWidth = rect.left - 36;
        const rightWidth = vw - rect.right - 36;
        const belowTop = Math.max(12, rect.bottom + 16);
        const side = Math.max(leftWidth, rightWidth) >= 224;
        const right = rightWidth > leftWidth;
        const width = Math.max(0, Math.floor(side ? Math.min(390, right ? rightWidth : leftWidth) : Math.min(440, vw - 24)));
        const left = Math.round(side ? right ? rect.right + 18 : rect.left - width - 18 : (vw - width) / 2);
        const below = vh - belowTop >= 75 || rect.top < 95;
        const bottom = side ? Math.max(24, vh - rect.bottom + 12) : below ? 12 : vh - rect.top + 16;
        const height = Math.max(0, Math.floor(side ? Math.min(vh - bottom - 20, 240) : below ? vh - belowTop - 12 : rect.top - 28));
        const key = [left, width, bottom, height].join("/");
        if (last !== key) {
          Object.assign(target.style, { left: `${left}px`, width: `${width}px`, bottom: `${bottom}px`, maxHeight: `${height}px`, visibility: height > 0 ? "visible" : "hidden" });
          last = key;
        }
      }
      frame = requestAnimationFrame(place);
    };
    place();
    return () => cancelAnimationFrame(frame);
  }, [phoneFrame]);

  return <div id={id} ref={bindHost}
    className="messages-game-reply-layer" />;
}
