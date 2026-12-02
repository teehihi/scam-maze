// Mission 02 "THE RIDE": the tracked trip, the unregistered fare, independent confirmation and
// the appointment window. Runs the real reducer on the real mission content.
import { describe, expect, it, vi } from "vitest";
import { LAST_SUBMISSION_SCENARIO } from "../narrative/chapter1/lastSubmission";
import {
  MISSION_02_CONFIG,
  MISSION_02_DEVICE_ITEMS,
  MISSION_02_EVENTS,
  MISSION_02_LEDGER_LABELS,
  MISSION_02_MISSIONS,
} from "../narrative/chapter1/mission02";
import { localizeScenario, narrativeTextEntries } from "../narrative/localize";
import { chapterReducer, createInitialState } from "../narrative/reducer";
import { selectDeviceView, validateDeviceContent } from "../narrative/device";
import { selectClosedMissions, selectOpenMissions, validateWorldContent } from "../narrative/world";
import type { ChapterState, CoreAction, ScenarioDefinition } from "../narrative/types";
import { LAST_SUBMISSION_NARRATIVE_VI } from "../../i18n/narrative/lastSubmission.vi";

// The suite-wide setup replaces the Vietnamese overlay with a fixture; this file checks the real one.
vi.mock("../../i18n/narrative/lastSubmission.vi", async (importOriginal) => importOriginal());

const S = LAST_SUBMISSION_SCENARIO;
/**
 * Mission 02 on its own. The full chapter is validated below, but its Mission 01 deadline
 * (Wednesday 06:00) deducts overnight-work time before Mission 02 opens, which would move the
 * wall clock this suite reasons about. These tests are about the ride, so they run the mission's
 * own events and missions against the real device items and flags.
 */
const M02: ScenarioDefinition = {
  ...S,
  events: (S.events ?? []).filter((event) => MISSION_02_EVENTS.some((def) => def.id === event.id)),
  missions: (S.missions ?? []).filter((mission) => MISSION_02_MISSIONS.some((def) => def.id === mission.id)),
};

const START: CoreAction = { type: "START_CHAPTER" };
const advance = (minutes: number): CoreAction => ({ type: "ADVANCE_TIME", minutes });
const open = (itemId: string): CoreAction => ({ type: "OPEN_DEVICE_ITEM", itemId });
const use = (itemId: string, actionId: string): CoreAction => ({ type: "USE_DEVICE_ITEM", itemId, actionId });
/** Wednesday 11:05: the mission is open and the stop is reachable. */
const OPEN_AT = advance(MISSION_02_CONFIG.opensAtMinute + 5);

function run(actions: CoreAction[], scenario: ScenarioDefinition = M02): ChapterState {
  return actions.reduce((state, action) => {
    const result = chapterReducer(state, action, scenario);
    expect(result.accepted, `${action.type}: ${result.reason ?? ""}`).toBe(true);
    return result.state;
  }, createInitialState(scenario));
}

const mission = (state: ChapterState, scenario: ScenarioDefinition = M02) =>
  selectOpenMissions(state, scenario).find((view) => view.id === "m02.the-ride");

/** Wednesday 11:09: the offer has been heard and the driver's number kept, no money spent yet. */
const MET_DRIVER = [START, OPEN_AT, use("map.bus06-stop", "ask-driver"), use("contact.driver", "save-number")] as const;

