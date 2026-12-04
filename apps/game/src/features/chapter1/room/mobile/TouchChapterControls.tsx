import { ArrowLeft, Check, Hand, ListTodo, Map, Pause, Scan, Smartphone } from "lucide-react";
import { useLayoutEffect, useRef, type PointerEvent, type RefObject } from "react";
import "./touchChapterControls.css";

export interface TouchChapterControlsProps {
  vi: boolean;
  moveEnabled: boolean;
  controlsVisible: boolean;
  onMove: (forward: number, strafe: number) => void;
  onLook: (dx: number, dy: number) => void;
  onInteract: () => void;
  onPhone: () => void;
  onMap: () => void;
  onMissions: () => void;
  onPause: () => void;
  showInteract?: boolean;
  interactionLabel?: string;
  onConfirm?: () => void;
  confirmLabel?: string;
  onBack?: () => void;
  backLabel?: string;
  onSecondary?: () => void;
  secondaryLabel?: string;
  showPhone?: boolean;
  showMap?: boolean;
  showMissions?: boolean;
}

type Gesture = {
  id: number;
  target: HTMLDivElement;
  x: number;
  y: number;
  radius: number;
};

const DEAD_ZONE = 0.12;

function claimPointer(event: PointerEvent<HTMLDivElement>, state: RefObject<Gesture | null>) {
  // Multitouch is intentional: the second finger can look while the first moves.
  if (state.current || event.button !== 0) return false;
  const target = event.currentTarget;
  try {
    target.setPointerCapture(event.pointerId);
  } catch {
    // A contact can end before capture is granted. Never enter a stuck gesture.
    return false;
  }
  event.preventDefault();
  event.stopPropagation();
  state.current = {
    id: event.pointerId,
    target,
    x: event.clientX,
    y: event.clientY,
    radius: Math.max(1, target.clientWidth * 0.32),
  };
  target.dataset.active = "true";
  return true;
}

function stopPointer(state: RefObject<Gesture | null>) {
  const active = state.current;
  if (!active) return false;
  // Clear first: releasing capture can also dispatch lostpointercapture.
  state.current = null;
  delete active.target.dataset.active;
  if (active.target.hasPointerCapture(active.id)) {
    try {
      active.target.releasePointerCapture(active.id);
    } catch {
      // The browser has already ended the contact.
    }
  }
  return true;
}

function resetMove(state: RefObject<Gesture | null>, onMove: TouchChapterControlsProps["onMove"]) {
  const target = state.current?.target;
  if (!target || !stopPointer(state)) return;
  target.style.removeProperty("--stick-x");
  target.style.removeProperty("--stick-y");
  onMove(0, 0);
}

/**
 * Mount only in touch gameplay. The root does not receive input; only the
 * two marked gesture regions and visible buttons can intercept a pointer.
 * Hide it behind phone/menu/dialogue/map UI, or disable just the gestures
 * when movement and camera should temporarily stop.
 */
