import { describe, expect, it, vi } from "vitest";
import { resolveStoryNpcDialogue, type StoryNpcId } from "../../../game/narrative/chapter1/storyCast";
import type { ActiveStoryNpcDialogue } from "../../testbus/openworld/simulation/storyNpcs";
import { chapterStreetChoiceKeydown, chapterStreetChoicePresentation, maySelectChapterStreetReply } from "./chapterStreetChoiceInput";
import { DRIVER_ASK_FARE, DRIVER_TAKE_RIDE } from "./chapterSuperCubDialogue";

function active(npcId: StoryNpcId): ActiveStoryNpcDialogue {
  const turn = resolveStoryNpcDialogue(npcId, {
    elapsedMinutes: 0, thesisProgress: 60, fatigue: 10, money: 100_000, flags: {},
  });
  return { npcId, turn, currentText: turn.lines[0], currentMood: turn.mood, activeInsight: null, askedReplyIds: [], closing: false, lineKey: 1 };
}

describe("Chapter 1 street keyboard arbitration", () => {
  it.each(["minh", "linh", "unverified_driver", "interviewee_q5", "landlord_q10"] as const)(
    "captures E and digits before native listeners; only an explicit selection reaches the Chapter 1 bridge (%s)",
    (npcId) => {
      const dialogue = active(npcId);
      const select = vi.fn();
      const close = vi.fn();
      const native = vi.fn();
      const capture = (event: KeyboardEvent) => chapterStreetChoiceKeydown(event, {
        live: () => dialogue, shown: () => dialogue, select, close,
      });
      window.addEventListener("keydown", native);
      window.addEventListener("keydown", capture, true);
      try {
        window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyE", cancelable: true }));
        expect(select).not.toHaveBeenCalled();
        expect(close).not.toHaveBeenCalled();
        window.dispatchEvent(new KeyboardEvent("keydown", { code: "Digit2", cancelable: true }));
        expect(select).toHaveBeenCalledExactlyOnceWith(1);
        window.dispatchEvent(new KeyboardEvent("keydown", { code: "Digit2", repeat: true, cancelable: true }));
        expect(select).toHaveBeenCalledOnce();
        expect(native).not.toHaveBeenCalled();
      } finally {
        window.removeEventListener("keydown", capture, true);
        window.removeEventListener("keydown", native);
      }
    },
  );

  it("drops stale/duplicate clicks and waits on the chosen answer instead of presenting more questions", () => {
    const first = active("linh");
    const answered = { ...first, lineKey: 2, askedReplyIds: [first.turn.replies[1].id] };
    expect(maySelectChapterStreetReply(first, first, 1)).toBe(true);
    expect(maySelectChapterStreetReply(answered, first, 0)).toBe(false);
    expect(chapterStreetChoicePresentation(answered)?.closing).toBe(true);
    const close = vi.fn();
    chapterStreetChoiceKeydown(new KeyboardEvent("keydown", { code: "KeyE" }), {
      live: () => answered, shown: () => chapterStreetChoicePresentation(answered), select: vi.fn(), close,
    });
    expect(close).toHaveBeenCalledOnce();
    const native = active("interviewee_q5");
    expect(chapterStreetChoicePresentation(native)).toBe(native);
  });

  it("keeps Cô Ba’s opening until an explicit choice and rejects stale double presses", () => {
    const first = active("interviewee_q5");
    const second = { ...first, lineKey: 2, askedReplyIds: [first.turn.replies[0].id] };
    const select = vi.fn();
    const close = vi.fn();
    const press = (code: string, live: ActiveStoryNpcDialogue, shown: ActiveStoryNpcDialogue) =>
      chapterStreetChoiceKeydown(new KeyboardEvent("keydown", { code }), { live: () => live, shown: () => shown, select, close });
    press("KeyE", first, first);
    expect(select).not.toHaveBeenCalled();
    press("Digit1", first, first);
    expect(select).toHaveBeenCalledExactlyOnceWith(0);
    press("Digit2", second, first);
    expect(select).toHaveBeenCalledOnce();
    expect(maySelectChapterStreetReply(second, second, 1)).toBe(true);
  });

  it("uses the driver's projected post-fare options and does not interrupt auto-boarding with E", () => {
    const live = active("unverified_driver");
    let shown = { ...live, lineKey: 2_000_000, askedReplyIds: [DRIVER_ASK_FARE] as string[] };
    const select = vi.fn();
    const close = vi.fn();
    const key = (code: string) => chapterStreetChoiceKeydown(new KeyboardEvent("keydown", { code }), {
      live: () => live, shown: () => shown, select, close,
    });
    key("Digit2");
    expect(select).toHaveBeenCalledExactlyOnceWith(1);
    shown = { ...shown, lineKey: 2_000_001, askedReplyIds: [DRIVER_ASK_FARE, DRIVER_TAKE_RIDE], closing: true };
    key("KeyE");
    key("Digit1");
    expect(close).not.toHaveBeenCalled();
    expect(select).toHaveBeenCalledOnce();
    key("Escape");
    expect(close).toHaveBeenCalledOnce();
  });
});