describe("Mission 02 content", () => {
  it("is valid world and device content", () => {
    expect(validateWorldContent(S)).toEqual([]);
    expect(validateDeviceContent(S)).toEqual([]);
  });

  it("opens on Wednesday morning with the interview on the calendar", () => {
    const state = run([START, OPEN_AT]);
    const view = mission(state);
    expect(view?.path).toBe("default");
    const calendar = selectDeviceView(state, M02, "phone").apps.calendar;
    expect(calendar.map((item) => item.id)).toContain("cal.m02-interview");
  });

  it("leaves the fare facts and the offer on the phone before any decision", () => {
    const state = run([START, OPEN_AT, open("map.bus06-stop")]);
    const map = selectDeviceView(state, M02, "phone").apps.map;
    expect(map.map((item) => item.id)).toContain("map.bus06-stop");
    // The ride offer only exists after the player asks the driver, never by itself.
    expect(map.map((item) => item.id)).not.toContain("ride.off-platform");
  });

  it("records the offer and the save as evidence only when the player saves them", () => {
    const before = run([START, OPEN_AT, use("map.bus06-stop", "ask-driver")]);
    expect(before.persistent.rideEvidenceSaved).toBe(false);
    const after = run([START, OPEN_AT, use("map.bus06-stop", "ask-driver"), use("msg.m02-driver-offer", "save-offer")]);
    expect(after.persistent.rideEvidenceSaved).toBe(true);
    expect(selectDeviceView(after, M02, "phone").apps.files.map((item) => item.id)).toContain("file.m02-ride-record");
  });

  it("confirms the appointment through the number already in the notes", () => {
    const state = run([START, OPEN_AT, use("contact.coba", "confirm")]);
    expect(state.persistent.rideVerifiedIndependently).toBe(true);
    expect(mission(state)?.path).toBe("verified");
    // Confirming is done; reaching the market office is the step left.
    expect(mission(state)?.current?.id).toBe("arrive");
  });

  it("does not let the player travel before the mission opens", () => {
    const state = run([START, advance(MISSION_02_CONFIG.travelFromMinute - 10), use("map.bus06-stop", "read-board")]);
    const result = chapterReducer(state, use("travel.bus06", "pay-fare"), M02);
    expect(result.accepted).toBe(false);
    expect(result.reason).toBe("This action is not available now.");
    // The early attempt changes nothing.
    expect(result.state).toBe(state);
  });

  it("accepts reaching Cô Ba on foot only once the scheduled slot opens", () => {
    const office = use("travel.coba-office", "arrive");
    const tooEarly = run([START, advance(MISSION_02_CONFIG.interviewStartMinute - 1)]);
    expect(chapterReducer(tooEarly, office, M02).accepted).toBe(false);
    const atMarket = run([START, advance(MISSION_02_CONFIG.interviewStartMinute), office]);
    expect(atMarket.device.location).toBe("district5");
    expect(atMarket.persistent.interviewArrived).toBe(true);
    expect(atMarket.device.items["travel.bus06"].done).toEqual([]);
    const opened = chapterReducer(atMarket, use("interview.coba", "start"), M02);
    expect(opened.accepted).toBe(true);
  });

  it("records tracked arrival before the physical interview, then completes after a question", () => {
    const actions = [START, OPEN_AT, use("map.bus06-stop", "read-board")];
    const base = run(actions);
    const timeBefore = base.resources.timeMinutes;
    const cashBefore = base.resources.cash;
    const paid = run([...actions, use("travel.bus06", "pay-fare")]);
    const arrived = run([...actions, use("travel.bus06", "pay-fare"), use("travel.bus06", "arrive")]);
    expect(paid.persistent.interviewArrived).toBe(false);
    expect(paid.persistent.interviewCompleted).toBe(false);
    expect(arrived.persistent.interviewArrived).toBe(true);
    expect(arrived.persistent.interviewCompleted).toBe(false);
    expect(arrived.resources.timeMinutes).toBe(timeBefore - MISSION_02_CONFIG.busRideMinutes);
    expect(arrived.resources.cash).toBe(cashBefore - MISSION_02_CONFIG.busFareVnd);
    expect(arrived.device.location).toBe("district5");

    const started = run([
      ...actions,
      use("travel.bus06", "pay-fare"),
      use("travel.bus06", "arrive"),
      use("interview.coba", "start"),
    ]);
    expect(started.persistent.interviewStarted).toBe(true);
    expect(started.persistent.interviewCompleted).toBe(false);
    const completed = run([
      ...actions,
      use("travel.bus06", "pay-fare"),
      use("travel.bus06", "arrive"),
      use("interview.coba", "start"),
      use("interview.coba", "ask-transfer"),
    ]);
    expect(completed.persistent.interviewEvidenceSaved).toBe(true);
    expect(completed.persistent.interviewCompleted).toBe(true);
    expect(selectClosedMissions(completed, M02)).toContainEqual({
      id: "m02.the-ride",
      title: "THE RIDE",
      optional: false,
      status: "completed",
    });
  });

  it("charges the unregistered ride in cash, loses more time and ends away from the meeting point", () => {
    const base = run([...MET_DRIVER]);
    const cashBefore = base.resources.cash;
    const timeBefore = base.resources.timeMinutes;
    const state = run([...MET_DRIVER, use("ride.off-platform", "take-ride")]);
    expect(state.persistent.ridePaidOffPlatform).toBe(true);
    expect(state.resources.cash).toBe(cashBefore - MISSION_02_CONFIG.unofficialFareVnd);
    expect(state.resources.timeMinutes).toBe(timeBefore - MISSION_02_CONFIG.unofficialRideMinutes);
    // The trip is not finished: the driver stopped short of the office.
    expect(state.persistent.interviewCompleted).toBe(false);
    expect(mission(state)?.path).toBe("off-platform");
  });

  it("lets the real Super Cub take a Tuesday passenger without opening the interview", () => {
    const met = [START, use("map.bus06-stop", "ask-driver")];
    const base = run(met);
    expect(chapterReducer(base, use("ride.off-platform", "take-ride"), M02).accepted).toBe(false);
    const arrived = run([...met, { type: "ARRIVE_ON_SUPER_CUB", minutesRidden: 3 }]);
    expect(arrived.resources.cash).toBe(base.resources.cash - MISSION_02_CONFIG.unofficialFareVnd);
    const walked = chapterReducer(arrived, { type: "RESOLVE_SUPER_CUB_STOP", choice: "walk" }, M02);
    expect(walked.accepted).toBe(true);
    expect(chapterReducer(walked.state, use("interview.coba", "start"), M02).accepted).toBe(false);
  });

  it("settles only the unplayed minutes of the physical Super Cub ride, once", () => {
    const base = run([...MET_DRIVER]);
    const ridden = { type: "ARRIVE_ON_SUPER_CUB", minutesRidden: 3 } as const;
    const arrived = run([...MET_DRIVER, advance(3), ridden]);
    expect(arrived.resources.cash).toBe(base.resources.cash - MISSION_02_CONFIG.unofficialFareVnd);
    expect(arrived.resources.timeMinutes).toBe(base.resources.timeMinutes - MISSION_02_CONFIG.unofficialRideMinutes);
    expect(arrived.device.items["ride.wrong-stop"]).toBeDefined();
    expect(arrived.persistent.interviewArrived).not.toBe(true);
    expect(chapterReducer(arrived, ridden, M02).accepted).toBe(false);
    expect(chapterReducer(base, { ...ridden, minutesRidden: -1 }, M02).accepted).toBe(false);
    const phone = selectDeviceView(arrived, M02, "phone");
    expect(phone.apps.map.some((item) => item.id.startsWith("ride."))).toBe(false);
    expect(phone.bank.ledger.some((entry) => entry.itemId === "ride.off-platform")).toBe(false);
    expect(chapterReducer(arrived, use("ride.wrong-stop", "pay-extra"), M02).accepted).toBe(false);
    const paid = chapterReducer(arrived, { type: "RESOLVE_SUPER_CUB_STOP", choice: "pay-extra" }, M02);
    expect(paid.accepted).toBe(true);
    expect(paid.state.resources.cash).toBe(arrived.resources.cash - 30_000);
    expect(chapterReducer(paid.state, { type: "RESOLVE_SUPER_CUB_STOP", choice: "walk" }, M02).accepted).toBe(false);
  });

  it("reaches the market office on foot after the wrong stop, and only the internal ledger keeps the cash fare", () => {
    const actions = [...MET_DRIVER, use("ride.off-platform", "take-ride"), use("ride.wrong-stop", "walk")];
    const state = run(actions);
    expect(state.persistent.interviewArrived).toBe(true);
    expect(state.persistent.interviewCompleted).toBe(false);
    const ledger = state.device.ledger;
    expect(ledger.map((entry) => entry.label)).toContain("ledger.unofficial-ride");
    expect(selectDeviceView(state, M02, "phone").bank.ledger).toEqual([]);
    expect(ledger.every((entry) => entry.counterparty !== "")).toBe(true);
    // The interview still has to happen face to face.
    const completed = run([...actions, use("interview.coba", "start"), use("interview.coba", "ask-process")]);
    expect(completed.persistent.interviewCompleted).toBe(true);
  });

  it("records a missed appointment at 12:30 without ending the mission", () => {
    const state = run([START, advance(MISSION_02_CONFIG.interviewEndMinute + 1)]);
    expect(state.persistent.interviewMissed).toBe(true);
    // It is recoverable: the mission stays open for the late/rescheduled conversation.
    expect(selectClosedMissions(state, M02)).toEqual([]);
    expect(mission(state)?.id).toBe("m02.the-ride");
  });

  it("keeps an interview already underway open across 12:30", () => {
    const state = run([
      START, OPEN_AT, use("travel.bus06", "pay-fare"), use("travel.bus06", "arrive"),
      use("interview.coba", "start"), advance(75),
    ]);
    expect(state.persistent.interviewMissed).toBe(false);
    expect(mission(state)?.path).toBe("interview-in-progress");
    expect(mission(state)?.current?.id).toBe("ask");
  });

  it("sends in Messages, waits for a reply, then offers the approved interview", () => {
    const late = [START, advance(MISSION_02_CONFIG.interviewEndMinute + 1)];
    const request = { type: "SEND_COBA_RESCHEDULE", roll: 25 } as const;
    const unread = run(late);
    expect(mission(unread)?.current?.id).toBe("request");
    expect(chapterReducer(unread, request, M02).accepted).toBe(false);
    expect(chapterReducer(unread, use("msg.coba-reschedule", "request"), M02).accepted).toBe(false);
    const before = [...late, open("msg.coba-reschedule"), request];
    const pending = run(before);
    expect(pending.persistent.interviewRescheduled).toBe(false);
    expect(mission(pending)?.current?.id).toBe("wait");
    expect(selectDeviceView(pending, M02, "phone").apps.calendar.map((item) => item.id)).toContain("cal.m02-interview");
    expect(selectDeviceView(pending, M02, "phone").apps.calendar.map((item) => item.id)).not.toContain("cal.m02-interview-updated");
    const thread = (state: ChapterState) => selectDeviceView(state, M02, "phone").apps.messages.find((item) => item.id === "msg.coba-reschedule")!;
    expect(thread(pending).conversation.map((line) => line.speaker)).toEqual(["alex"]);
    expect(chapterReducer(pending, request, M02).accepted).toBe(false);
    expect(run([...before, advance(1)]).persistent.interviewMissed).toBe(true);
    const accepted = run([...before, advance(MISSION_02_CONFIG.rescheduleResponseMinutes)]);
    expect(accepted.persistent.interviewRescheduled).toBe(true);
    expect(accepted.persistent.interviewMissed).toBe(false);
    expect(mission(accepted)?.path).toBe("reschedule-replied");
    expect(thread(accepted).conversation.map((line) => line.speaker)).toEqual(["alex", "other"]);
    expect(thread(accepted).conversation.at(-1)?.text).toContain("before 2 pm");
    const calendar = selectDeviceView(accepted, M02, "phone").apps.calendar;
    expect(calendar.map((item) => item.id)).not.toContain("cal.m02-interview");
    expect(calendar.find((item) => item.id === "cal.m02-interview-updated")).toMatchObject({
      startsAtMinute: MISSION_02_CONFIG.interviewEndMinute + 1 + MISSION_02_CONFIG.rescheduleResponseMinutes,
      endsAtMinute: MISSION_02_CONFIG.missionDeadlineMinute,
    });
  });

  it("replays a refusal without rerolling and cancels only the interview mission", () => {
    const actions: CoreAction[] = [
      START, advance(MISSION_02_CONFIG.interviewEndMinute + 1), open("msg.coba-reschedule"),
      { type: "SEND_COBA_RESCHEDULE", roll: 24 }, advance(MISSION_02_CONFIG.rescheduleResponseMinutes),
    ];
    const refused = run(actions);
    expect(refused.status).toBe("playing");
    expect(refused.persistent.interviewCanceled).toBe(true);
    expect(refused.persistent.interviewRescheduled).toBe(false);
    expect(refused.world.missions["m02.the-ride"].status).toBe("failed");
    expect(selectDeviceView(refused, M02, "phone").apps.calendar.filter((item) => item.id.startsWith("cal.m02-interview"))).toEqual([]);
    expect(selectDeviceView(refused, M02, "phone").apps.messages.find((item) => item.id === "msg.coba-reschedule")?.conversation.at(-1)?.text).toContain("cancel");
    expect(run(refused.events.map((entry) => entry.action)).world).toEqual(refused.world);
  });

  it("can reschedule a late arrival and still complete the physical interview", () => {
    const late = run([START, advance(MISSION_02_CONFIG.interviewEndMinute + 1)]);
    expect(late.persistent.interviewMissed).toBe(true);
    const afterArrival = run([
      START,
      advance(MISSION_02_CONFIG.interviewEndMinute + 1),
      use("travel.bus06", "pay-fare"),
      use("travel.bus06", "arrive"),
    ]);
    expect(afterArrival.persistent.interviewArrived).toBe(true);
    expect(afterArrival.persistent.interviewMissed).toBe(true);
    // Missed does not falsely complete the interview.
    expect(afterArrival.persistent.interviewCompleted).toBe(false);
    const rescheduled = run([
      START,
      advance(MISSION_02_CONFIG.interviewEndMinute + 1),
      use("travel.bus06", "pay-fare"),
      use("travel.bus06", "arrive"),
      use("interview.coba", "reschedule"),
    ]);
    expect(rescheduled.persistent.interviewRescheduled).toBe(true);
    expect(rescheduled.persistent.interviewMissed).toBe(false);
    expect(rescheduled.persistent.interviewCompleted).toBe(false);
    const completed = run([
      START,
      advance(MISSION_02_CONFIG.interviewEndMinute + 1),
      use("travel.bus06", "pay-fare"),
      use("travel.bus06", "arrive"),
      use("interview.coba", "reschedule"),
      use("interview.coba", "start-rescheduled"),
      use("interview.coba", "ask-exception"),
    ]);
    expect(completed.persistent.interviewCompleted).toBe(true);
    expect(selectClosedMissions(completed, M02)).toContainEqual({
      id: "m02.the-ride",
      title: "THE RIDE",
      optional: false,
      status: "completed",
    });
  });

  it("never completes the interview from arrival or from a refusal", () => {
    const arrivedOnly = run([START, OPEN_AT, use("travel.bus06", "pay-fare"), use("travel.bus06", "arrive")]);
    expect(arrivedOnly.persistent.interviewCompleted).toBe(false);
    // The physical meeting starts the interview; it still does not complete it.
    const started = chapterReducer(arrivedOnly, use("interview.coba", "start"), M02);
    expect(started.accepted).toBe(true);
    expect(started.state.persistent.interviewStarted).toBe(true);
    expect(started.state.persistent.interviewCompleted).toBe(false);
    // Asking a question without starting the interview is rejected too.
    const noStart = chapterReducer(arrivedOnly, use("interview.coba", "ask-transfer"), M02);
    expect(noStart.accepted).toBe(false);
  });

  it("never forces a fare: opening, reading and confirming cost no cash", () => {
    const state = run([
      START,
      OPEN_AT,
      use("map.bus06-stop", "read-board"),
      use("map.bus06-stop", "ask-driver"),
      use("msg.m02-driver-offer", "save-offer"),
      use("contact.coba", "confirm"),
    ]);
    expect(state.resources.cash).toBe(S.initial?.resources.cash);
    expect(state.persistent.ridePaidOffPlatform).toBe(false);
  });

  it("never calls a ride safe or unsafe and shows no score", () => {
    const state = run([START, OPEN_AT, use("map.bus06-stop", "ask-driver"), use("msg.m02-driver-offer", "save-offer")]);
    // Only Mission 02's own text: Mission 01 and the legacy chapter keep their own wording.
    const ids = new Set(MISSION_02_DEVICE_ITEMS.map((item) => item.id));
    const phone = selectDeviceView(state, M02, "phone");
    const items = Object.values(phone.apps)
      .flat()
      .filter((item) => ids.has(item.id));
    const views = JSON.stringify([
      items,
      selectOpenMissions(state, M02).filter((view) => view.id === "m02.the-ride"),
      MISSION_02_LEDGER_LABELS,
    ]);
    expect(items.length).toBeGreaterThan(0);
    expect(views).not.toMatch(/\b(safe|unsafe|scam|phish|fake|good|bad|score|risk|verdict)\b/i);
  });

  it("has Vietnamese text for every text key of the mission", () => {
    const keys = narrativeTextEntries(S, {} as Parameters<typeof narrativeTextEntries>[1])
      .map(({ key }) => key)
      .filter((key) => key.includes("m02") || key.includes("ride."));
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) expect(LAST_SUBMISSION_NARRATIVE_VI[key], key).toBeTruthy();
    const vi = localizeScenario(M02, LAST_SUBMISSION_NARRATIVE_VI);
    expect(mission(run([START, OPEN_AT], vi), vi)?.title).toBe("CHUYẾN ĐI");
  });
});
