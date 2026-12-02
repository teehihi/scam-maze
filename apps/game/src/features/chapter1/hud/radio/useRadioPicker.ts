import { useCallback, useEffect, useRef, useState } from "react";
import {
  nextRadioStation, radioStationFromStorage, rememberRadioStation, type RadioStation,
} from "../../../roomv2/game/radioTracks";

export const RADIO_KEY = "R";
const KEYS: ReadonlySet<string> = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Enter", "Escape"]);

export function useRadioPicker(enabled: boolean, canOpen: boolean, play: (station: RadioStation) => void) {
  const [saved, setSaved] = useState(radioStationFromStorage);
  const [preview, setPreview] = useState<RadioStation | null>(null);
  const current = useRef<RadioStation | null>(null);
  const confirmed = useRef(saved);
  const select = useCallback((station: RadioStation | null) => {
    current.current = station;
    setPreview(station);
    play(station ?? confirmed.current);
  }, [play]);
  const toggle = useCallback(() => {
    if (!canOpen) return;
    select(current.current === null ? confirmed.current : null);
  }, [canOpen, select]);
  const commit = useCallback(() => {
    if (current.current === null) return;
    const station = current.current;
    confirmed.current = station;
    setSaved(station);
    rememberRadioStation(station);
    select(null);
  }, [select]);
  const cancel = useCallback(() => select(null), [select]);

  useEffect(() => {
    if (enabled) play(current.current ?? confirmed.current);
  }, [enabled, play]);
  useEffect(() => {
    if (!canOpen && current.current !== null) cancel();
  }, [canOpen, cancel]);

  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing || event.defaultPrevented) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest("input, textarea, select"))) return;
      if (canOpen && (event.code === `Key${RADIO_KEY}` ||
        ((!event.code || event.code === "Unidentified") && event.key.toUpperCase() === RADIO_KEY))) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!event.repeat) toggle();
        return;
      }
      const active = current.current;
      if (!canOpen || active === null || !KEYS.has(event.key)) return;
      // Capture only the radio's keys. WASD, aiming and other controls remain in the engine.
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.repeat) return;
      if (event.key === "Enter") commit();
      else if (event.key === "Escape") cancel();
      else select(nextRadioStation(active, event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1));
    };
    window.addEventListener("keydown", handle, true);
    return () => window.removeEventListener("keydown", handle, true);
  }, [canOpen, cancel, commit, select, toggle]);

  return { selection: preview, saved, select, toggle, commit, cancel };
}
