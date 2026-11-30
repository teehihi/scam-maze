// The Messages app: the conversation list, a conversation, and the phone's own messages (voicemail
// notes and call summaries that carry evidence). Opening a conversation reads it; the screen you
// leave stays as it was (the open conversation is held by the overlay).
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { EvidenceId } from "../../../../game/narrative/chapter1/ids";
import type { DeviceItemView } from "../../../../game/narrative/device";
import type { PhoneMessageView } from "../../../../game/narrative/selectors";
import type { DeviceAppProps } from "../../device/DeviceApp";
import { MessagesApp } from "../MessagesApp";
import { ChatList } from "./ChatList";
import { ChatThread } from "./ChatThread";
import "./messages.css";

export interface MessagesHubProps {
  /** The phone's own messages, without the voicemail and the call summaries. */
  storyMessages: readonly PhoneMessageView[];
  onInspectEvidence: (evidenceId: EvidenceId) => void;
  storyOpenId: string | null;
  onStoryOpen: (id: string | null) => void;
  /** The conversations of the Messages app. */
  chats: readonly DeviceItemView[];
  openChatId: string | null;
  onOpenChat: (id: string | null) => void;
  /** Opens a conversation for the first time: the core marks it read. */
  onOpenItem: (itemId: string) => void;
  onUseItem: (itemId: string, actionId: string) => void;
  closeControl?: ReactNode;
  replyHost?: HTMLDivElement | null;
  onView?: DeviceAppProps["onView"];
}

export const MessagesHub = ({
  storyMessages,
  onInspectEvidence,
  storyOpenId,
  onStoryOpen,
  chats,
  openChatId,
  onOpenChat,
  onOpenItem,
  onUseItem,
  onView,
  closeControl,
  replyHost,
}: MessagesHubProps) => {
  const { t } = useTranslation("chapter1");
  const chat = openChatId === null ? null : (chats.find((item) => item.id === openChatId) ?? null);
  const storyOpen = storyOpenId !== null && storyMessages.some((message) => message.id === storyOpenId);

  if (chat !== null && !storyOpen) {
    return <ChatThread replyHost={replyHost} key={chat.id} item={chat} onBack={() => onOpenChat(null)} onUseItem={onUseItem} closeControl={closeControl} />;
  }

  const openChat = (item: DeviceItemView) => {
    onOpenChat(item.id);
    if (!item.read) onOpenItem(item.id);
  };
  if (storyOpen) {
    return <MessagesApp messages={storyMessages} onInspectEvidence={onInspectEvidence} openId={storyOpenId} onOpen={onStoryOpen} closeControl={closeControl} />;
  }
  return (
    <div className="messages-thread">
      <div className="messages-inbox-header">
        <div className="messages-inbox-close">{closeControl}</div>
        <h3>{t("phone.chat.listHeading")}</h3>
      </div>
      <div className="messages-inbox" data-touch>
        <ChatList chats={chats} onOpen={openChat} onView={onView} />
        {(storyMessages.length > 0 || chats.length === 0) && (
          <MessagesApp messages={storyMessages} onInspectEvidence={onInspectEvidence} openId={null} onOpen={onStoryOpen} />
        )}
      </div>
    </div>
  );
};
