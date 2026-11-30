import { describe, expect, it, vi } from "vitest";
import { createSuperCubStopDialogue } from "./chapterSuperCubDialogue";

describe("Super Cub roadside conversation", () => {
  it("lets the driver speak before presenting a single cash choice", () => {
    let pending = true;
    const commit = vi.fn(() => { pending = false; return true; });
    const d = createSuperCubStopDialogue(() => pending, () => true, commit);
    expect(d.open()).toBe(true);
    expect(d.dialogue?.currentText.vi).toContain("thêm ba chục");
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
