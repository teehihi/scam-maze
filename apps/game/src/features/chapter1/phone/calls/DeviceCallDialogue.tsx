import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChoicePill } from "../../../../components/ui/ChoicePill";
import type { DeviceActionView, DeviceItemView } from "../../../../game/narrative/device";
import type { Tx } from "../../device/deviceFormat";

interface Props {
  contact: DeviceItemView;
  paused: boolean;
  line: DeviceItemView["conversation"][number] | undefined;
  turns: DeviceActionView[];
  exhausted: boolean;
  onChoose: (id: string) => void;
  activeKey: string | null;
}

/** One current cinematic subtitle with the same response pills as other SCAMMAZE dialogue. */
export function DeviceCallDialogue({ contact, paused, line, turns, exhausted, onChoose, activeKey }: Props) {
  const { t: translate } = useTranslation("chapter1");
  const t = translate as unknown as Tx;
  const [cursor, setCursor] = useState(0);
  const selected = turns[cursor]?.available ? cursor : turns.findIndex((action) => action.available);
  useEffect(() => setCursor(0), [activeKey]);
  useEffect(() => {
    if (paused || selected < 0) return;
    const keys = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
          event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const direction = event.key === "ArrowDown" ? 1 : -1;
        for (let diff = 1; diff < turns.length; diff++) {
          const next = (selected + diff * direction + turns.length) % turns.length;
          if (turns[next]?.available) { setCursor(next); break; }
        }
        return;
      }
      const n = /^[1-9]$/.test(event.key) ? Number(event.key) - 1 :
        (event.code === "KeyF" ? selected : -1);
      const action = turns[n];
      if (!action?.available) return;
      event.preventDefault();
      onChoose(action.id);
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [turns, selected, paused, onChoose]);

  return (
    <div className="device-call-world-dialogue" data-testid="device-call-dialogue">
      {turns.length > 0 && (
        <ul aria-label={t("phone.dialer.chooseReply")} className="device-call-reply-list" data-testid="call-turns">
          {turns.map((action, index) => {
            const blockedId = action.blocked === null ? undefined : `blocked-${contact.id}-${action.id}`;
            return (
              <li key={action.id}>
                <ChoicePill
                  selected={index === selected}
                  disabled={paused || !action.available}
                  testId={`device-action-${contact.id}-${action.id}`}
                  describedBy={blockedId}
                  onPointerEnter={() => { if (action.available) setCursor(index); }}
                  onFocus={() => setCursor(index)}
                  onClick={() => onChoose(action.id)}
                >
                  <span className="whitespace-pre-line [overflow-wrap:anywhere]">{action.spokenText?.trim() || action.label}</span>
                </ChoicePill>
                {action.blocked !== null && (
                  <p id={blockedId} className="device-call-blocked">{t(`device.blocked.${action.blocked}`)}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <div aria-live="polite" aria-atomic="true" className="device-call-subtitle" data-testid="device-call-subtitles">
        {line ? (
          <div className="device-call-caption" key={line.key} data-testid={`call-caption-${line.key}`} data-speaker={line.speaker}>
            <p className="device-call-caption-name">{line.speaker === "alex" ? t("phone.chat.you") : contact.title}</p>
            <p className="device-call-caption-line">{line.text}</p>
          </div>
        ) : exhausted ? <p className="device-call-caption-line" data-testid="call-no-script">
          {t("phone.dialer.noScript", { name: contact.title })}
        </p> : null}
      </div>
    </div>
  );
}
