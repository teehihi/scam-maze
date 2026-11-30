// Replies are chosen in the game HUD. The phone briefly shows the selected text being composed,
// then reveals the sent bubble. The game records the choice immediately.
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChoicePill } from "../../../../components/ui/ChoicePill";
import { useReducedMotion } from "../../../../components/ui/useReducedMotion";
import { ArrowUp } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { DeviceActionView, DeviceItemView } from "../../../../game/narrative/device";
import { useGameLocale } from "../../../../i18n/useGameLocale";
import { actionLabel, type Tx } from "../../device/deviceFormat";
import { messageOfferPage } from "../../room/desktop/browser/sites";
import { useDesktopNav } from "../../room/desktop/desktopNav";
import { avatarColor } from "../../room/desktop/desktopTheme";
import { LineListen } from "../../device/LineListen";
import { MessageHeader } from "./MessageChrome";
import { clockLabel, otherActions, replyActions, threadBubbles, weekdayOf } from "./chatModel";
import { useTypingReveal } from "./useTypingReveal";

// Calls retain their original avatar and are not restyled with Messages.
export function ChatAvatar({ name, size }: { name: string; size: number }) {
  return <span aria-hidden="true" className="flex shrink-0 items-center justify-center rounded-full font-bold text-white"
    style={{ width: size, height: size, background: avatarColor(name), fontSize: Math.round(size * 0.45) }}>
    {name.trim().charAt(0).toUpperCase()}
  </span>;
}

const WEEKDAY_KEYS = [
  "hud.status.weekday.1", "hud.status.weekday.2", "hud.status.weekday.3", "hud.status.weekday.4",
  "hud.status.weekday.5", "hud.status.weekday.6", "hud.status.weekday.7",
] as const;

export interface ChatThreadProps {
  item: DeviceItemView;
  onBack: () => void;
  onUseItem: (itemId: string, actionId: string) => void;
  closeControl?: ReactNode;
  replyHost?: HTMLDivElement | null;
}

const startsTimeGroup = (minute: number, previous?: number) =>
  previous === undefined || weekdayOf(minute) !== weekdayOf(previous) || minute - previous >= 5;

