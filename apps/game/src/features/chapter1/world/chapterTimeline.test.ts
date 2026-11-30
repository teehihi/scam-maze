import { describe, expect, it } from "vitest";
import { ChapterTimeline } from "./chapterTimeline";
import { CHAPTER1_REAL_MS_PER_GAME_MINUTE } from "../../../game/narrative/world";

function setup(initial = 0) {
  let minutes = initial;
  const timeline = new ChapterTimeline();
  timeline.attach({
    readMinutes: () => minutes,
    commitMinutes: (delta) => { minutes += delta; return true; },
    msPerGameMinute: CHAPTER1_REAL_MS_PER_GAME_MINUTE,
  });
  timeline.setRunning(true);
  return { timeline, minutes: () => minutes };
}

describe("Chapter 1 continuous timeline", () => {
  it("advances one story minute per twenty active seconds and maps the same time to traffic", () => {
    const { timeline, minutes } = setup();
    timeline.step(100);
    timeline.step(5_900);
    expect(minutes()).toBe(0);
    expect(timeline.readTrafficSeconds()).toBeCloseTo(5.8);
    timeline.step(18_100);
    expect(minutes()).toBe(0);
    expect(timeline.readGameSeconds()).toBeCloseTo(54);
    expect(timeline.readTrafficSeconds()).toBeCloseTo(18);
    timeline.step(20_100);
    expect(minutes()).toBe(1);
  });

  it("retains partial minutes but does not accrue time in pause, Tasks or a hidden tab", () => {
    const { timeline, minutes } = setup();
    timeline.step(0);
    timeline.step(3_000);
    timeline.setHostPaused(true);
    timeline.step(20_000);
    timeline.setHostPaused(false);
    timeline.step(35_000);
    timeline.step(36_000, false);
    timeline.step(50_000);
    timeline.setRunning(false);
    timeline.step(52_000);
    timeline.setRunning(true);
    timeline.step(75_000);
    expect(minutes()).toBe(0);
    expect(timeline.readGameSeconds()).toBe(9);
    timeline.step(92_000);
    expect(minutes()).toBe(1);
  });

  it("adds only the exact remaining fraction for a deliberate time skip", () => {
    const { timeline, minutes } = setup(12);
    timeline.step(0);
    timeline.step(1650);
    expect(timeline.readGameSeconds()).toBeCloseTo(724.95);
    expect(timeline.advanceGameSeconds(119.25)).toBe(true);
    expect(minutes()).toBe(14);
    expect(timeline.readGameSeconds()).toBeCloseTo(844.2);
  });
});
