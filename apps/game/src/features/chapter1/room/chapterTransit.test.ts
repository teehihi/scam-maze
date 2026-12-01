import { describe, expect, it, vi } from "vitest";
import { BusRouteController, ROUTE } from "../../testbus/openworld/simulation/transit";
import { LAST_SUBMISSION_SCENARIO } from "../../../game/narrative/chapter1/lastSubmission";
import { MISSION_02_CONFIG } from "../../../game/narrative/chapter1/mission02";
import { MISSION_01_OFFERS_CONFIG } from "../../../game/narrative/chapter1/mission01Offers";
import { selectDeviceView } from "../../../game/narrative/device";
import { PARCEL_CONFIG } from "../../../game/narrative/chapter1/parcel";
import { elapsedMinutes } from "../../../game/narrative/world";
import { restoreProgress, encodeProgress } from "../../../game/saves/chapterProgress";
import { createInitialState } from "../../../game/narrative/reducer";
import { createChapterStore } from "../../../game/narrative/store";
import { RoomStoryBridge } from "./roomStoryBridge";
import { chapterTransit } from "./chapterTransit";
import { installChapterBusRide } from "./chapterBusRide";
import { ChapterTimeline } from "../world/chapterTimeline";

describe("Chapter 1 scheduled Bus 06 service", () => {
  it("allows a Tuesday public fare without recording or consuming the interview ride", () => {
    const scenario = LAST_SUBMISSION_SCENARIO;
    const store = createChapterStore(createInitialState(scenario), scenario);
    store.dispatch({ type: "START_CHAPTER" });
    const transit = chapterTransit(store, scenario);
    const bridge = new RoomStoryBridge();
    bridge.attach(transit);
    const route = new BusRouteController({ ...bridge.transitHost, onEvent: (event) => bridge.transit(event) });
    installChapterBusRide(route, bridge.transitHost, { passengerSeated: () => true, replan: vi.fn() });
    const before = store.getState();
    route.phase = "boarding"; // The route is at the stop; exercise the exact E seat path.
    expect(route.pay(true)).toBe(true);
    expect(route.seated(true)).toBe(true);
    expect(route.phase).toBe("departing");
    expect(transit.transitIsMissionTrip?.()).toBe(false);
    transit.onTransit?.({ route: ROUTE.number, type: "transfer-complete", at: 0 });
    expect(store.getState().resources.cash).toBe(before.resources.cash - ROUTE.fare);
    expect(store.getState().resources.timeMinutes).toBe(before.resources.timeMinutes);
    expect(store.getState().device.items["travel.bus06"].done).toEqual([]);
    expect(store.getState().persistent.interviewArrived).not.toBe(true);
    expect(transit.transitCanStart?.()).toBe(true);
    expect(transit.transitDebit?.(ROUTE.fare)).toBe(true);
    expect(store.getState().resources.cash).toBe(before.resources.cash - 2 * ROUTE.fare);
  });

  it("departs staging on the first timetable slot, then keeps the native service cycling without a rider", () => {
    let now = 0;
    const route = new BusRouteController({ chapterSeconds: () => now });
    expect(route.stageAway()).toBe(true);
    const startRide = vi.fn(), advanceRide = vi.fn(() => true);
    const ride = installChapterBusRide(route, {
      chapterSeconds: () => now,
      ridePlayable: () => true,
      canStartRide: () => true,
      gameSecondsPerRealSecond: () => 3,
      startRide,
      cancelRide: vi.fn(),
      advanceRide,
    }, { passengerSeated: () => false, replan: vi.fn() })!;
    const tick = (seconds: number) => {
      for (let i = 0; i < Math.round(seconds / .1); ++i) {
        now += .3;
        route.update(.1, { front: false, rear: false }, false);
      }
    };
    expect(ride.getStopArrivals()).toEqual({
      lyThaiTo: { kind: "countdown", seconds: 80 },
      choLon: { kind: "unavailable" },
    });
    tick(70);
    expect(route.phase).toBe("waiting");
    expect(ride.getStopArrivals().lyThaiTo).toMatchObject({ kind: "countdown", seconds: expect.closeTo(10, 3) });
    tick(3);
    expect(route.phase).toBe("approaching");
    expect(ride.getStopArrivals().lyThaiTo).toEqual({ kind: "due" });
    tick(8);
    expect(route.phase).toBe("boarding");
    expect(ride.getStopArrivals().lyThaiTo).toEqual({ kind: "arrived" });
    tick(32);
    expect(route.phase).toBe("driving");
    expect(route.rideActive).toBe(false);
    expect(ride.getStopArrivals().lyThaiTo.kind).not.toBe("arrived");
    for (let t = 0; t < 600 && route.phase !== "boarding"; t++) tick(1);
    expect(route.phase).toBe("boarding");
    expect(ride.getStopArrivals().lyThaiTo).toEqual({ kind: "arrived" });
    expect(startRide).not.toHaveBeenCalled();
    expect(advanceRide).not.toHaveBeenCalled();
  });
});

