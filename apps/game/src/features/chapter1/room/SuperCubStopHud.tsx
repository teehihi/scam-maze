import { useEffect, useState } from "react";
import { ChoicePill } from "../../../components/ui/ChoicePill";
import type { ActiveStoryNpcDialogue } from "../../testbus/openworld/simulation/storyNpcs";
import { DRIVER_TAKE_RIDE } from "./chapterSuperCubDialogue";

interface Props {
  language: "vi" | "en";
  dialogue: ActiveStoryNpcDialogue;
  onSelectReply?: (index: number) => void;
  onClose?: () => void;
}

/** Direct roadside speech is one complete, unquoted subtitle, not a typed message. */
export function SuperCubStopHud({ language, dialogue, onSelectReply, onClose }: Props) {
  const [index, setIndex] = useState(0);
  const replies = dialogue.closing ? [] : dialogue.turn.replies;
  const count = replies.length;
  const vi = language === "vi";
  const waitingToBoard = dialogue.closing && dialogue.askedReplyIds.at(-1) === DRIVER_TAKE_RIDE;
  useEffect(() => { setIndex(0); }, [dialogue.lineKey, count]);
  useEffect(() => {
    if (!count) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.code === "ArrowUp" || event.code === "ArrowDown") {
        event.preventDefault();
        const direction = event.code === "ArrowDown" ? 1 : -1;
        setIndex((value) => (value + direction + count) % count);
      } else if ((event.code === "Enter" || event.code === "NumpadEnter") &&
          !(event.target instanceof HTMLElement && event.target.closest("button"))) {
        event.preventDefault();
        onSelectReply?.(Math.min(index, count - 1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [count, index, onSelectReply]);

  return <>
    <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 bottom-0 z-30 h-[38vh] bg-gradient-to-t from-black/90 via-black/60 to-transparent" />
    <div data-testid="cinema-npc-dialogue" className="pointer-events-none fixed inset-x-0 bottom-5 z-40 flex flex-col items-center gap-3 px-5 sm:px-6">
      {(count > 0 || (dialogue.closing && !waitingToBoard)) && (
        <ul aria-label={vi ? "Câu trả lời" : "Replies"} data-testid="cinema-reply-list" className="pointer-events-auto flex w-full max-w-md flex-col gap-2 sm:mr-[clamp(0rem,6vw,6rem)] sm:self-end">
          {dialogue.closing
            ? <li><ChoicePill selected keyHint="E" onClick={() => onClose?.()}>{vi ? "Tiếp tục" : "Continue"}</ChoicePill></li>
            : replies.map((reply, i) => <li key={reply.id}>
                <ChoicePill selected={i === index} onPointerEnter={() => setIndex(i)} onFocus={() => setIndex(i)} onClick={() => onSelectReply?.(i)}>
                  {reply.label[language]}
                </ChoicePill>
              </li>)}
        </ul>
      )}
      <div className="w-full max-w-3xl text-center [text-shadow:0_2px_6px_#000,0_0_14px_#000]">
        {dialogue.lastPlayerReply && <p className="mb-1 text-xs text-white/75">
          <span className="mr-2 font-semibold text-sky-200">Alex</span>{dialogue.lastPlayerReply[language]}
        </p>}
        <p className="mb-1 text-[11px] font-bold uppercase tracking-widest text-lavender">{dialogue.turn.speaker[language]}</p>
        <p role="status" data-testid="super-cub-direct-subtitle" className="text-pretty whitespace-normal text-base leading-snug text-white">
          {dialogue.currentText[language]}
        </p>
        {dialogue.activeInsight && !dialogue.closing && <p className="mt-2 text-xs text-amber-100/85">
          {dialogue.activeInsight[language]}
        </p>}
      </div>
    </div>
  </>;
}
