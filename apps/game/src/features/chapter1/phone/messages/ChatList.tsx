// The list of conversations: the newest first, with an avatar, the name, the last line, its time and
// an unread mark. Opening a conversation reads it (the parent dispatches the open action).
import React, { useEffect, useRef } from "react";
import { ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { DeviceAppId } from "../../../../game/narrative/types";
import type { DeviceItemView } from "../../../../game/narrative/device";
import type { Tx } from "../../device/deviceFormat";
import { ChatAvatar } from "./MessageChrome";
import { clockLabel, lastActivity, sortChats } from "./chatModel";

export interface ChatListProps {
  chats: readonly DeviceItemView[];
  onOpen: (item: DeviceItemView) => void;
  /** Tells which list is on screen (see `DeviceApp`); null when it is closed. */
  onView?: (view: { app: DeviceAppId; itemIds: readonly string[] } | null) => void;
}

/** Text of the row: the last line, with "You:" in front of Alex's own line. */
function preview(item: DeviceItemView, t: Tx): string {
  const last = item.conversation.at(-1);
  if (last === undefined) return item.body;
  return last.speaker === "alex" ? t("phone.chat.previewYou", { text: last.text }) : last.text;
}

export const ChatList: React.FC<ChatListProps> = ({ chats, onOpen, onView }) => {
  const { t: translate } = useTranslation("chapter1");
  const t = translate as unknown as Tx;
  const sorted = sortChats(chats);
  const onViewRef = useRef(onView);
  onViewRef.current = onView;
  const ids = sorted.map((item) => item.id).join("|");
  useEffect(() => {
    onViewRef.current?.({ app: "messages", itemIds: ids === "" ? [] : ids.split("|") });
    return () => onViewRef.current?.(null);
  }, [ids]);
  if (sorted.length === 0) return null;
  return (
    <section aria-label={t("phone.chat.listHeading")} data-testid="device-app-messages">
      <ul className="messages-rows">
        {sorted.map((item) => {
          const unread = item.tracksUnread && !item.read;
          return (
            <li key={item.id}>
              <button type="button" data-testid={`device-row-${item.id}`} onClick={() => onOpen(item)} className="messages-row">
                <span className="messages-unread" data-unread={unread || undefined} aria-hidden="true" />
                <ChatAvatar name={item.title} compact />
                <span className="messages-row-copy">
                  <span className="messages-row-title">
                    <strong>{item.title}</strong>
                    <span>{clockLabel(lastActivity(item))} <ChevronRight size={13} aria-hidden="true" /></span>
                  </span>
                  <span className="line-clamp-2">{preview(item, t)}</span>
                </span>
                {unread && <span className="sr-only">{t("device.unreadMark")}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
};
