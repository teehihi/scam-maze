import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChoicePill } from "../../../components/ui/ChoicePill";

interface ChapterStreetDialogueProps {
  id: string;
  turnKey: number | string;
  language: "vi" | "en";
  speaker: string;
  text: string;
  replies: readonly { id: string; label: string; index: number }[];
  onSelectReply?: (index: number) => void;
  close?: { label: string; onClick?: () => void };
  subtitleBefore?: ReactNode;
  subtitleAfter?: ReactNode;
}

export function ChapterStreetDialogue({
  id, turnKey, language, speaker, text, replies: options, onSelectReply, close, subtitleBefore, subtitleAfter,
}: ChapterStreetDialogueProps) {
  const vi = language === "vi";
  const [selection, setSelection] = useState(0);
  const latest = useRef({ options, selection, onSelectReply });
  latest.current = { options, selection, onSelectReply };
  useEffect(() => setSelection(0), [turnKey]);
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
      aria-label={speaker} data-testid={"chapter-" + id + "-dialogue"}>
      <div className="mx-auto flex w-full max-w-4xl flex-col items-center gap-3">
        {!close && options.length > 0 && (
          <ul className="pointer-events-auto m-0 grid w-full max-w-[22rem] list-none gap-2 self-center p-0 sm:self-end"
            aria-label={vi ? "Câu trả lời" : "Replies"} data-testid={"chapter-" + id + "-replies"}>
            {options.map(({ id, label, index }, visibleIndex) => (
              <li key={id}>
                <ChoicePill
                  selected={visibleIndex === Math.min(selection, options.length - 1)}
                  onClick={() => onSelectReply?.(index)}
                  onFocus={() => setSelection(visibleIndex)}
                  onPointerEnter={() => setSelection(visibleIndex)}>
                  {label}
                </ChoicePill>
              </li>
            ))}
          </ul>
        )}
        <div className="w-full max-w-2xl text-center text-white drop-shadow-[0_2px_3px_black]" aria-live="polite">
          {subtitleBefore}
          <p className="text-xs font-semibold tracking-wide text-lilac">{speaker}</p>
          <p className="mt-1 text-[15px] leading-snug sm:text-base">{text}</p>
          {subtitleAfter}
        </div>
        {close && (
          <button type="button" onClick={close.onClick} className="pointer-events-auto rounded-md border border-white/35 bg-black/70 px-3 py-1.5 text-sm text-white">
            <kbd className="mr-2 text-xs text-lilac">E</kbd>{close.label}
          </button>
        )}
      </div>
    </section>
  );
}
