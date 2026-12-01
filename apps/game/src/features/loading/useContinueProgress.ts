import { useEffect, useState } from "react";

export type ContinueProgressPhase = "save" | "room" | "first-frame" | "street";

const bounds = {
  save: [.03, .18],
  room: [.22, .47],
  "first-frame": [.50, .66],
  street: [.69, .95],
} as const;

export function nextContinueProgress(previous: number, phase: ContinueProgressPhase): number {
  const [floor, ceiling] = bounds[phase];
  const current = Math.max(previous, floor);
  // Leave room for the next real milestone. The last few points naturally slow down.
  return Math.max(current, Math.min(ceiling, current + (ceiling - current) * .067));
}

/** An eased estimate between real stage transitions. It never releases the curtain or reaches 100%. */
export function useContinueProgress(phase: ContinueProgressPhase | null, attempt: number): number {
  const [value, setValue] = useState(0);
  useEffect(() => { setValue(0); }, [attempt]);
  useEffect(() => {
    if (phase === null) return;
    const advance = () => setValue((previous) => nextContinueProgress(previous, phase));
    advance();
    const timer = window.setInterval(advance, 150);
    return () => window.clearInterval(timer);
  }, [attempt, phase]);
  return value;
}
