import type { Viewport } from "../../call/callLayout";

/** The separate world HUD is kept clear of the actual glass, not a guessed phone position. */
export interface CallWorldRegion {
  left: number;
  width: number;
  bottom: number;
  maxHeight: number;
}

type PhoneBounds = { left: number; right: number; top: number; bottom: number };

const LANDSCAPE_GAP = 28;
const PORTRAIT_GAP = 36;

export function deviceCallWorldRegion(view: Viewport, phone: PhoneBounds): CallWorldRegion {
  const { width: w, height: h } = view;
  const landscape = w > h;
  const gutter = landscape ? Math.max(20, Math.round(w * .06)) : 16;
  const bottom = landscape ? Math.min(56, Math.max(16, Math.round(h * .085))) : 22;
  const leftSpace = Math.floor(phone.left - LANDSCAPE_GAP - gutter);
  const rightSpace = Math.floor(w - gutter - phone.right - LANDSCAPE_GAP);
  const minSide = w < 640 ? 148 : 188;
  if (landscape && Math.max(leftSpace, rightSpace) >= minSide) {
    // Match the cinematic call: subtitle/answers at the bottom-left, never a panel beneath the
    // phone. The right-side fallback protects a transient projected phone on the left edge.
    const useLeft = leftSpace >= minSide;
    const width = Math.min(Math.round(w * .51), 640, useLeft ? leftSpace : rightSpace);
    return {
      left: useLeft ? gutter : w - gutter - width,
      width,
      bottom,
      maxHeight: Math.max(0, Math.min(420, h - bottom - 20)),
    };
  }
  const width = Math.max(0, Math.min(500, w - gutter * 2));
  const left = Math.round((w - width) / 2);
  const below = Math.floor(h - phone.bottom - PORTRAIT_GAP - bottom);
  const above = Math.floor(phone.top - PORTRAIT_GAP - bottom);
  return below >= 80 || below >= above
    ? { left, width, bottom, maxHeight: Math.max(0, below) }
    : { left, width, bottom: h - phone.top + PORTRAIT_GAP, maxHeight: Math.max(0, above) };
}
