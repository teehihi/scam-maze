import { useEffect, useRef, type PointerEvent } from "react";
import { ScanLine, X } from "lucide-react";

export function StreetCartScanner({ vi, aligned, onAim, onClose }: {
  vi: boolean; aligned: boolean; onAim: (dx: number, dy: number) => void; onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const latest = useRef({ onAim, onClose });
  latest.current = { onAim, onClose };
  useEffect(() => {
    ref.current?.focus();
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault(); e.stopImmediatePropagation();
        if (!e.repeat) latest.current.onClose();
        return;
      }
      const look = e.key === "ArrowLeft" ? [-12, 0] : e.key === "ArrowRight" ? [12, 0] :
        e.key === "ArrowUp" ? [0, -12] : e.key === "ArrowDown" ? [0, 12] : null;
      if (look) {
        e.preventDefault(); e.stopImmediatePropagation();
        latest.current.onAim(look[0], look[1]);
      } else if (["KeyE", "KeyF", "KeyM", "KeyR", "KeyT"].includes(e.code)) {
        e.preventDefault(); e.stopImmediatePropagation();
      }
    }
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, []);

  const start = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as Element).closest("button")) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current || drag.current.id !== e.pointerId) return;
    onAim(e.clientX - drag.current.x, e.clientY - drag.current.y);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };

  return (
    <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={vi ? "Camera QR trong game" : "In-game QR camera"}
      data-testid="street-cart-camera" className="absolute inset-0 z-[65] flex touch-none select-none items-center justify-center overflow-hidden outline-none"
      onPointerDown={start} onPointerMove={move} onPointerUp={() => { drag.current = null; }}
      onPointerCancel={() => { drag.current = null; }} onLostPointerCapture={() => { drag.current = null; }}>
      <div className="relative flex h-[min(78dvh,42rem)] w-[min(68vw,24rem)] flex-col justify-between rounded-[2.5rem] border-[10px] border-zinc-950 shadow-[0_0_0_100vmax_rgba(0,0,0,0.57)]">
        <header className="flex items-center justify-between gap-2 rounded-t-[1.9rem] bg-black/80 px-4 py-2 text-white">
          <span className="flex items-center gap-2 text-sm font-semibold"><ScanLine size={18} /> {vi ? "Camera QR" : "QR Camera"}</span>
          <button type="button" onClick={onClose} aria-label={vi ? "Tắt camera" : "Close camera"} className="grid size-9 place-items-center rounded-full bg-white/15 hover:bg-white/25 focus-visible:outline-2">
            <X size={18} />
          </button>
        </header>
        <div aria-hidden="true" className={`pointer-events-none absolute left-1/2 top-1/2 size-[min(37vw,10.5rem)] -translate-x-1/2 -translate-y-1/2 rounded-2xl border-2 ${aligned ? "border-emerald-300" : "border-white/90"}`}>
          <div className="absolute left-1/2 top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/85" />
        </div>
        <footer className="rounded-b-[1.9rem] bg-black/75 px-4 py-3 text-center text-white">
          <p role="status" className="text-sm font-medium">{aligned ? (vi ? "Đang nhận diện mã…" : "Reading code…") : (vi ? "Đưa mã vào giữa khung" : "Center the code in the frame")}</p>
          <p className="mt-1 text-xs text-white/80">{vi ? "WASD để đi · Kéo chuột hoặc dùng mũi tên để ngắm" : "WASD to walk · Drag or use arrows to aim"}</p>
        </footer>
      </div>
    </div>
  );
}
