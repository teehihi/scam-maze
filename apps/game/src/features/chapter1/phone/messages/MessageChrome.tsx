import { ChevronLeft, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import { avatarColor } from "../../room/desktop/desktopTheme";

export function ChatAvatar({ name, compact = false }: { name: string; compact?: boolean }) {
  return (
    <span aria-hidden="true" className={`messages-avatar${compact ? " messages-avatar--compact" : ""}`}
      style={compact ? { backgroundColor: avatarColor(name) } : undefined}>
      {compact ? name.trim().charAt(0).toLocaleUpperCase() : <UserRound size={25} strokeWidth={2.6} />}
    </span>
  );
}

export function MessagesBack({ label, onBack }: { label: string; onBack: () => void }) {
  return <button type="button" className="messages-back" aria-label={label} title={label} onClick={onBack}>
    <span aria-hidden="true"><ChevronLeft size={17} strokeWidth={2.5} /></span>
  </button>;
}

export function MessageHeader({ name, backLabel, onBack, closeControl }: {
  name: string; backLabel: string; onBack: () => void; closeControl?: ReactNode;
}) {
  return (
    <header className="messages-header">
      <MessagesBack label={backLabel} onBack={onBack} />
      <div className="messages-identity">
        <ChatAvatar name={name} />
        <div className="messages-contact">
          <h3>{name}</h3>
        </div>
      </div>
      <div className="messages-close">{closeControl}</div>
    </header>
  );
}
