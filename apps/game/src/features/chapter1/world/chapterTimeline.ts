// One continuous Chapter 1 timeline, with whole minutes committed to the replayable store.
import { CHAPTER1_REAL_MS_PER_GAME_MINUTE } from "../../../game/narrative/world";
const EPSILON = 1e-7;
interface TimelineClock {
  readMinutes(): number;
  commitMinutes(minutes: number): boolean;
  msPerGameMinute: number;
}

export class ChapterTimeline {
  private clock: TimelineClock | null = null;
  private remainder = 0;
  private previous: number | null = null;
  private running = false;
  private hostPaused = false;

  attach(clock: TimelineClock): () => void {
    this.clock = clock;
    this.previous = null;
    return () => {
      if (this.clock !== clock) return;
      this.clock = null;
      this.previous = null;
    };
  }

  setRunning(running: boolean): void {
    if (this.running === running) return;
    this.running = running;
    this.previous = null;
  }

  setHostPaused(paused: boolean): void {
    if (this.hostPaused === paused) return;
    this.hostPaused = paused;
    this.previous = null;
  }

  resetFrame(): void { this.previous = null; }

  isRunning(): boolean { return this.running && !this.hostPaused; }
  readGameSeconds(): number { return (this.clock?.readMinutes() ?? 0) * 60 + this.remainder; }
  readFractionSeconds(): number { return this.remainder; }

  // Traffic uses a playable duration (seconds), but is sampled on the exact
  // same timeline. Red/yellow clearance is not made ten times shorter.
  readTrafficSeconds(): number {
    return this.readGameSeconds() * (this.clock?.msPerGameMinute ?? CHAPTER1_REAL_MS_PER_GAME_MINUTE) / 60_000;
  }

  advanceGameSeconds(seconds: number): boolean {
    const clock = this.clock;
    if (!clock || !Number.isFinite(seconds) || seconds < 0) return false;
    const total = this.remainder + seconds;
    const minutes = Math.floor((total + EPSILON) / 60);
    const before = this.remainder;
    this.remainder = Math.max(0, total - minutes * 60);
    if (minutes && !clock.commitMinutes(minutes)) {
      this.remainder = before;
      return false;
    }
    return true;
  }

  step(nowMs: number, visible = true): void {
    if (!visible || !this.clock || !this.isRunning()) {
      this.resetFrame();
      return;
    }
    const prev = this.previous;
    this.previous = nowMs;
    if (prev === null || nowMs < prev) return;
    this.advanceGameSeconds((nowMs - prev) * 60 / this.clock.msPerGameMinute);
  }
}
