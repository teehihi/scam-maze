import { describe, expect, it, vi } from "vitest";
import { chapterDriverCustomResponse, chapterDriverReplies, createSuperCubStopDialogue, DRIVER_ASK_FARE, DRIVER_TAKE_RIDE } from "./chapterSuperCubDialogue";
import { resolveStoryNpcDialogue } from "../../../game/narrative/chapter1/storyCast";

describe("Super Cub roadside conversation", () => {
  it("lets the driver speak before presenting a single cash choice", () => {
    let pending = true;
    const commit = vi.fn(() => { pending = false; return true; });
    const d = createSuperCubStopDialogue(() => pending, () => true, commit);
    expect(d.open()).toBe(true);
    expect(d.dialogue?.currentText.vi).toContain("thêm ba mươi nghìn");
    expect(d.choose(0)).toBe(false);
    d.step(4.3);
    expect(d.dialogue?.turn.replies.map((reply) => reply.id)).toEqual(["walk", "pay-extra"]);
    expect(d.choose(1)).toBe(true);
    expect(d.choose(0)).toBe(false);
    expect(commit).toHaveBeenCalledExactlyOnceWith("pay-extra");
    d.step(4.1);
    expect(d.dialogue).toBeNull();
    expect(d.open()).toBe(false);
  });

  it("can be reopened while undecided and hides a fare that cannot be paid", () => {
    const d = createSuperCubStopDialogue(() => true, (option) => option === "walk", () => true);
    expect(d.open()).toBe(true);
    d.close();
    expect(d.open()).toBe(true);
    d.advance();
    expect(d.dialogue?.turn.replies.map((reply) => reply.id)).toEqual(["walk"]);
  });
});

it("shows three questions once and follows each answer with a real accept or decline instead of another question", () => {
  const scene = createSuperCubStopDialogue(() => true, () => true, () => true);
  scene.open();
  const turn = resolveStoryNpcDialogue("unverified_driver", { elapsedMinutes: 190, thesisProgress: 60, fatigue: 0, money: 2500000, flags: {} });
  const active = { ...scene.dialogue!, turn };
  const opening = chapterDriverReplies(active, true);
  expect(opening.map(({ id }) => id)).toEqual(["driver_ask_app", "driver_ask_plate", DRIVER_ASK_FARE, "driver_wait_bus"]);
  expect(new Set(opening.slice(0, 3).map(({ response }) => response.vi)).size).toBe(3);
  const fare = chapterDriverCustomResponse(active, opening[2], 8);
  expect(fare.currentText.vi).toContain("Sáu mươi nghìn tiền mặt");
  expect(fare.currentVoiceId).toBe("m02.driver.ask_fare");
  for (const { id } of opening.slice(0, 3)) {
    const answered = { ...active, askedReplyIds: [id] };
    expect(chapterDriverReplies(answered, false).map(({ id }) => id)).toEqual(["driver_wait_bus"]);
    const choices = chapterDriverReplies(answered, true);
    expect(choices.map(({ id }) => id)).toEqual([DRIVER_TAKE_RIDE, "driver_wait_bus"]);
    const accepted = chapterDriverCustomResponse(answered, choices[0], 9);
    expect(accepted.currentText.vi).toContain("lên đi!");
    expect(chapterDriverReplies(accepted, true)).toEqual([]);
  }
});

it.each([
  [0, "m02.driver.walk", 12.58],
  [1, "m02.driver.pay_extra", 11.22],
])("preserves the complete Vietnamese stop and follow-up recordings for option %s", (index, id, hold) => {
  const scene = createSuperCubStopDialogue(() => true, () => true, () => true, () => "vi");
  expect(scene.open()).toBe(true);
  expect(scene.dialogue?.currentVoiceId).toBe("m02.driver.stop");
  scene.step(4.3);
  expect(scene.choose(index)).toBe(false);
  scene.step(8.3);
  expect(scene.choose(index)).toBe(true);
  expect(scene.dialogue?.currentVoiceId).toBe(id);
  scene.step(hold - 0.1);
  expect(scene.dialogue).not.toBeNull();
  scene.step(0.2);
  expect(scene.dialogue).toBeNull();
});
