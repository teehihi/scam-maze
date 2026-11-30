import { isChapterStreetPeer } from "../../../game/narrative/chapter1/chapterStreetPeers";
import type { ActiveStoryNpcDialogue } from "../../testbus/openworld/simulation/storyNpcs";
import { DRIVER_TAKE_RIDE } from "./chapterSuperCubDialogue";

const isManagedDialogue = (dialogue: ActiveStoryNpcDialogue | null): dialogue is ActiveStoryNpcDialogue =>
  dialogue !== null && (dialogue.npcId === "unverified_driver" || isChapterStreetPeer(dialogue.npcId));

/** Once an outdoor peer replies, this encounter is over; no questionnaire under their answer. */
export function chapterStreetChoicePresentation(dialogue: ActiveStoryNpcDialogue | null): ActiveStoryNpcDialogue | null {
  return dialogue && isChapterStreetPeer(dialogue.npcId) && !dialogue.closing &&
      (dialogue.askedReplyIds.length > 0 || dialogue.turn.replies.length === 0)
    ? { ...dialogue, closing: true }
    : dialogue;
}

const sameTurn = (a: ActiveStoryNpcDialogue, b: ActiveStoryNpcDialogue) => a.npcId === b.npcId && a.lineKey === b.lineKey;

/** A fast second input cannot act on a different turn than the one displayed. */
export function maySelectChapterStreetPeer(
  live: ActiveStoryNpcDialogue,
  shown: ActiveStoryNpcDialogue | null,
  index: number,
): boolean {
  return shown !== null && sameTurn(live, shown) && !live.closing &&
    live.askedReplyIds.length === 0 && shown.turn.replies[index]?.id === live.turn.replies[index]?.id &&
    live.turn.replies[index] !== undefined;
}

interface ChoiceInputHost {
  live(): ActiveStoryNpcDialogue | null;
  shown(): ActiveStoryNpcDialogue | null;
  select(index: number): void;
  close(): void;
}

/**
 * Window capture is needed: both the room and native street listen in the bubble phase, where E
 * would auto-pick the next reply and digits would bypass the Chapter 1 reducer.
 */
export function chapterStreetChoiceKeydown(event: KeyboardEvent, host: ChoiceInputHost): void {
  const { code } = event;
  const digit = /^Digit([1-5])$/.exec(code);
  if (!digit && code !== "KeyE" && code !== "Escape") return;
  const live = host.live();
  if (!isManagedDialogue(live)) return;
  if (event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [contenteditable=true]")) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
  if (code === "Escape") { host.close(); return; }
  const shown = host.shown();
  // Driver's fare/acceptance reactions live in the adapter and have their own line keys.
  // The driver adapter validates the visible line again before it applies the select.
  if (!shown || (live.npcId === "unverified_driver" ? shown.npcId !== live.npcId : !sameTurn(live, shown))) return;
  if (code === "KeyE") {
    if (shown.npcId === "unverified_driver" && shown.askedReplyIds.at(-1) === DRIVER_TAKE_RIDE) return;
    if (chapterStreetChoicePresentation(shown)?.closing) host.close();
    return;
  }
  const index = Number(digit![1]) - 1;
  if (!shown.closing && shown.turn.replies[index]) host.select(index);
}
