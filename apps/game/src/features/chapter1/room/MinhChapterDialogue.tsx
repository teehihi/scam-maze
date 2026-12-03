import type { ActiveStoryNpcDialogue } from "../../testbus/openworld/simulation/storyNpcs";
import { ChapterStreetDialogue } from "./ChapterStreetDialogue";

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
  const closing = dialogue.closing || dialogue.askedReplyIds.length > 0;
  return <ChapterStreetDialogue
    id={dialogue.npcId}
    turnKey={dialogue.lineKey}
    language={language}
    speaker={dialogue.turn.speaker[language]}
    text={dialogue.currentText[language]}
    replies={minhChapterReplyOptions(dialogue).map(({ reply, index }) => ({ id: reply.id, label: reply.label[language], index }))}
    onSelectReply={onSelectReply}
    close={closing ? { label: language === "vi" ? "Rời đi" : "Leave", onClick: onClose } : undefined}
  />;
}
