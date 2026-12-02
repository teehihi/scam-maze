import { describe, expect, it } from "vitest";
import { LAST_SUBMISSION_SCENARIO } from "../../../game/narrative/chapter1/lastSubmission";
import { MISSION_02_CONFIG, MISSION_02_EVENTS, MISSION_02_MISSIONS } from "../../../game/narrative/chapter1/mission02";
import { resolveStoryNpcDialogue } from "../../../game/narrative/chapter1/storyCast";
import { createInitialState } from "../../../game/narrative/reducer";
import { createChapterStore } from "../../../game/narrative/store";
import { openCobaMarketConversation } from "./chapterMarketConversation";

const scenario = { ...LAST_SUBMISSION_SCENARIO, events: MISSION_02_EVENTS, missions: MISSION_02_MISSIONS };
function enterAt(minute: number) {
  const store = createChapterStore(createInitialState(scenario), scenario);
  store.dispatch({ type: "START_CHAPTER" });
  store.dispatch({ type: "ADVANCE_TIME", minutes: minute });
  const talk = () => resolveStoryNpcDialogue("interviewee_q5", {
    money: 100_000, fatigue: 0, thesisProgress: 55, ...openCobaMarketConversation(store, scenario),
  });
  return { store, talk };
}

describe("physical conversation at Cô Ba's stall", () => {
  it("uses a greeting about the stall without making a second appointment if Alex is early", () => {
    const { store, talk } = enterAt(MISSION_02_CONFIG.interviewStartMinute - 1);
    const turn = talk();
    expect(turn.lines[0].vi).toContain("tới đúng sạp");
    expect(turn.replies).not.toContainEqual(expect.objectContaining({ id: "coba_waiting_slot" }));
    expect(store.getState().persistent.interviewStarted).toBe(false);
  });

  it("records walk-up arrival and opens on the in-person questions, not the booking branch", () => {
    const { store, talk } = enterAt(MISSION_02_CONFIG.interviewStartMinute);
    expect(talk().openingVoiceId).toBe("m02.coba.interview.opening");
    expect(store.getState().device.location).toBe("district5");
    expect(store.getState().persistent).toMatchObject({ interviewArrived: true, interviewStarted: true, interviewCompleted: false });
    expect(talk().replies.map(({ id }) => id)).toEqual(["coba_transfer_check", "coba_process", "coba_exception"]);
  });

  it("keeps a real late arrival in Messages, then offers to start once Cô Ba agrees", () => {
    const { store, talk } = enterAt(MISSION_02_CONFIG.interviewEndMinute + 1);
    expect(talk().replies.map(({ id }) => id)).toEqual(["coba_acknowledge_missed"]);
    expect(store.dispatch({ type: "OPEN_DEVICE_ITEM", itemId: "msg.coba-reschedule" }).accepted).toBe(true);
    expect(store.dispatch({ type: "SEND_COBA_RESCHEDULE", roll: 99 }).accepted).toBe(true);
    store.dispatch({ type: "ADVANCE_TIME", minutes: MISSION_02_CONFIG.rescheduleResponseMinutes });
    expect(talk().replies.map(({ id }) => id)).toEqual(["coba_start_rescheduled"]);
    expect(store.dispatch({ type: "USE_DEVICE_ITEM", itemId: "interview.coba", actionId: "start-rescheduled" }).accepted).toBe(true);
    expect(talk().openingVoiceId).toBe("m02.coba.interview.opening");
  });
});
