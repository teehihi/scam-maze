import type { StoryNpcDialogueTurn } from "../../../game/narrative/chapter1/storyCast";
import type { ActiveStoryNpcDialogue } from "../../testbus/openworld/simulation/storyNpcs";

export type SuperCubStopChoice = "walk" | "pay-extra";
type DirectStopDialogue = ActiveStoryNpcDialogue & { presentation: "super-cub-direct" };
export function isSuperCubStopDialogue(dialogue: ActiveStoryNpcDialogue | null): dialogue is DirectStopDialogue {
  return dialogue !== null && "presentation" in dialogue && dialogue.presentation === "super-cub-direct";
}
export const DRIVER_TAKE_RIDE = "driver_take_ride";
export const DRIVER_ASK_FARE = "driver_ask_fare";
export const DRIVER_BOARD_LINE_SECONDS = 1.55;
type DriverReply = StoryNpcDialogueTurn["replies"][number];
const FARE: DriverReply = {
  id: DRIVER_ASK_FARE, tone: "inquire", nextMood: "persuasive",
  label: { en: "Is 60,000₫ all the way to the market?", vi: "60 ngàn là tới chợ luôn hả anh?" },
  response: { en: "Sixty, cash. I'll find a spot to let you off near the market. Hop on now and you'll make it in time.", vi: "Sáu chục tiền mặt thôi em. Tới gần chợ anh kiếm chỗ tấp cho em xuống. Lên đi, giờ này còn kịp đó." },
};
const ACCEPT: DriverReply = {
  id: DRIVER_TAKE_RIDE, tone: "support", nextMood: "calm",
  label: { en: "I'll ride with you. 60,000₫ to District 5.", vi: "Dạ, anh chở em đi Quận 5. 60 ngàn nha." },
  response: { en: "Alright, hop on and hold on tight.", vi: "Rồi, lên xe đi em, bám cho chắc nghen." },
};

/** No non-functional acceptance button if the bike isn't ready, the fare is unavailable, or the trip is used. */
export function chapterDriverReplies(dialogue: ActiveStoryNpcDialogue, rideReady: boolean) {
  if (dialogue.closing) return [];
  const original = dialogue.turn.replies;
  const leaves = original.filter(reply => reply.tone === "leave");
  if (dialogue.askedReplyIds.some(id => ["driver_ask_app", "driver_ask_plate", DRIVER_ASK_FARE].includes(id))) {
    return [...(rideReady ? [ACCEPT] : []), ...leaves];
  }
  const questions = original.filter(reply => reply.id === "driver_ask_app" || reply.id === "driver_ask_plate");
  return [...questions, FARE, ...leaves];
}

/** Lines without recordings stay subtitles; never play a different old take over them. */
export function chapterDriverCustomResponse(dialogue: ActiveStoryNpcDialogue, reply: DriverReply, lineKey: number): ActiveStoryNpcDialogue {
  return { ...dialogue, currentText: reply.response, lastPlayerReply: reply.label,
    currentVoiceId: null, lastPlayerReplyVoiceId: null, currentMood: reply.nextMood,
    askedReplyIds: [...dialogue.askedReplyIds, reply.id], closing: reply.id === DRIVER_TAKE_RIDE, lineKey };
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
