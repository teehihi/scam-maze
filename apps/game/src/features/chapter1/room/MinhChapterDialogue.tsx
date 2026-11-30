import { useEffect, useRef, useState } from "react";
import { ChoicePill } from "../../../components/ui/ChoicePill";
import type { ActiveStoryNpcDialogue } from "../../testbus/openworld/simulation/storyNpcs";

/** Preserve the original reply index the NPC runtime expects, without reprompting an answered question. */
export function minhChapterReplyOptions(dialogue: ActiveStoryNpcDialogue) {
  if (dialogue.closing || dialogue.askedReplyIds.length > 0) return [];
  return dialogue.turn.replies.map((reply, index) => ({ reply, index }));
}

export function MinhChapterDialogue({ dialogue, language, onSelectReply, onClose }: {
  dialogue: ActiveStoryNpcDialogue;
  language: "vi" | "en";
  onSelectReply?: (index: number) => void;
  onClose?: () => void;
}) {
  const vi = language === "vi";
  const options = minhChapterReplyOptions(dialogue);
  const closing = dialogue.closing || dialogue.askedReplyIds.length > 0;
  const [selection, setSelection] = useState(0);
  const latest = useRef({ options, selection, onSelectReply });
  latest.current = { options, selection, onSelectReply };
  useEffect(() => setSelection(0), [dialogue.lineKey]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const { options, selection, onSelectReply } = latest.current;
      if (options.length === 0 || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.code === "ArrowDown" || event.code === "ArrowUp") {
        event.preventDefault();
        setSelection((Math.min(selection, options.length - 1) + options.length + (event.code === "ArrowDown" ? 1 : -1)) % options.length);
      } else if ((event.code === "Enter" || event.code === "NumpadEnter") &&
        !(event.target instanceof HTMLElement && event.target.closest("button"))) {
        event.preventDefault();
        onSelectReply?.(options[Math.min(selection, options.length - 1)].index);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <section className="pointer-events-none fixed inset-x-0 bottom-0 z-40 bg-gradient-to-t from-[#0c0912]/95 via-[#0c0912]/70 to-transparent px-4 pb-5 pt-10 sm:px-10"
      aria-label={dialogue.turn.speaker[language]} data-testid={"chapter-" + dialogue.npcId + "-dialogue"}>
      <div className="mx-auto flex w-full max-w-4xl flex-col items-center gap-3">
        {!closing && options.length > 0 && (
          <ul className="pointer-events-auto m-0 grid w-full max-w-[22rem] list-none gap-2 self-center p-0 sm:self-end"
            aria-label={vi ? "Câu trả lời" : "Replies"} data-testid={"chapter-" + dialogue.npcId + "-replies"}>
            {options.map(({ reply, index }, visibleIndex) => (
              <li key={reply.id}>
                <ChoicePill
                  selected={visibleIndex === Math.min(selection, options.length - 1)}
                  onClick={() => onSelectReply?.(index)}
                  onFocus={() => setSelection(visibleIndex)}
                  onPointerEnter={() => setSelection(visibleIndex)}>
                  {reply.label[language]}
                </ChoicePill>
              </li>
            ))}
          </ul>
        )}
        <div className="w-full max-w-2xl text-center text-white drop-shadow-[0_2px_3px_black]" aria-live="polite">
          <p className="text-xs font-semibold tracking-wide text-lilac">{dialogue.turn.speaker[language]}</p>
          <p className="mt-1 text-[15px] leading-snug sm:text-base">{dialogue.currentText[language]}</p>
        </div>
        {closing && (
          <button type="button" onClick={onClose} className="pointer-events-auto rounded-md border border-white/35 bg-black/70 px-3 py-1.5 text-sm text-white">
            <kbd className="mr-2 text-xs text-lilac">E</kbd>{vi ? "Rời đi" : "Leave"}
          </button>
        )}
      </div>
    </section>
  );
}
