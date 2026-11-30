// Chapter clock: elapsed play time advances the replayable story store.
import { useEffect, useLayoutEffect } from "react";
import type { ChapterStore } from "../../../game/narrative/store";
import type { ScenarioDefinition } from "../../../game/narrative/types";
import { elapsedMinutes, gameplayConfig } from "../../../game/narrative/world";
import type { ChapterTimeline } from "./chapterTimeline";

export interface WorldClockOptions {
  store: ChapterStore;
  scenario: ScenarioDefinition;
  timeline: ChapterTimeline;
  running: boolean;
}

export function useWorldClock({ store, scenario, timeline, running }: WorldClockOptions): void {
  const config = gameplayConfig(scenario);
  useLayoutEffect(() => timeline.attach({
    readMinutes: () => elapsedMinutes(store.getState(), scenario),
    commitMinutes: (minutes) => store.dispatch({ type: "ADVANCE_TIME", minutes }).accepted,
    msPerGameMinute: config.msPerGameMinute,
  }), [timeline, store, scenario, config.msPerGameMinute]);
  useLayoutEffect(() => {
    timeline.setRunning(running && config.clockRuns);
    return () => timeline.setRunning(false);
  }, [timeline, running, config.clockRuns]);
  useEffect(() => {
    if (!running || !config.clockRuns) return undefined;
    let frame: number;
    const reset = () => timeline.resetFrame();
    const tick = (now: number) => {
      timeline.step(now, !document.hidden);
      frame = window.requestAnimationFrame(tick);
    };
    document.addEventListener("visibilitychange", reset);
    frame = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", reset);
    };
  }, [timeline, running, config.clockRuns]);
}
