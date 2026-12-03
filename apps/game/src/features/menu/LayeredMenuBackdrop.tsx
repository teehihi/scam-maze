import { useRef } from "react";
import type { GameSettings } from "@scammaze/shared-types";
import "./layeredMenuBackdrop.css";

export function shouldUseMenuCapture(quality: GameSettings["graphicsQuality"], primaryTouch: boolean): boolean {
  return quality === "low" || primaryTouch;
}

// Real, separately rendered geometry from the title scene, not a screenshot with UI baked in.
// The world, room and quality setting are never replaced or modified.
export function LayeredMenuBackdrop({ paused, motion, onReady }: {
  paused: boolean;
  motion: GameSettings["reducedMotion"];
  onReady: () => void;
}) {
  const settled = useRef(0);
  function settle(bit: number) {
    if (settled.current & bit) return;
    settled.current |= bit;
    // Broken decorative images must never strand the player behind the startup curtain.
    if (settled.current === 3) onReady();
  }
  return <div className="layered-menu" aria-hidden="true" data-motion={motion} data-paused={paused}>
    <img className="layered-menu__street" src="/assets/ui/menu/menu-street.webp" alt="" fetchPriority="high"
      onLoad={() => settle(1)} onError={() => settle(1)} />
    <img className="layered-menu__cart" src="/assets/ui/menu/menu-cart.webp" alt="" fetchPriority="high"
      onLoad={() => settle(2)} onError={() => settle(2)} />
  </div>;
}
