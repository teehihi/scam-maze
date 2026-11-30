import { expect, it, vi } from "vitest";
import { TrafficSignalController } from "../../testbus/openworld/traffic/signalController";
import type { IntersectionSpec } from "../../testbus/openworld/traffic/types";
import { bindChapterTrafficClock } from "./chapterTrafficClock";
import { CHAPTER1_REAL_MS_PER_GAME_MINUTE } from "../../../game/narrative/world";
import { ChapterTimeline } from "../world/chapterTimeline";

it("drives the numbers, lamps and traffic from one source and freezes all of them on pause", () => {
  const signal = new TrafficSignalController([{
    id: "junction", signalized: true, phaseOffset: 0,
    nsGreenSec: 13, ewGreenSec: 14, amberSec: 3, allRedSec: 2,
  } as IntersectionSpec]);
  let minutes = 0;
  const timeline = new ChapterTimeline();
  timeline.attach({ readMinutes: () => minutes, commitMinutes: (n) => { minutes += n; return true; }, msPerGameMinute: CHAPTER1_REAL_MS_PER_GAME_MINUTE });
  timeline.setRunning(true);
  const step = vi.fn((_input: { dt: number }) => signal.update(3456));
  const traffic = { signals: signal, step };
  const unbind = bindChapterTrafficClock(traffic, timeline);
  const sample = (ms: number) => { timeline.step(ms); traffic.step({ dt: .05 }); };
  sample(0);
  expect(signal.getAxisState("junction", "ew")).toMatchObject({ lamp: "red", countdown: 18 });
  sample(17_000);
  expect(signal.getAxisState("junction", "ew")).toMatchObject({ lamp: "red", countdown: 1 });
  timeline.setHostPaused(true);
  sample(36_000);
  expect(step).toHaveBeenCalledTimes(2);
  expect(signal.getAxisState("junction", "ew").countdown).toBe(1);
  timeline.setHostPaused(false);
  sample(40_000);
  sample(41_000);
  expect(minutes).toBe(0);
  expect(timeline.readGameSeconds()).toBe(54);
  expect(signal.getAxisState("junction", "ew")).toMatchObject({ lamp: "green", countdown: 14 });
  unbind();
  expect(traffic.step).toBe(step);
});
