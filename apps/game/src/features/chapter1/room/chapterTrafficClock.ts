interface ChapterTraffic {
  signals: { update(seconds: number): void };
  step(input: { dt: number }): void;
}

interface StreetTimeline {
  readTrafficSeconds(): number;
  isRunning(): boolean;
}

/** Opt in only for Chapter 1. TestBus and the standalone Saigon preview are unchanged. */
export function bindChapterTrafficClock(traffic: ChapterTraffic, timeline: StreetTimeline): () => void {
  const signalUpdate = traffic.signals.update;
  const updateSignals: typeof signalUpdate = function () {
    // Use the shared scaled timeline to drive the controller before the same tick's
    // pedestrian/vehicle logic. Physical acceleration still uses the real frame dt.
    signalUpdate.call(traffic.signals, timeline.readTrafficSeconds());
  };
  const trafficStep = traffic.step;
  const step: typeof trafficStep = function (input) {
    if (!timeline.isRunning() || input.dt <= 0) return;
    trafficStep.call(traffic, input);
  };
  traffic.signals.update = updateSignals;
  traffic.step = step;
  return () => {
    if (traffic.signals.update === updateSignals) traffic.signals.update = signalUpdate;
    if (traffic.step === step) traffic.step = trafficStep;
  };
}
