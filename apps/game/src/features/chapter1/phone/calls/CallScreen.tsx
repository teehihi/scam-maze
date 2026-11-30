// A contact call uses the phone for call state and controls, never as a transcript. The latest
// spoken line and the player's reply choices render in the world, outside the phone's glass.
import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PhoneOff } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { DeviceItemView } from "../../../../game/narrative/device";
import { useGameLocale } from "../../../../i18n/useGameLocale";
import { formatCallDuration } from "../../call/callTimer";
import { playLineVoice, stopLineVoice } from "../../device/lineVoice";
import { useLineVoiceKey } from "../../device/useLineVoice";
import { mission01LineVoiceUrl } from "../../voice/mission01Voice";
import { mission02VoiceUrl } from "../../voice/mission02Voice";
import { DeviceCallDialogue } from "./DeviceCallDialogue";
import { availableOpener, callTurns, OPENING_ACTION } from "./callModel";
import "./contactCall.css";

/** How long an outgoing line rings before it picks up. */
export const RING_MS = 1600;

export interface DeviceCallSettings {
  soundEnabled: boolean;
  subtitlesEnabled: boolean;
  englishVoiceFallback?: boolean;
  paused: boolean;
}

export interface CallScreenProps {
  contact: DeviceItemView;
  onUseItem: (itemId: string, actionId: string) => void;
  onLeave: () => void;
  ringMs?: number;
  answered?: boolean;
  dialogueHost?: HTMLElement | null;
  settings?: DeviceCallSettings;
}

type Phase = "ringing" | "connected" | "ended";

export const CallScreen: React.FC<CallScreenProps> = ({
  contact, onUseItem, onLeave, ringMs = RING_MS, answered = false, dialogueHost, settings,
}) => {
  const { t } = useTranslation("chapter1");
  const locale = useGameLocale();
  const sound = settings?.soundEnabled ?? true;
  const englishFallback = settings?.englishVoiceFallback ?? false;
  const paused = settings?.paused ?? false;
  const [phase, setPhase] = useState<Phase>(answered ? "connected" : "ringing");
  const [seconds, setSeconds] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const openedAttempt = useRef(-1);
  const selected = useRef<string | null>(null);
  const useRefAction = useRef(onUseItem);
  useRefAction.current = onUseItem;
  const latest = useRef(contact);
  latest.current = contact;
  const lines = contact.conversation;
  const [shown, setShown] = useState(lines.length);
  const initialShown = useRef(lines.length);
  const playedVoice = useRef<string | null>(null);

  useEffect(() => {
    if (phase !== "ringing" || paused) return undefined;
    const timer = window.setTimeout(() => setPhase("connected"), ringMs);
    return () => window.clearTimeout(timer);
  }, [phase, ringMs, paused]);

  useEffect(() => {
    if (phase !== "connected" || paused) return undefined;
    if (openedAttempt.current !== attempt) {
      openedAttempt.current = attempt;
      if (availableOpener(latest.current)) useRefAction.current(latest.current.id, OPENING_ACTION);
    }
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [phase, attempt, paused]);

  const line = phase === "connected" && shown > initialShown.current ? lines[shown - 1] : undefined;
  const lineKey = line?.key ?? null;
  const spokenKey = useLineVoiceKey();
  useEffect(() => {
    if (phase !== "connected" || paused || shown >= lines.length || (lineKey !== null && lineKey === spokenKey)) {
      return undefined;
    }
    // Render each line on its own, even when a single turn contains both sides. Dwell for
    // readability if a clip is missing; let a real recording finish before replacing its subtitle.
    const dwell = line ? Math.min(2400, 800 + line.text.length * 11) : 120;
    const timer = window.setTimeout(() => setShown(shown + 1), dwell);
    return () => window.clearTimeout(timer);
  }, [phase, paused, shown, lines.length, line, lineKey, spokenKey]);
  useEffect(() => {
    if (!sound) { playedVoice.current = null; stopLineVoice(); return; }
    // Alex is voiced only in internal monologue, never in conversations. His greeting and
    // chosen replies are text, even if the transcript still carries a legacy voice ID.
    if (line?.speaker !== "other" || paused) return;
    const clipUrl = mission02VoiceUrl(line.voiceId, locale, englishFallback) ?? mission01LineVoiceUrl(line.key, locale);
    if (playedVoice.current === clipUrl) return;
    playedVoice.current = clipUrl;
    void playLineVoice(line.key, line.text, locale, clipUrl, { synthetic: false });
    // Never restart a partially heard line on pause/resume: the shared line engine already holds it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lineKey, sound, locale, englishFallback, paused]);

  useEffect(() => () => stopLineVoice(), []);

  const end = () => {
    stopLineVoice();
    setPhase("ended");
  };
  const callAgain = () => {
    initialShown.current = contact.conversation.length;
    setShown(contact.conversation.length);
    selected.current = null;
    setSeconds(0);
    setAttempt((value) => value + 1);
    setPhase("ringing");
  };

  const settled = shown >= lines.length;
  const turns = phase === "connected" && settled ? callTurns(contact) : [];
  const choose = (id: string) => {
    if (paused || phase !== "connected" || !settled || selected.current === id ||
        !callTurns(latest.current).some((action) => action.id === id && action.available)) return;
    selected.current = id;
    stopLineVoice();
    useRefAction.current(latest.current.id, id);
  };
  const visibleLine = line && ((settings?.subtitlesEnabled ?? true) || lineKey !== spokenKey) ? line : undefined;
  const duration = formatCallDuration(seconds);
  const exhausted = settled && turns.length === 0 && line === undefined;
  const showExternal = phase === "connected" && (visibleLine || turns.length > 0 || exhausted);
  return (
    <section
      className="device-contact-call"
      data-testid="call-screen" data-phase={phase}
      aria-label={t("phone.dialer.callWith", { name: contact.title })}
    >
      <header className="device-contact-call-id">
        {phase === "ringing" ? (
          <p className="device-contact-call-status" data-testid="call-status" role="status">{t("phone.dialer.dialing")}</p>
        ) : (
          <time dateTime={duration.iso} role="timer" aria-label={t("phone.call.duration")} data-testid="call-duration" tabIndex={-1}>{duration.text}</time>
        )}
        <h3>{contact.title}</h3>
      </header>

      <div className="device-contact-call-controls">
        {phase !== "ended" ? (
          <button
            type="button" onClick={end} disabled={paused} data-testid="call-end"
            className="device-contact-call-hangup"
            aria-label={t("phone.call.hangUp")}
          >
            <span aria-hidden="true"><PhoneOff size={23} /></span>
            <small aria-hidden="true">{t("phone.call.hangUp")}</small>
          </button>
        ) : (
          <>
            <p className="device-contact-call-status" data-testid="call-ended-note" role="status">{t("phone.dialer.endedLong", { name: contact.title, time: duration.text })}</p>
            <div className="device-contact-call-ended-actions">
              <button type="button" onClick={callAgain} data-testid="call-again">{t("phone.dialer.callAgain")}</button>
              <button type="button" onClick={onLeave} data-testid="call-leave">{t("phone.dialer.backToContacts")}</button>
            </div>
          </>
        )}
      </div>
      {dialogueHost && showExternal && createPortal(
        <DeviceCallDialogue
          contact={contact} paused={paused} line={visibleLine} turns={turns}
          exhausted={exhausted}
          onChoose={choose} activeKey={lineKey}
        />,
        dialogueHost,
      )}
    </section>
  );
};
