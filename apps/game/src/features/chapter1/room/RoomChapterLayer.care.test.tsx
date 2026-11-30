import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { restoreProgress, encodeProgress } from "../../../game/saves/chapterProgress";
import { LAST_SUBMISSION_SCENARIO } from "../../../game/narrative/chapter1/lastSubmission";
import { FRIDGE_MEAL } from "../../../game/narrative/fatigue";
import { DEFAULT_SETTINGS } from "../../../app/settingsStorage";
import { createInitialState } from "../../../game/narrative/reducer";
import { createChapterStore, type ChapterStore } from "../../../game/narrative/store";
import type { CoreAction } from "../../../game/narrative/types";
import type { RoomStoryCommands } from "../../roomv2/game/outside";
import { RoomChapterLayer } from "./RoomChapterLayer";
import { RoomStoryBridge } from "./roomStoryBridge";
import { fakeCommands, finishIntro, nullSaveSource } from "./testHarness";

vi.mock("../../../game/narrative/activeScenario", async (importOriginal) => importOriginal());
vi.mock("../../../i18n/narrative/lastSubmission.vi", async (importOriginal) => importOriginal());

const start: CoreAction = { type: "START_CHAPTER" };
const work = (minutes: number): CoreAction => ({ type: "WORK_ON_THESIS", minutes });

function mountCare(actions: CoreAction[], forceFatigue?: number) {
  const scratch = createChapterStore(createInitialState(LAST_SUBMISSION_SCENARIO), LAST_SUBMISSION_SCENARIO);
  for (const action of actions) expect(scratch.dispatch(action).accepted, JSON.stringify(action)).toBe(true);
  const initial = scratch.getState();
  const state = forceFatigue === undefined ? initial : { ...initial, resources: { ...initial.resources, fatigue: forceFatigue } };
  const bridge = new RoomStoryBridge();
  const watch = vi.fn<NonNullable<RoomStoryCommands["watchTaskMarker"]>>();
  const setFood = vi.fn();
  bridge.commands = { ...fakeCommands(), watchTaskMarker: watch, setFridgeMealAvailable: setFood };
  let store: ChapterStore | null = null;
  render(<RoomChapterLayer
    session={{ chapterId: "chapter-1", chapterNumber: 1, sceneId: "apartment", origin: "saved-game", restored: { state, pose: null } }}
    settings={DEFAULT_SETTINGS} bridge={bridge} saveSource={nullSaveSource} clockPaused
    onStoreReady={(next) => { store = next; }}
  />);
  finishIntro();
  if (!store) throw new Error("chapter store did not initialize");
  return { store: store as ChapterStore, bridge, watch, setFood };
}

describe("Alex's physical room recovery", () => {
  it("temporarily tracks the fridge, leaves the meal optional, and restores the same task after eating", () => {
    const rig = mountCare([start, work(240)]);
    const initial = rig.store.getState();
    const storyTask = screen.getByTestId("task-current");
    expect(screen.getByTestId("room-care-notice").getAttribute("data-care")).toBe("fridge");
    expect(rig.watch).toHaveBeenCalledWith("fridge", expect.any(Function));
    expect(storyTask.closest("[hidden]")).not.toBeNull();
    expect(rig.bridge.onInspectKey("fridge", "R")).toBe(false);

    act(() => {
      rig.bridge.onProp("fridge", "interact");
      rig.bridge.onFridgeOpen(true);
      rig.bridge.onProp("fridge", "inspect-ready");
    });
    expect(getComputedStyle(screen.getByTestId("objective-tracker-slot")).visibility).toBe("visible");
    expect(rig.bridge.actions("fridge")).toEqual([expect.objectContaining({ key: "R" })]);
    act(() => rig.bridge.onFridgeOpen(false));
    expect(rig.bridge.onInspectKey("fridge", "R")).toBe(false);
    expect(rig.store.getState().resources).toEqual(initial.resources);
    act(() => rig.bridge.onFridgeOpen(true));
    act(() => { expect(rig.bridge.onInspectKey("fridge", "R")).toBe(true); });
    const after = rig.store.getState();
    expect(after.world.fridgeMealTaken).toBe(true);
    expect(initial.resources.fatigue - after.resources.fatigue).toBe(FRIDGE_MEAL.recovery);
    expect(initial.resources.timeMinutes - after.resources.timeMinutes).toBe(FRIDGE_MEAL.minutes);
    expect(after.resources.thesisProgress).toBe(initial.resources.thesisProgress);
    expect(after.world.sleptMinutes).toBe(0);
    expect(rig.setFood).toHaveBeenCalledWith(false);
    expect(rig.bridge.onInspectKey("fridge", "R")).toBe(false);
    expect(screen.queryByTestId("room-care-notice")).toBeNull();
    act(() => rig.bridge.onProp("fridge", "inspect-end"));
    expect(storyTask.closest("[hidden]")).toBeNull();
    expect(screen.getByTestId("task-current")).toBe(storyTask);

    const restored = restoreProgress(encodeProgress(after, null, "start")!, LAST_SUBMISSION_SCENARIO);
    expect(restored.ok && restored.state.world.fridgeMealTaken).toBe(true);
    expect(restored.ok && restored.state.resources).toEqual(after.resources);
  });

  it("prioritizes sleep when exhausted, requires a deliberate R from bed, then resumes the story", () => {
    const rig = mountCare([start, work(60)], 75);
    const before = rig.store.getState();
    const storyTask = screen.getByTestId("task-current");
    expect(before.resources.fatigue).toBeGreaterThanOrEqual(70);
    expect(screen.getByTestId("room-care-notice").getAttribute("data-care")).toBe("sleep");
    expect(rig.watch).toHaveBeenCalledWith("bed", expect.any(Function));
    expect(storyTask.closest("[hidden]")).not.toBeNull();
    expect(rig.bridge.onInspectKey("bed", "R")).toBe(false);
    act(() => rig.bridge.onProp("bed", "inspect-ready"));
    expect(rig.bridge.actions("bed")).toEqual([expect.objectContaining({ key: "R" })]);
    expect(rig.bridge.onInspectKey("bed", "F")).toBe(false);
    act(() => { expect(rig.bridge.onInspectKey("bed", "R")).toBe(true); });
    expect(rig.store.getState().resources.fatigue).toBeLessThan(before.resources.fatigue);
    expect(before.resources.timeMinutes - rig.store.getState().resources.timeMinutes).toBe(360);
    expect(screen.queryByTestId("room-care-notice")).toBeNull();
    act(() => rig.bridge.onProp("bed", "inspect-end"));
    expect(storyTask.closest("[hidden]")).toBeNull();
    expect(screen.getByTestId("task-current")).toBe(storyTask);
  });

  it("keeps a partially recovered player on the bed break without granting another meal", () => {
    const rig = mountCare([start, work(450), { type: "REST", mode: "meal" }]);
    expect(screen.getByTestId("room-care-notice").getAttribute("data-care")).toBe("nap");
    act(() => {
      rig.bridge.onProp("fridge", "inspect-ready");
      rig.bridge.onFridgeOpen(true);
    });
    expect(rig.bridge.onInspectKey("fridge", "R")).toBe(false);
    act(() => rig.bridge.onProp("bed", "inspect-ready"));
    expect(rig.bridge.actions("bed")).toEqual([expect.objectContaining({ key: "F" }), expect.objectContaining({ key: "R" })]);
    act(() => { expect(rig.bridge.onInspectKey("bed", "F")).toBe(true); });
    expect(screen.queryByTestId("room-care-notice")).toBeNull();
  });
});