export function ChatThread({ item, onBack, onUseItem, closeControl, replyHost }: ChatThreadProps) {
  const { t: translate } = useTranslation("chapter1");
  const t = translate as unknown as Tx;
  const locale = useGameLocale();
  const nav = useDesktopNav();
  const reducedMotion = useReducedMotion();
  const [draft, setDraft] = useState<{ text: string; before: number } | null>(null);
  const draftInFlight = useRef(false);
  const [selected, setSelected] = useState<string | null>(null);
  const lines = draft ? item.conversation.slice(0, draft.before) : item.conversation;
  const { shown, typing } = useTypingReveal(lines);
  const bubbles = threadBubbles(item, shown);
  const settled = shown >= item.conversation.length;
  const replies = settled && !draft ? replyActions(item) : [];
  const showComposer = draft !== null || item.actions.some((action) => action.speaks) || item.conversation.some((line) => line.speaker === "alex");
  const highlighted = replies.some((action) => action.id === selected && action.available) ? selected : replies.find((action) => action.available)?.id;
  const offer = messageOfferPage(item.id);
  const address = offer ? new URL(offer.url).hostname : null;
  const linkAction = item.actions.find((action) => action.id === "open-link");
  // Only turn the exact, authored address at the end of this opening message into a control.
  // No arbitrary text or URL can trigger navigation, and there is no external href.
  const linkStart = address && item.body.endsWith(address) ? item.body.length - address.length : -1;
  const inlineLink = offer && address && linkAction && nav && linkStart > 0 && /\s/.test(item.body.charAt(linkStart - 1))
    ? { offer, address, action: linkAction, nav, start: linkStart }
    : null;
  const others = settled ? otherActions(item).filter((action) => inlineLink === null || action.id !== inlineLink.action.id) : [];
  const history = useRef<HTMLDivElement>(null);
  // On first open, keep the start of a long incoming message in view.
  const follow = useRef(item.conversation.length > 0);

  useLayoutEffect(() => {
    const list = history.current;
    if (follow.current && list) list.scrollTop = list.scrollHeight;
  }, [bubbles.length, typing, replies.length, others.length]);

  useEffect(() => {
    if (!draft) return;
    const timer = window.setTimeout(() => {
      draftInFlight.current = false;
      setDraft(null);
    }, 620);
    return () => window.clearTimeout(timer);
  }, [draft]);

  const useAction = (action: DeviceActionView) => {
    if (!action.available || draftInFlight.current) return;
    follow.current = true;
    if (action.draftText && !reducedMotion) {
      draftInFlight.current = true;
      setDraft({ text: action.draftText, before: item.conversation.length });
    }
    onUseItem(item.id, action.id);
  };

  const blockedReason = (action: DeviceActionView) => action.blocked === null ? null : {
    id: `blocked-${item.id}-${action.id}`,
    text: t(`device.blocked.${action.blocked}`),
  };

  return (
    <article className="messages-thread" data-testid={`device-item-${item.id}`} aria-label={t("phone.chat.threadLabel", { name: item.title })}>
      <MessageHeader name={item.title} backLabel={t("device.back")} onBack={onBack} closeControl={closeControl} />
      <div ref={history} className="messages-history" data-testid="conversation-history" role="log" aria-live="polite"
        onScroll={({ currentTarget }) => { follow.current = currentTarget.scrollHeight - currentTarget.scrollTop - currentTarget.clientHeight < 40; }}>
        {bubbles.map((bubble, index) => {
          const previous = bubbles[index - 1];
          const next = bubbles[index + 1];
          const divider = startsTimeGroup(bubble.atMinute, previous?.atMinute);
          const joined = !divider && previous?.side === bubble.side;
          const tail = !next || next.side !== bubble.side || startsTimeGroup(next.atMinute, bubble.atMinute);
          return (
            <Fragment key={bubble.key}>
              {divider && <p className="messages-time" data-testid="chat-time-group">
                {t(WEEKDAY_KEYS[weekdayOf(bubble.atMinute) - 1])} <span aria-hidden="true">·</span> {clockLabel(bubble.atMinute)}
              </p>}
              <div className="messages-line" data-joined={joined || undefined}
                data-testid={bubble.lineKey === null ? "chat-opening" : `conversation-line-${bubble.lineKey}`}
                data-speaker={bubble.side === "out" ? "alex" : "other"}>
                <span className="sr-only">{bubble.side === "out" ? t("phone.chat.you") : item.title} · {clockLabel(bubble.atMinute)}</span>
                <div className="messages-bubble" data-tail={tail || undefined}>
                  <p>{bubble.lineKey === null && inlineLink ? <>
                    {bubble.text.slice(0, inlineLink.start)}
                    <button type="button" className="messages-inline-link" data-testid="chat-inline-link"
                      disabled={!inlineLink.action.available && inlineLink.action.blocked !== "done"}
                      onClick={() => {
                        if (inlineLink.action.available) onUseItem(item.id, inlineLink.action.id);
                        inlineLink.nav.openBrowser({ url: inlineLink.offer.url });
                      }}>
                      {inlineLink.address}
                    </button>
                  </> : bubble.text}</p>
                </div>
                {bubble.lineKey !== null && <div className="messages-listen">
                  <LineListen lineKey={bubble.lineKey} text={bubble.text} voiceId={bubble.voiceId} />
                </div>}
              </div>
            </Fragment>
          );
        })}
        {typing && <div className="messages-line" role="status" data-testid="chat-typing" aria-label={t("phone.chat.typing", { name: item.title })}>
          <span aria-hidden="true" className="messages-bubble messages-typing" data-tail="true">
            {[0, 1, 2].map((index) => <i key={index} className="motion-safe:animate-pulse" style={{ animationDelay: `${index * 160}ms` }} />)}
          </span>
        </div>}
      </div>
      {showComposer && (
        <div className="messages-composer-strip" aria-hidden="true" data-testid="chat-composer">
          <div className="messages-composer" data-filling={draft ? "true" : undefined}>
            {draft ? <>
              <span data-testid="chat-outgoing-draft" className="messages-draft">{draft.text}</span>
              <span className="messages-send"><ArrowUp size={16} strokeWidth={2.6} /></span>
            </> : (
              <span className="messages-composer-placeholder" data-testid="chat-composer-placeholder">
                <span className="messages-composer-caret" data-blink={!reducedMotion || undefined} />
                {t("phone.chat.composerPlaceholder")}
              </span>
            )}
          </div>
        </div>
      )}
      {others.length > 0 && !draft && <footer className="messages-footer">
        <ul aria-label={t("phone.chat.actionsHeading")}>{others.map((action) => {
          const reason = blockedReason(action);
          return <li key={action.id}>
            <button type="button" className="messages-choice" disabled={!action.available} aria-describedby={reason?.id}
              data-testid={`device-action-${item.id}-${action.id}`} onClick={() => useAction(action)}>
              {actionLabel(t, locale, action)}
            </button>
            {reason && <p id={reason.id} className="messages-blocked">{reason.text}</p>}
          </li>;
        })}</ul>
      </footer>}
      {replyHost && replies.length > 0 && createPortal(
        <ul className="messages-game-replies" aria-label={t("phone.chat.replyHeading")} data-testid="chat-game-replies">
          {replies.map((action) => {
            const reason = blockedReason(action);
            return <li key={action.id}>
              <ChoicePill selected={highlighted === action.id} disabled={!action.available}
                describedBy={reason?.id} testId={`device-action-${item.id}-${action.id}`}
                onPointerEnter={() => setSelected(action.id)} onFocus={() => setSelected(action.id)}
                onClick={() => useAction(action)}>
                {action.draftText ?? actionLabel(t, locale, action)}
              </ChoicePill>
              {reason && <p id={reason.id} className="messages-blocked">{reason.text}</p>}
            </li>;
          })}
        </ul>, replyHost)}
    </article>
  );
}
