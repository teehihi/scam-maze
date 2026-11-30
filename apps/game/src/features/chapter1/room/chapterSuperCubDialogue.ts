import type { StoryNpcDialogueTurn } from "../../../game/narrative/chapter1/storyCast";
import type { ActiveStoryNpcDialogue } from "../../testbus/openworld/simulation/storyNpcs";

export type SuperCubStopChoice = "walk" | "pay-extra";
type DirectStopDialogue = ActiveStoryNpcDialogue & { presentation: "super-cub-direct" };
export function isSuperCubStopDialogue(dialogue: ActiveStoryNpcDialogue | null): dialogue is DirectStopDialogue {
  return dialogue !== null && "presentation" in dialogue && dialogue.presentation === "super-cub-direct";
}
const OPENING = {
  en: "I'm dropping you here. The alley's too tight. Give me another 30,000 and I'll take you around to the market entrance.",
  vi: "Tới đây thôi em. Hẻm nhỏ quá, xe vô không được. Đưa anh thêm ba chục, anh chạy vòng ra cổng chợ cho.",
};
const OPTIONS: StoryNpcDialogueTurn["replies"] = [
  {
    id: "walk", tone: "leave", nextMood: "calm",
    label: { en: "No, I'll walk.", vi: "Thôi, em đi bộ." },
    response: { en: "Suit yourself. The market's three blocks up.", vi: "Ừ, vậy em đi thẳng cỡ ba dãy nhà là tới chợ." },
  },
  {
    id: "pay-extra", tone: "support", nextMood: "calm",
    label: { en: "Pay another 30,000₫.", vi: "Trả thêm 30.000đ." },
    response: { en: "Alright, I'll take you the rest of the way.", vi: "Rồi, để anh đưa em đi nốt đoạn còn lại." },
  },
];
const TURN: StoryNpcDialogueTurn = {
  npcId: "unverified_driver", speaker: { en: "Street driver", vi: "Tài xế xe ôm" },
  role: { en: "Cash ride", vi: "Chuyến xe ngoài" }, missionBadge: "M02",
  mood: "persuasive", ambientBark: OPENING, lines: [OPENING], replies: [],
};

export function createSuperCubStopDialogue(
  pending: () => boolean,
  canChoose: (choice: SuperCubStopChoice) => boolean,
  commit: (choice: SuperCubStopChoice) => boolean,
) {
  let dialogue: DirectStopDialogue | null = null;
  let age = 0, line = 1_000_000;
  const open = () => {
    if (!pending() || dialogue) return false;
    age = 0;
    dialogue = {
      presentation: "super-cub-direct", npcId: TURN.npcId, turn: TURN, currentText: OPENING, currentMood: TURN.mood,
      activeInsight: null, askedReplyIds: [], closing: false, lineKey: ++line,
    };
    return true;
  };
  const reveal = () => {
    if (!dialogue || dialogue.closing || dialogue.turn.replies.length) return;
    dialogue = { ...dialogue, turn: { ...TURN, replies: OPTIONS.filter((option) => canChoose(option.id as SuperCubStopChoice)) } };
  };
  return {
    open,
    get dialogue() { return dialogue; },
    step(dt: number) {
      if (!dialogue) return;
      age += Math.max(0, dt);
      if (dialogue.closing && age >= 4) dialogue = null;
      else if (age >= 4.2) reveal();
    },
    advance() {
      if (dialogue?.closing) dialogue = null;
      else reveal();
    },
    close() { dialogue = null; },
    choose(index: number) {
      if (!dialogue || dialogue.closing) return false;
      const option = dialogue.turn.replies[index];
      if (!option || !commit(option.id as SuperCubStopChoice)) return false;
      age = 0;
      dialogue = { ...dialogue, currentText: option.response, lastPlayerReply: option.label,
        currentMood: option.nextMood, askedReplyIds: [option.id], closing: true, lineKey: ++line,
      };
      return true;
    },
  };
}
