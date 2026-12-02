/** The same owner-supplied recording, optimized for a spatial (mono) sound source. */
export const ROOM_RINGTONE_OGG = "/audio/ringtone.ogg";
export const ROOM_RINGTONE_MP3 = "/audio/ringtone.mp3";
const RING_GAIN = 2.2;
const FADE_SECONDS = 0.07;

function ringtoneUrls() {
  const probe = typeof document === "undefined" ? null : document.createElement("audio");
  return probe?.canPlayType('audio/ogg; codecs="vorbis"')
    ? [ROOM_RINGTONE_OGG, ROOM_RINGTONE_MP3]
    : [ROOM_RINGTONE_MP3, ROOM_RINGTONE_OGG];
}

interface Playback {
  source: AudioBufferSourceNode;
  gain: GainNode;
  stopping: boolean;
}

/**
 * One cached decode and at most one source per room. Scheduling and fades use the audio
 * clock, so a slow rendering frame can't interrupt the ringtone or delay cleanup.
 */
export class RoomRingtone {
  private readonly controller = new AbortController();
  private pending?: Promise<void>;
  private buffer?: AudioBuffer;
  private destination?: AudioNode;
  private level = 1;
  private playback?: Playback;

  private readonly ctx: AudioContext;
  private readonly urls: readonly string[];
  private readonly fetchAudio: typeof fetch;

  constructor(ctx: AudioContext, urls: readonly string[] = ringtoneUrls(),
    fetchAudio: typeof fetch = (...args) => fetch(...args)) {
    this.ctx = ctx;
    this.urls = urls;
    this.fetchAudio = fetchAudio;
  }

  /** Called when room audio goes live, never on the menu or on the first-frame gate. */
  prepare(): Promise<void> {
    if (this.buffer || this.controller.signal.aborted || this.ctx.state === "closed") return Promise.resolve();
    if (this.pending) return this.pending;

    const signal = this.controller.signal;
    const options: RequestInit & { priority: "low" } = { signal, priority: "low" };
    this.pending = (async () => {
      for (const url of this.urls) {
        if (signal.aborted) return;
        try {
          const response = await this.fetchAudio(url, options);
          if (!response.ok) continue;
          const bytes = await response.arrayBuffer();
          if (signal.aborted) return;
          const buffer = await this.ctx.decodeAudioData(bytes);
          if (signal.aborted || this.ctx.state === "closed") return;
          this.buffer = buffer;
          this.sync();
          return;
        } catch {
          // An advertised codec can still fail in decodeAudioData; try the other shipped encoding.
        }
      }
    })().finally(() => { this.pending = undefined; });
    return this.pending;
  }

  /** The source stays attached to the same emitter (or the carried-phone bus) until it ends. */
  start(destination: AudioNode, level = 1) {
    this.destination = destination;
    this.level = level;
    if (this.buffer) this.sync();
    else void this.prepare();
  }

  /** The carried caller bypasses the room emitter; its own gain follows the SFX setting. */
  setLevel(level: number) {
    this.level = level;
    const playback = this.playback;
    if (playback && !playback.stopping) {
      playback.gain.gain.setTargetAtTime(RING_GAIN * level, this.ctx.currentTime, 0.018);
    }
  }

  stop() {
    this.destination = undefined;
    if (!this.playback || this.playback.stopping) return;
    const playback = this.playback;
    const at = this.ctx.currentTime;
    playback.stopping = true;
    playback.gain.gain.cancelScheduledValues(at);
    playback.gain.gain.setTargetAtTime(0, at, FADE_SECONDS / 5);
    // Stop on the audio thread rather than asking a busy main thread to do it later.
    playback.source.stop(at + FADE_SECONDS);
  }

  private sync() {
    if (!this.buffer || !this.destination || this.controller.signal.aborted || this.ctx.state === "closed") return;
    if (this.playback?.stopping) this.clearImmediately();
    if (this.playback) return;
    const source = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    const playback = { source, gain, stopping: false };
    source.buffer = this.buffer;
    source.loop = true;
    gain.gain.value = RING_GAIN * this.level;
    source.connect(gain);
    gain.connect(this.destination);
    this.playback = playback;
    source.onended = () => this.detach(playback);
    source.start(this.ctx.currentTime);
  }

  private detach(playback: Playback) {
    playback.source.onended = null;
    playback.source.disconnect();
    playback.gain.disconnect();
    if (this.playback === playback) this.playback = undefined;
  }

  private clearImmediately() {
    if (!this.playback) return;
    try { this.playback.source.stop(this.ctx.currentTime); } catch { /* the context may already be closed */ }
    this.detach(this.playback);
  }

  dispose() {
    this.controller.abort();
    this.destination = undefined;
    this.buffer = undefined;
    this.clearImmediately();
  }
}