export function TouchChapterControls(props: TouchChapterControlsProps) {
  const {
    vi, moveEnabled, controlsVisible, onMove, onLook, onInteract,
    onPhone, onMap, onMissions, onPause, showInteract = false,
    interactionLabel, onConfirm, confirmLabel, onBack, backLabel,
    onSecondary, secondaryLabel, showPhone = true, showMap = true,
    showMissions = true,
  } = props;
  const move = useRef<Gesture | null>(null);
  const look = useRef<Gesture | null>(null);
  const moveCallback = useRef(onMove);
  const gestureEnabled = moveEnabled && controlsVisible;

  useLayoutEffect(() => {
    moveCallback.current = onMove;
  }, [onMove]);

  useLayoutEffect(() => () => {
    resetMove(move, moveCallback.current);
    stopPointer(look);
  }, [gestureEnabled]);

  if (!controlsVisible) return null;

  const finishMove = (event: PointerEvent<HTMLDivElement>) => {
    if (move.current?.id !== event.pointerId) return;
    event.stopPropagation();
    resetMove(move, onMove);
  };
  const finishLook = (event: PointerEvent<HTMLDivElement>) => {
    if (look.current?.id !== event.pointerId) return;
    event.stopPropagation();
    stopPointer(look);
  };

  return (
    <div className="touch-chapter-controls" data-testid="touch-chapter-controls">
      {gestureEnabled && (
        <>
          <div
            aria-hidden="true"
            className="touch-chapter-controls__stick"
            data-testid="touch-joystick"
            onPointerDown={(event) => { claimPointer(event, move); }}
            onPointerMove={(event) => {
              const drag = move.current;
              if (!drag || drag.id !== event.pointerId) return;
              event.preventDefault();
              event.stopPropagation();
              const x = event.clientX - drag.x;
              const y = event.clientY - drag.y;
              const distance = Math.hypot(x, y);
              const visualScale = distance > drag.radius ? drag.radius / distance : 1;
              drag.target.style.setProperty("--stick-x", `${x * visualScale}px`);
              drag.target.style.setProperty("--stick-y", `${y * visualScale}px`);
              const amount = Math.max(0, (Math.min(distance / drag.radius, 1) - DEAD_ZONE) / (1 - DEAD_ZONE));
              const inputScale = distance > 0 ? amount / distance : 0;
              onMove(amount === 0 ? 0 : -y * inputScale, amount === 0 ? 0 : x * inputScale);
            }}
            onPointerUp={finishMove}
            onPointerCancel={finishMove}
            onLostPointerCapture={finishMove}
          >
            <span className="touch-chapter-controls__stick-knob" />
          </div>
          <div
            aria-hidden="true"
            className="touch-chapter-controls__look"
            data-testid="touch-look-zone"
            onPointerDown={(event) => { claimPointer(event, look); }}
            onPointerMove={(event) => {
              const drag = look.current;
              if (!drag || drag.id !== event.pointerId) return;
              event.preventDefault();
              event.stopPropagation();
              const dx = event.clientX - drag.x;
              const dy = event.clientY - drag.y;
              drag.x = event.clientX;
              drag.y = event.clientY;
              if (dx !== 0 || dy !== 0) onLook(dx, dy);
            }}
            onPointerUp={finishLook}
            onPointerCancel={finishLook}
            onLostPointerCapture={finishLook}
          />
        </>
      )}
      <div className="touch-chapter-controls__tools" role="group" aria-label={vi ? "Điều khiển trò chơi" : "Game controls"}>
        <button type="button" className="touch-chapter-controls__button touch-chapter-controls__pause" aria-label={vi ? "Tạm dừng" : "Pause"} onClick={onPause}>
          <Pause aria-hidden="true" />
        </button>
        {showMap && (
          <button type="button" className="touch-chapter-controls__button touch-chapter-controls__map" aria-label={vi ? "Bản đồ" : "Map"} onClick={onMap}>
            <Map aria-hidden="true" />
          </button>
        )}
        {showPhone && (
          <button type="button" className="touch-chapter-controls__button touch-chapter-controls__phone" aria-label={vi ? "Điện thoại" : "Phone"} onClick={onPhone}>
            <Smartphone aria-hidden="true" />
          </button>
        )}
        {showMissions && (
          <button type="button" className="touch-chapter-controls__button touch-chapter-controls__missions" aria-label={vi ? "Nhiệm vụ" : "Missions"} onClick={onMissions}>
            <ListTodo aria-hidden="true" />
          </button>
        )}
        {(onBack || onSecondary || onConfirm || showInteract) && (
          <div className="touch-chapter-controls__actions">
            {onBack && (
              <button type="button" className="touch-chapter-controls__button" aria-label={backLabel ?? (vi ? "Quay lại" : "Back")} onClick={onBack}>
                <ArrowLeft aria-hidden="true" />
              </button>
            )}
            {onSecondary && (
              <button type="button" className="touch-chapter-controls__button" aria-label={secondaryLabel ?? (vi ? "Kiểm tra" : "Inspect")} onClick={onSecondary}>
                <Scan aria-hidden="true" />
              </button>
            )}
            {onConfirm && (
              <button
                type="button"
                className={`touch-chapter-controls__button${showInteract ? "" : " touch-chapter-controls__primary"}`}
                aria-label={confirmLabel ?? (vi ? "Xác nhận" : "Confirm")}
                onClick={onConfirm}
              >
                <Check aria-hidden="true" />
              </button>
            )}
            {showInteract && (
              <button
                type="button"
                className="touch-chapter-controls__button touch-chapter-controls__primary"
                aria-label={interactionLabel ?? (vi ? "Tương tác" : "Interact")}
                onClick={onInteract}
              >
                <Hand aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
