// A contact call uses the phone for call state and controls, never as a transcript. The latest
// spoken line and the player's reply choices render in the world, outside the phone's glass.
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PhoneOff } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { DeviceItemView } from "../../../../game/narrative/device";
import { useGameLocale } from "../../../../i18n/useGameLocale";
import { formatCallDuration } from "../../call/callTimer";
import { playLineVoice, stopLineVoice, type LineVoiceResult } from "../../device/lineVoice";
import { useLineVoiceKey } from "../../device/useLineVoice";
import { mission01LineVoiceUrl } from "../../voice/mission01Voice";
import { mission02VoiceUrl } from "../../voice/mission02Voice";
import { DeviceCallDialogue } from "./DeviceCallDialogue";
import { availableOpener, callTurns, OPENING_ACTION } from "./callModel";
import "./contactCall.css";

/** How long an outgoing line rings before it picks up. */
export const RING_MS = 1600;
/** Time to ask Minh the optional question after his opening line. */
export const MINH_REPLY_WINDOW_MS = 6500;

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
  onCallActiveChange?: (active: boolean) => void;
}

type Phase = "ringing" | "connected" | "ended";

export const CallScreen: React.FC<CallScreenProps> = ({
  contact, onUseItem, onLeave, ringMs = RING_MS, answered = false, dialogueHost, settings, onCallActiveChange,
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
  const [voiceResult, setVoiceResult] = useState<{ request: string; result: LineVoiceResult } | null>(null);
  const isMinhCall = contact.id === "contact.minh";

  const active = phase !== "ended";
  useLayoutEffect(() => {
    // Reserve foreground voice before the opener's passive effect dispatches the story action.
    if (!active) return;
    onCallActiveChange?.(true);
    return () => onCallActiveChange?.(false);
  }, [active, onCallActiveChange]);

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
  const clipUrl = line?.speaker === "other" && sound
    ? (mission02VoiceUrl(line.voiceId, locale, englishFallback) ?? mission01LineVoiceUrl(line.key, locale))
    : null;
  const voiceRequest = clipUrl === null ? null : `${lineKey}\0${clipUrl}`;
  const voiceBusy = voiceRequest !== null && (voiceResult?.request !== voiceRequest || lineKey === spokenKey);
  const voicePlayed = voiceRequest !== null && voiceResult?.request === voiceRequest && voiceResult.result === "clip";
  const dwell = line ? Math.min(2400, 800 + line.text.length * 11) : 120;
  useEffect(() => {
    if (phase !== "connected" || paused || shown >= lines.length || (lineKey !== null && lineKey === spokenKey) ||
        (isMinhCall && voiceBusy)) {
      return undefined;
    }
    // Render each line on its own, even when a single turn contains both sides. Dwell for
    // readability if a clip is missing; let a real recording finish before replacing its subtitle.
    const timer = window.setTimeout(() => setShown(shown + 1), dwell);
    return () => window.clearTimeout(timer);
  }, [phase, paused, shown, lines.length, lineKey, spokenKey, dwell, isMinhCall, voiceBusy]);
  const lineText = line?.text;
  useEffect(() => {
    if (!sound) { setVoiceResult(null); stopLineVoice(); return; }
    // Alex is voiced only in internal monologue, never in conversations. His greeting and
    // chosen replies are text, even if the transcript still carries a legacy voice ID.
    if (lineKey === null || lineText === undefined || clipUrl === null || voiceRequest === null) return;
    const controller = new AbortController();
    void playLineVoice(lineKey, lineText, locale, clipUrl, { synthetic: false, signal: controller.signal }).then((result) => {
      if (!controller.signal.aborted) setVoiceResult({ request: voiceRequest, result });
    });
    // A game hold is handled by the shared channel; it must not restart a partially heard line.
    return () => controller.abort();
  }, [lineKey, lineText, sound, locale, clipUrl, voiceRequest]);

  useEffect(() => () => stopLineVoice(), []);

  const end = useCallback(() => {
    stopLineVoice();
    setPhase("ended");
  }, []);
  const callAgain = () => {
    initialShown.current = contact.conversation.length;
    setShown(contact.conversation.length);
    selected.current = null;
    setVoiceResult(null);
    setSeconds(0);
    setAttempt((value) => value + 1);
    setPhase("ringing");
  };

  const settled = shown >= lines.length;
  const turns = phase === "connected" && settled && (!isMinhCall || !voiceBusy) ? callTurns(contact) : [];
  const canAskMinh = turns.some((action) => action.available);
  useEffect(() => {
    if (!isMinhCall || phase !== "connected" || paused || !settled || voiceBusy || openedAttempt.current !== attempt) return;
    // If the opener has just been dispatched, wait for its first new transcript line.
    if (!lineKey && availableOpener(latest.current)) return;
    if (canAskMinh) {
      const timer = window.setTimeout(end, MINH_REPLY_WINDOW_MS);
      return () => window.clearTimeout(timer);
    }
    if (voicePlayed) {
      end();
      return;
    }
    // Missing/muted audio should not strand the call or flash away its final subtitle.
    const timer = window.setTimeout(end, dwell);
    return () => window.clearTimeout(timer);
  }, [isMinhCall, phase, paused, settled, voiceBusy, lineKey, canAskMinh, voicePlayed, attempt, dwell, end]);
  const choose = (id: string) => {
    if (paused || phase !== "connected" || !settled || (isMinhCall && voiceBusy) || selected.current === id ||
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
