import { DEFAULT_RADIO_STATION, DOG_CHASE_CUE, RADIO_STATIONS, type RadioStation } from "./radioTracks";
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
  private chasing = false;
  private radioPosition = 0;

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
      if (!this.track) this.start();
      else this.resume();
    } else {
      this.tuneRevision++;
      this.clearGestureWait();
      this.track?.pause();
    }
  }

  /** Reuse the chapter's one media element and gain; a browse preview is a real tune. */
  setStation(station: RadioStation) {
    if (station === this.station) {
      this.resume();
      return;
    }
    this.station = station;
    this.radioPosition = 0;
    if (!this.chasing) this.switchSource(0);
  }

  /** The cue takes over without saving a new station or losing its playback position. */
  setChase(active: boolean) {
    if (active === this.chasing) return;
    if (active) this.radioPosition = this.track?.currentTime ?? 0;
    this.chasing = active;
    this.switchSource(active ? 0 : this.radioPosition);
  }

  private activeSource(): string | undefined {
    return this.chasing ? DOG_CHASE_CUE : RADIO_STATIONS.find(({ id }) => id === this.station)?.src;
  }

  private switchSource(position: number) {
    this.tuneRevision++;
    this.clearGestureWait();
    const src = this.activeSource();
    const track = this.track;
    if (!track) {
      if (src && this.target > 0) this.start(position);
      return;
    }
    track.pause();
    if (!src) {
      track.removeAttribute("src");
      track.load();
      return;
    }
    track.src = src;
    // Setting currentTime before metadata sets the media element's default playback start.
    if (position > 0) track.currentTime = position;
    this.resume();
  }

  private start(position = this.chasing ? 0 : this.radioPosition) {
    if (typeof Audio === "undefined" || typeof this.ctx.createMediaElementSource !== "function") return;
    const src = this.activeSource();
    if (!src) return;
    const track = new Audio();
    track.loop = true;
    track.preload = "none";
    const source = this.ctx.createMediaElementSource(track);
    const level = this.ctx.createGain();
    level.gain.value = 0;
    source.connect(level).connect(this.out);
    track.src = src;
    if (position > 0) track.currentTime = position;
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
    if (!track?.paused || this.target <= 0 || !this.activeSource()) return;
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