describe("Chapter 1, Route 06 and the optional parcel", () => {
  it.each([
    { parcel: false },
    { parcel: true },
    { parcel: false, bite: 338_000 },
    { parcel: false, bite: 538_000 },
    { parcel: false, bite: 538_000, moreBites: [538_000, 338_000] },
    { parcel: false, bite: 538_000, prepaid: true },
    { parcel: false, bite: 538_000, phoneOnly: true },
    { parcel: false, fastForwardAtMs: 5_500 },
    { parcel: false, fastForwardAtMs: 0, paused: true },
    { parcel: false, msPerGameMinute: 20_000, stopForSignal: true },
    { parcel: false, msPerGameMinute: 20_000, stopForSignal: true, fastForwardAtMs: 2_000 },
  ])("allows the interview without Long ($parcel, bite: $bite, further: $moreBites, prepaid: $prepaid, phone: $phoneOnly, ff: $fastForwardAtMs, rate: $msPerGameMinute)", ({ parcel, bite, moreBites, prepaid, phoneOnly, fastForwardAtMs, paused, msPerGameMinute = 6000, stopForSignal }) => {
    const scenario = {
      ...LAST_SUBMISSION_SCENARIO,
      gameplay: { ...LAST_SUBMISSION_SCENARIO.gameplay, msPerGameMinute },
    };
    const store = createChapterStore(createInitialState(scenario), scenario);
    const start = store.dispatch({ type: "START_CHAPTER" });
    expect(start.accepted).toBe(true);
    const use = (itemId: string, actionId: string) => {
      const result = store.dispatch({ type: "USE_DEVICE_ITEM", itemId, actionId });
      expect(result.accepted, result.reason ?? "").toBe(true);
    };
    const bridge = new RoomStoryBridge();
    const timeline = new ChapterTimeline();
    timeline.attach({
      readMinutes: () => elapsedMinutes(store.getState(), scenario),
      commitMinutes: (minutes) => store.dispatch({ type: "ADVANCE_TIME", minutes }).accepted,
      msPerGameMinute,
    });
    timeline.setRunning(true);
    bridge.attach(chapterTransit(store, scenario, timeline));
    const route = new BusRouteController({ ...bridge.transitHost, onEvent: (event) => bridge.transit(event) });
    let seated = false, signalSpeed: number | undefined;
    const replan = vi.fn(() => ({ speed: signalSpeed ?? ROUTE.cruiseSpeed, lat: route.lat }));
    const ride = installChapterBusRide(route, bridge.transitHost, { passengerSeated: () => seated, replan })!;
    const advance = (minutes: number) => { const outcome = store.dispatch({type: "ADVANCE_TIME", minutes}); expect(outcome.accepted, `advance ${minutes}: ${outcome.reason}`).toBe(true); };
    const advanceTo = (minute: number) => advance(minute - bridge.transitHost.chapterSeconds()! / 60);
    if (bite !== undefined) {
      advanceTo(MISSION_01_OFFERS_CONFIG.easyMoneyAtMinute);
      use("msg.easy-money", "open-link");
      for (let i = 1; i <= 3; i++) {
        use("job.platform", `do-task-${i}`);
        use("job.platform", `try-withdraw-${i}`);
        use("job.platform", `deposit-${i}`);
      }
      expect(store.getState().resources.cash).toBe(300_000);
    }
    advanceTo(PARCEL_CONFIG.opensAtMinute - 5);
    expect(store.getState().device.items["msg.parcel-fee"]).toBeUndefined();
    const rideAt = MISSION_02_CONFIG.opensAtMinute + 20;
    if (parcel) {
      advance(12);
      use("msg.parcel-fee", "read");
      use("app.courier", "lookup-by-phone");
    }
    advanceTo(rideAt);
    use("contact.coba", "confirm");
    expect(store.getState().persistent.parcelAtCounter).toBe(parcel);
    expect(store.getState().persistent.rideVerifiedIndependently).toBe(true);
    if (prepaid) use("travel.bus06", "pay-fare");
    if (bite !== undefined) {
      let expected = 300_000 - (prepaid ? ROUTE.fare : 0);
      for (const amount of [bite, ...(moreBites ?? [])]) {
        const result = store.dispatch({ type: "RESOLVE_SAIGON_STRAY_DOG", outcome: "bitten", amount });
        expect(result.accepted).toBe(true);
        expected -= amount;
      }
      expect(store.getState().resources.cash).toBe(expected);
    }
    if (phoneOnly) {
      const fare = selectDeviceView(store.getState(), scenario, "phone").apps.map
        .find((item) => item.id === "travel.bus06")?.actions.find((action) => action.id === "pay-fare");
      expect(fare?.available).toBe(true);
      use("travel.bus06", "pay-fare");
      use("travel.bus06", "arrive");
      use("interview.coba", "start");
      use("interview.coba", "ask-transfer");
      expect(store.getState().persistent.interviewCompleted).toBe(true);
      return;
    }
    const beforeCash = store.getState().resources.cash;
    const beforeTime = store.getState().resources.timeMinutes;
    const dt = 0.1;
    const tick = (steps: number, maxSafeSpeed?: number) => {
      for (let i = 0; i < steps; ++i) route.update(dt, { front: false, rear: false }, false, maxSafeSpeed);
    };
    expect(route.wait()).toBe(true);
    advance(ROUTE.waitMinutes - 1);
    tick(100);
    expect(route.z).toBe(ROUTE.approachZ);
    advance(1);
    tick(100);
    expect(route.phase).toBe("boarding");
    expect(route.pay(false)).toBe(false);
    expect(ride.canFastForward()).toBe(false);
    expect(ride.fastForward()).toBe(false);
    expect(route.toggleDoor("front", false)).toBe(true);
    tick(10);
    expect(route.doors.front.passable).toBe(true);
    route.passengerCrossed(true);
    expect(route.pay(true)).toBe(true);
    expect(route.pay(true)).toBe(true);
    expect(ride.canFastForward()).toBe(false); // paying alone, before the confirmed seat
    if (fastForwardAtMs !== undefined) expect(timeline.advanceGameSeconds(11.25)).toBe(true);
    expect(route.seated(true)).toBe(true);
    expect(ride.canFastForward()).toBe(false); // confirmed ride, but no longer actually sitting
    seated = true;
    expect(ride.canFastForward()).toBe(true);
    expect(bridge.transitInProgress()).toBe(true);
    // Neither boarding nor F jumps time or position. Only arriving at the physical terminus
    // accounts for the remainder of the authored duration.
    const departureSeconds = timeline.readGameSeconds();
    timeline.step(0);
    if (paused) {
      timeline.setHostPaused(true);
      const d = route.d;
      timeline.step(80_000);
      tick(100);
      expect(route.d).toBe(d);
      expect(timeline.readGameSeconds()).toBe(departureSeconds);
      expect(ride.canFastForward()).toBe(false);
      expect(ride.fastForward()).toBe(false);
      timeline.setHostPaused(false);
      timeline.step(0);
    }
    let ms = 0;
    for (; ms < 90_000 && route.phase !== "arrived"; ms += 100) {
      timeline.step(ms);
      if (ms === fastForwardAtMs) {
        const before = { d: route.d, x: route.x, z: route.z, time: timeline.readGameSeconds() };
        expect(ride.fastForward()).toBe(true);
        expect(ride.fastForward()).toBe(false);
        expect({ d: route.d, x: route.x, z: route.z, time: timeline.readGameSeconds() }).toEqual(before);
      }
      const waitingForGreen = stopForSignal && ms >= 3_000 && ms < 7_000;
      const before = route.d;
      signalSpeed = waitingForGreen ? 0 : undefined;
      tick(1, signalSpeed);
      // Bound actual trajectory motion for every rendered frame, with or without F.
      expect(route.d - before).toBeLessThanOrEqual(2.6);
      if (waitingForGreen && ms >= 4_000) expect(route.d).toBe(before);
    }
    expect(ms).toBeLessThan(90_000);
    expect(timeline.readGameSeconds() - departureSeconds).toBeCloseTo(2040);
    if (fastForwardAtMs !== undefined) {
      expect(replan).toHaveBeenCalled();
      if (fastForwardAtMs === 0) expect(ms).toBeLessThan(10_000);
    } else {
      expect(replan).not.toHaveBeenCalled();
      expect(ms).toBeGreaterThan(15_000);
    }
    expect(route.phase).toBe("arrived");
    expect(route.x).toBeCloseTo(ROUTE.curbX, 9);
    expect(route.z).toBe(ROUTE.destinationZ);
    expect(ride.canFastForward()).toBe(false);
    expect(store.getState().persistent.interviewArrived).not.toBe(true);
    route.passengerCrossed(false, true);
    expect(bridge.transitInProgress()).toBe(false);
    route.reachSidewalk();
    expect(store.getState().resources.cash).toBe(beforeCash - (prepaid ? 0 : ROUTE.fare));
    expect(store.getState().resources.timeMinutes).toBe(beforeTime - ROUTE.waitMinutes - ROUTE.rideMinutes);
    expect(store.getState().device.ledger.filter((entry) => entry.counterparty === "Bus 06")).toHaveLength(1);
    expect(store.getState().persistent.interviewArrived).toBe(true);
    expect(store.dispatch({ type: "USE_DEVICE_ITEM", itemId: "travel.bus06", actionId: "arrive" }).accepted).toBe(false);
    expect(store.dispatch({ type: "ARRIVE_ON_BUS_06" }).accepted).toBe(false);
    const progress = encodeProgress(store.getState(), null, "bus")!;
    expect(restoreProgress(JSON.parse(JSON.stringify(progress)), scenario)).toMatchObject({
      ok: true, state: { persistent: { interviewArrived: true } },
    });
    use("interview.coba", "start");
    use("interview.coba", "ask-transfer");
    expect(store.getState().persistent.interviewCompleted).toBe(true);
  });
});
