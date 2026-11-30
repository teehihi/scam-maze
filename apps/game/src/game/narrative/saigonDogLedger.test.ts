import { describe, expect, it } from "vitest";
import { chapterReducer, createInitialState, isCoreAction } from "./reducer";
import { cashForDeviceAction, SAIGON_DOG_LEDGER_ID, type DogEncounterOutcome } from "./saigonDogLedger";
import { encodeProgress, restoreProgress } from "../saves/chapterProgress";
import { CHAPTER_1_SCENARIO } from "./chapter1/scenario";

const start = () => chapterReducer(createInitialState(CHAPTER_1_SCENARIO), { type: "START_CHAPTER" }, CHAPTER_1_SCENARIO).state;
const action = (outcome: DogEncounterOutcome, amount: number) => ({ type: "RESOLVE_SAIGON_STRAY_DOG", outcome, amount });

describe("Saigon wallet settlement for each completed chase", () => {
  it.each([["escaped", 100_000, 100_000], ["bitten", 538_000, -538_000]] as const)(
    "writes a signed %s ledger entry without touching the main story", (outcome, amount, signed) => {
      const before = start();
      const result = chapterReducer(before, action(outcome, amount), CHAPTER_1_SCENARIO);
      expect(result.accepted).toBe(true);
      const after = result.state;
      expect(after.resources.cash).toBe(before.resources.cash + signed);
      expect(after.resources).toEqual({ ...before.resources, cash: before.resources.cash + signed });
      const { resources: _r, events: _e, device: _d, ...story } = before;
      const { resources: _r2, events: _e2, device: _d2, ...nextStory } = after;
      expect(nextStory).toEqual(story);
      expect(after.device.ledger.at(-1)).toMatchObject({ actionId: SAIGON_DOG_LEDGER_ID, amount: signed, itemId: null });
      expect(after.events.at(-1)?.derived).toEqual({
        evidence: [], flags: [], resources: { cash: signed }, persistent: [],
        objectivesActivated: [], objectivesCompleted: [], debriefTags: [],
      });
      const loaded = restoreProgress(JSON.parse(JSON.stringify(encodeProgress(after, null, "dog"))));
      expect(loaded).toMatchObject({ ok: true, state: after });
      if (!loaded.ok) throw Error(loaded.reason);
      expect(chapterReducer(loaded.state, action("bitten", 338_000)).accepted).toBe(true);
    },
  );

  it("does not give transit credit to an already unaffordable fare or any other purchase", () => {
    const normal = start();
    const poor = { ...normal, resources: { ...normal.resources, cash: 6_999 } };
    expect(cashForDeviceAction(poor, "travel.bus06", "pay-fare")).toBe(6_999);
    const bitten = chapterReducer(poor, action("bitten", 338_000), CHAPTER_1_SCENARIO).state;
    expect(cashForDeviceAction(bitten, "travel.bus06", "pay-fare")).toBe(6_999);
    expect(cashForDeviceAction(bitten, "travel.unofficial", "pay-fare")).toBe(6_999 - 338_000);
    expect(cashForDeviceAction(bitten, "travel.bus06", "arrive")).toBe(6_999 - 338_000);
  });

  it("replays multiple independent chase results, including an identical random draw", () => {
    const before = start();
    const draws = [action("escaped", 123_456), action("bitten", 420_000), action("escaped", 123_456)];
    let state = before;
    for (const draw of draws) {
      const result = chapterReducer(state, draw, CHAPTER_1_SCENARIO);
      expect(result.accepted).toBe(true);
      state = result.state;
    }
    expect(state.resources.cash).toBe(before.resources.cash - 173_088);
    expect(state.device.ledger.slice(-3).map((entry) => entry.amount)).toEqual([123_456, -420_000, 123_456]);
    expect(restoreProgress(JSON.parse(JSON.stringify(encodeProgress(state, null, "dog"))))).toMatchObject({ ok: true, state });
  });

  it("excludes all dog bills from required Bus 06 affordability, but nothing from other purchases", () => {
    const normal = start();
    let state = { ...normal, resources: { ...normal.resources, cash: 8_000 } };
    for (const amount of [338_000, 438_000, 538_000]) {
      state = chapterReducer(state, action("bitten", amount), CHAPTER_1_SCENARIO).state;
    }
    expect(state.resources.cash).toBe(8_000 - 338_000 - 438_000 - 538_000);
    expect(cashForDeviceAction(state, "travel.bus06", "pay-fare")).toBe(8_000);
    expect(cashForDeviceAction(state, "travel.unofficial", "pay-fare")).toBe(state.resources.cash);
  });

  it("rejects invalid, pre-start or out-of-band settlements", () => {
    expect(isCoreAction(action("bitten", 337_999))).toBe(false);
    expect(isCoreAction(action("bitten", 538_001))).toBe(false);
    expect(isCoreAction(action("escaped", -1))).toBe(false);
    expect(isCoreAction(action("escaped", Infinity))).toBe(false);
    expect(isCoreAction(action("escaped", 100_000.5))).toBe(false);
    expect(chapterReducer(createInitialState(CHAPTER_1_SCENARIO), action("escaped", 100_000)).accepted).toBe(false);
  });
});
