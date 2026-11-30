// The older story messages still record evidence on open. Their addresses stay plain text.
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Check, ChevronRight } from "lucide-react";
import type { EvidenceId } from "../../../game/narrative/chapter1/ids";
import type { PhoneMessageView } from "../../../game/narrative/selectors";
import { ChatAvatar, MessageHeader } from "./messages/MessageChrome";

interface MessagesAppProps {
  messages: readonly PhoneMessageView[];
  onInspectEvidence: (evidenceId: EvidenceId) => void;
  openId: string | null;
  onOpen: (id: string | null) => void;
  closeControl?: ReactNode;
}

export function MessagesApp({ messages, onInspectEvidence, openId, onOpen, closeControl }: MessagesAppProps) {
  const { t } = useTranslation("chapter1");
  const open = messages.find((message) => message.id === openId);

  if (open) return (
    <article className="messages-thread">
      <MessageHeader name={open.from} backLabel={t("phone.messages.backToList")} onBack={() => onOpen(null)} closeControl={closeControl} />
      <div className="messages-history">
        <div className="messages-line">
          <div className="messages-bubble" data-tail="true"><p>{open.body}</p></div>
        </div>
        {open.evidenceRecorded && <p className="messages-recorded"><Check size={14} aria-hidden="true" />{t("phone.messages.recorded")}</p>}
      </div>
    </article>
  );

  if (!messages.length) return <p className="messages-empty">{t("phone.messages.empty")}</p>;

  return (
    <ul className="messages-rows">
      {messages.map((message) => (
        <li key={message.id}>
          <button type="button" className="messages-row" onClick={() => {
            onOpen(message.id);
            if (!message.evidenceRecorded) onInspectEvidence(message.evidenceId);
          }}>
            <span className="messages-unread" data-unread={message.unread || undefined} aria-hidden="true" />
            <ChatAvatar name={message.from} compact />
            <span className="messages-row-copy">
              <span className="messages-row-title"><strong>{message.from}</strong><ChevronRight size={13} aria-hidden="true" /></span>
              <span className="line-clamp-2">{message.body}</span>
            </span>
            {message.unread && <span className="sr-only">{t("phone.messages.unread")}</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}
