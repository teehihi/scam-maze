import { DEFAULT_RADIO_STATION, RADIO_STATIONS, type RadioStation } from "./radioTracks";
const MUSIC_BASE_GAIN = 0.24;
const SPEECH_MUSIC_GAIN = 0.24;
const RING_MUSIC_GAIN = 0.12;

export function musicGain(volume: number, speech: boolean, ringing: boolean): number {
  const v = Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : 0;
  return v * MUSIC_BASE_GAIN * (ringing ? RING_MUSIC_GAIN : speech ? SPEECH_MUSIC_GAIN : 1);
}

/** A separate gain gives speech/ringing priority without changing the player's saved volume. */
export class BackgroundMusic {
  private readonly ctx: AudioContext;
  private readonly out: AudioNode;
  private track?: HTMLAudioElement;
  private source?: MediaElementAudioSourceNode;
  private level?: GainNode;
  private target = 0;
  private waitingForGesture = false;
  private station: RadioStation = DEFAULT_RADIO_STATION;
  private tuneRevision = 0;

  constructor(ctx: AudioContext, out: AudioNode) {
    this.ctx = ctx;
    this.out = out;
  }

  update(volume: number, speech: boolean, ringing: boolean) {
    const next = musicGain(volume, speech, ringing);
    if (next === this.target) return;
    const quick = next < this.target;
    this.target = next;
    this.level?.gain.setTargetAtTime(next, this.ctx.currentTime, quick ? 0.08 : 0.55);
    if (next > 0) {
      if (this.station === "off") return;
      if (!this.track) this.start();
      else this.resume();
    }
  }

  /** Reuse the chapter's one media element and gain; a browse preview is a real tune. */
  setStation(station: RadioStation) {
    if (station === this.station) {
      this.resume();
      return;
    }
    this.station = station;
    this.tuneRevision++;
    this.clearGestureWait();
    const track = this.track;
    const src = RADIO_STATIONS.find(({ id }) => id === station)?.src;
    if (!track) {
      if (src && this.target > 0) this.start();
      return;
    }
    track.pause();
    if (!src) {
      track.removeAttribute("src");
      track.load();
      return;
    }
    track.src = src;
    this.resume();
  }

  private start() {
    if (typeof Audio === "undefined" || typeof this.ctx.createMediaElementSource !== "function") return;
    const src = RADIO_STATIONS.find(({ id }) => id === this.station)?.src;
    if (!src) return;
    const track = new Audio();
    track.loop = true;
    track.preload = "none";
    const source = this.ctx.createMediaElementSource(track);
    const level = this.ctx.createGain();
    level.gain.value = 0;
    source.connect(level).connect(this.out);
    track.src = src;
    this.track = track;
    this.source = source;
    this.level = level;
    level.gain.setTargetAtTime(this.target, this.ctx.currentTime, 0.9);
    this.resume();
  }

  /** May be retried on the next in-game user gesture if the browser blocked autoplay. */
  private readonly retry = () => {
    this.clearGestureWait();
    if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => {});
    this.resume();
  };

  resume() {
    const track = this.track;
    if (!track?.paused || this.target <= 0 || this.station === "off") return;
    const revision = this.tuneRevision;
    void track.play().then(() => {
      if (this.tuneRevision === revision) this.clearGestureWait();
    }).catch((err: unknown) => {
      if (this.track !== track || this.tuneRevision !== revision || this.waitingForGesture || !(err instanceof DOMException) || err.name !== "NotAllowedError") return;
      this.waitingForGesture = true;
      window.addEventListener("pointerdown", this.retry, true);
      window.addEventListener("click", this.retry, true);
      window.addEventListener("keydown", this.retry, true);
    });
  }

  private clearGestureWait() {
    if (!this.waitingForGesture) return;
    this.waitingForGesture = false;
    window.removeEventListener("pointerdown", this.retry, true);
    window.removeEventListener("click", this.retry, true);
    window.removeEventListener("keydown", this.retry, true);
  }

  dispose() {
    this.tuneRevision++;
    this.clearGestureWait();
    this.track?.pause();
    if (this.track) {
      this.track.removeAttribute("src");
      this.track.load();
    }
    this.source?.disconnect();
    this.level?.disconnect();
    this.track = undefined;
    this.source = undefined;
    this.level = undefined;
  }
}
