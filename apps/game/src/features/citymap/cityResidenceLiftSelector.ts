import { RESIDENCE_LEVELS, type Level } from "./cityResidencePlan";

const levels = [...RESIDENCE_LEVELS].reverse();

type LiftSelectorOptions = {
  current: Level;
  title: string;
  hint: string;
  currentLabel: string;
  label: (level: Level) => string;
  onSelect: (level: Level) => boolean;
  onClose: () => void;
};

/** A cab-local choice surface. Keep pointer lock; looking back at and clicking the COP still works. */
export function openResidenceLiftSelector(options: LiftSelectorOptions): () => void {
  const previous = document.activeElement;
  const dialog = document.createElement("section");
  dialog.dataset.residenceLiftSelector = "";
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.setAttribute("aria-label", options.title);
  dialog.tabIndex = -1;
  dialog.style.cssText = "position:fixed;z-index:1500;left:50%;top:50%;transform:translate(-50%,-50%);width:min(23rem,calc(100vw - 2rem));padding:1.1rem;box-sizing:border-box;color:#f6f5ef;background:#161b1deF;border:1px solid #788489;border-radius:.65rem;box-shadow:0 12px 36px #0009;font:inherit;pointer-events:auto";

  const title = document.createElement("h2");
  title.textContent = options.title;
  title.style.cssText = "font-size:1.13rem;margin:0 0 .7rem;letter-spacing:.015em";
  const hint = document.createElement("p");
  hint.textContent = options.hint;
  hint.style.cssText = "font-size:.82rem;color:#d1dbdc;margin:.85rem 0 0";
  dialog.append(title);
  let selected = levels.findIndex(level => level.id === options.current.id);
  let closed = false;
  const buttons: HTMLButtonElement[] = [];
  const sync = () => buttons.forEach((button, index) => {
    const active = selected === index;
    button.tabIndex = active ? 0 : -1;
    button.style.background = active ? "#daede0" : "#292f31";
    button.style.color = active ? "#10291c" : "#f0f2ef";
    button.style.borderColor = active ? "#daede0" : "#596468";
    if (active) button.focus({ preventScroll: true });
  });
  const close = () => {
    if (closed) return;
    closed = true;
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("blur", close);
    dialog.remove();
    if (previous instanceof HTMLElement && previous.isConnected && previous !== document.body)
      previous.focus({ preventScroll: true });
    options.onClose();
  };
  const confirm = () => { if (options.onSelect(levels[selected])) close(); };
  function onKey(event: KeyboardEvent) {
    const { code, repeat } = event;
    if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Enter", "NumpadEnter", "Escape", "Space", "Tab",
      "KeyW", "KeyA", "KeyS", "KeyD", "KeyE"].includes(code)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    // The same keys must not reach either the standalone or Chapter 1 movement handlers.
    if (code === "ArrowUp" || code === "ArrowDown" || code === "Tab") {
      const delta = (code === "ArrowUp" || code === "Tab" && event.shiftKey) ? -1 : 1;
      selected = code === "Tab"
        ? (selected + delta + levels.length) % levels.length
        : Math.max(0, Math.min(levels.length - 1, selected + delta));
      sync();
    } else if ((code === "Enter" || code === "NumpadEnter" || code === "Space") && !repeat) confirm();
    else if (code === "Escape") close();
  }
  levels.forEach((level, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = options.label(level);
    if (level.id === options.current.id) {
      button.textContent += ` · ${options.currentLabel}`;
      button.setAttribute("aria-current", "location");
    }
    button.style.cssText = "display:block;width:100%;border:1px solid;border-radius:.4rem;padding:.55rem .68rem;margin:.28rem 0;text-align:left;font:inherit;cursor:pointer";
    button.addEventListener("click", () => { selected = index; confirm(); });
    buttons.push(button);
    dialog.append(button);
  });
  dialog.append(hint);
  document.body.append(dialog);
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("blur", close);
  sync();
  return close;
}
