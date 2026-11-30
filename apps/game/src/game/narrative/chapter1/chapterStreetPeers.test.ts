import { describe, expect, it } from "vitest";
import { chapterReducer, createInitialState } from "../reducer";
import type { ChapterState, CoreAction } from "../types";
import { LAST_SUBMISSION_SCENARIO as scenario } from "./lastSubmission";
import { MISSION_01_OFFERS_CONFIG } from "./mission01Offers";
import { chapterStreetPeers, STREET_PEER_ITEM } from "./chapterStreetPeers";
import { resolveStoryNpcDialogue, type StoryNpcId } from "./storyCast";

const start = { type: "START_CHAPTER" } as const;
const use = (itemId: string, actionId: string): CoreAction => ({ type: "USE_DEVICE_ITEM", itemId, actionId });
const run = (...actions: CoreAction[]) => [start, ...actions].reduce((state, action) => {
  const result = chapterReducer(state, action, scenario);
  expect(result.accepted, result.reason).toBe(true);
  return result.state;
}, createInitialState(scenario));
const turn = (state: ChapterState, id: StoryNpcId) => resolveStoryNpcDialogue(id, {
  elapsedMinutes: scenario.initial!.resources.timeMinutes - state.resources.timeMinutes,
  thesisProgress: state.resources.thesisProgress, fatigue: state.resources.fatigue,
  money: state.resources.cash, flags: state.persistent, chapterStreetPeers: chapterStreetPeers(state),
});

describe("Chapter 1 outdoor Minh and Linh use canonical contact history", () => {
  it("does not mistake a ring, reading Minh's SMS, or declining for a connected phone call", () => {
    const cold = run();
    const declined = run(use("contact.minh", "decline"), { type: "OPEN_DEVICE_ITEM", itemId: "msg.m02-minh-reminder" });
    const called = run(use("contact.minh", "call"));
    expect(turn(cold, "minh").lines[0].vi).toContain("có hẹn Cô Ba");
    expect(turn(declined, "minh").lines).toEqual(turn(cold, "minh").lines);
    expect(turn(called, "minh").lines[0].vi).toContain("điện thoại");
    expect(turn(called, "minh").openingVoiceId).toBeUndefined();
    expect(chapterStreetPeers(called).linhPhone).toBe("none");
  });

  it("recognizes only replies in Linh's phone chat, and distinguishes declining from asking", () => {
    const delivery = { type: "ADVANCE_TIME", minutes: MISSION_01_OFFERS_CONFIG.easyMoneyAtMinute } as const;
    const read = { type: "OPEN_DEVICE_ITEM", itemId: "msg.easy-money" } as const;
    const openOnly = run(delivery, read, use("msg.easy-money", "open-link"));
    const asked = run(delivery, read, use("msg.easy-money", "ask-linh"));
    const declined = run(delivery, use("msg.easy-money", "decline"));
    expect(chapterStreetPeers(openOnly).linhPhone).toBe("none");
    expect(turn(openOnly, "linh").lines[0].vi).toContain("có thử cái app");
    expect(turn(asked, "linh").lines[0].vi).toContain("300 nghìn");
    expect(turn(declined, "linh").lines[0].vi).toContain("bận làm khóa luận");
    expect(chapterStreetPeers(asked).minhPhone).toBe(false);
  });

  it("persists the explicitly selected reply through the canonical action log; Minh only opens M2 for interview topics", () => {
    const forRoute = use(STREET_PEER_ITEM.minh, "minh_m02_route");
    const warning = use(STREET_PEER_ITEM.minh, "minh_scam_warn");
    const a = run(forRoute);
    const b = run(warning);
    expect(a.world.missions["m02.the-ride"].status).toBe("open");
    expect(a.persistent.rideVerifiedIndependently).toBe(false);
    expect(b.world.missions["m02.the-ride"].status).toBe("locked");
    expect(turn(run(forRoute), "minh").lines).toEqual(turn(a, "minh").lines);
    expect(turn(a, "minh").lines[0].vi).toContain("Buýt 06");
    expect(turn(b, "minh").lines[0].vi).toContain("cổng UEH");
    expect(turn(a, "minh").replies.map((choice) => choice.id)).not.toContain("minh_m02_route");
    const twice = turn(run(forRoute, use(STREET_PEER_ITEM.minh, "minh_m02_coba")), "minh");
    expect(twice.replies.map((choice) => choice.id)).not.toContain("minh_m02_route");
    expect(twice.lines[0].vi).toContain("biên lai giả");
    expect(chapterReducer(a, forRoute, scenario).accepted).toBe(false);
    expect(chapterReducer(a, use(STREET_PEER_ITEM.minh, "linh_leave"), scenario).accepted).toBe(false);
  });

  it("Linh changes her later response to the chosen advice, without touching Minh's history", () => {
    const a = run(use(STREET_PEER_ITEM.linh, "linh_pushback"));
    const b = run(use(STREET_PEER_ITEM.linh, "linh_leave"));
    expect(turn(a, "linh").lines[0].vi).toContain("nghĩ lại lời bạn nói");
    expect(turn(b, "linh").lines[0].vi).toContain("không rủ");
    expect(chapterStreetPeers(a).minhReply).toBeNull();
  });
});
