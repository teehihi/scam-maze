import { ChevronLeft, ChevronRight, VolumeX, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { RADIO_STATIONS, nextRadioStation, type RadioLabel, type RadioStation } from "../../../roomv2/game/radioTracks";
import "./radioPicker.css";

interface Props {
  station: RadioStation;
  saved: RadioStation;
  muted: boolean;
  onSelect: (station: RadioStation) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

export function RadioPicker({ station, saved, muted, onSelect, onConfirm, onCancel }: Props) {
  const { t } = useTranslation("chapter1");
  const label = (value: RadioLabel | null) => value === null ? t("radio.unknownCredit") : typeof value === "string" ? value : t(value.key);
  const current = RADIO_STATIONS.find(({ id }) => id === station);
  const visualFocus = current?.id ?? (saved === "off" ? undefined : saved) ?? RADIO_STATIONS[0].id;
  const focusIndex = RADIO_STATIONS.findIndex(({ id }) => id === visualFocus);
  const radius = RADIO_STATIONS.length >= 5 ? 2 : 1;
  const visible = Array.from({ length: radius * 2 + 1 }, (_, i) => RADIO_STATIONS[(focusIndex + i - radius + RADIO_STATIONS.length) % RADIO_STATIONS.length]);
  return (
    <>
      <div className="chapter-radio__backdrop" data-testid="chapter-radio-backdrop" aria-hidden="true" />
      <section
        aria-label={t("radio.title")}
        className="chapter-radio"
        data-testid="chapter-radio-picker"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h2 className="chapter-radio__eyebrow"><span aria-hidden="true" />{t("radio.collection")}<span aria-hidden="true" /></h2>
        <div className="chapter-radio__rail">
          <button type="button" aria-label={t("radio.previous")} className="chapter-radio__arrow" onClick={() => onSelect(nextRadioStation(station, -1))}><ChevronLeft size={24} aria-hidden="true" /></button>
          {visible.map((track, slot) => (
            <button
              key={slot}
              type="button"
              aria-label={label(track.title)}
              aria-pressed={track.id === station}
              onClick={() => onSelect(track.id)}
              className={`chapter-radio__cover ${track.id === station ? "chapter-radio__cover--active" : ""}`}
            >
              <img src={track.cover} alt="" draggable={false} width="192" height="192" />
            </button>
          ))}
          <button type="button" aria-label={t("radio.next")} className="chapter-radio__arrow" onClick={() => onSelect(nextRadioStation(station, 1))}><ChevronRight size={24} aria-hidden="true" /></button>
        </div>
        <div aria-live="polite" aria-atomic="true" className="chapter-radio__now">
          <span className="chapter-radio__title" data-testid="chapter-radio-station">{current ? label(current.title) : t("radio.off")}</span>
          {current ? (
            <>
              <p className="chapter-radio__credit"><span>{t("radio.author")}</span>{label(current.author)}</p>
              <p className="chapter-radio__credit"><span>{t("radio.performer")}</span>{label(current.performer)}</p>
              {muted && <span className="chapter-radio__state">{t("radio.muted")}</span>}
              {!muted && current.temporary && <span className="chapter-radio__state">{t("radio.temporary")}</span>}
            </>
          ) : <p className="chapter-radio__credit">{t("radio.ambience")}</p>}
        </div>
        <div className="chapter-radio__actions">
          <button type="button" onClick={() => onSelect("off")} aria-pressed={station === "off"}><VolumeX size={13} aria-hidden="true" />{t("radio.off")}</button>
          <button type="button" aria-keyshortcuts="Enter" onClick={onConfirm}><kbd aria-hidden="true">Enter</kbd>{t("radio.confirm")}</button>
          <button type="button" aria-keyshortcuts="Escape" onClick={onCancel}><X size={13} aria-hidden="true" />{t("radio.cancel")}</button>
        </div>
      </section>
    </>
  );
}
