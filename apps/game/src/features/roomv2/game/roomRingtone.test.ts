import { describe, expect, it, vi } from "vitest";
import { ROOM_RINGTONE_MP3, ROOM_RINGTONE_OGG, RoomRingtone } from "./roomRingtone";

const dest = {} as AudioNode;

function setup() {
  const sources: Array<{
    loop: boolean;
    onended: (() => void) | null;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
  }> = [];
  const gains: Array<{
    gain: {
      value: number;
      cancelScheduledValues: ReturnType<typeof vi.fn>;
      setTargetAtTime: ReturnType<typeof vi.fn>;
    };
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }> = [];
  const ctx = {
    state: "running",
    currentTime: 20,
    decodeAudioData: vi.fn(async (_data: ArrayBuffer) => ({ duration: 35 }) as AudioBuffer),
    createBufferSource() {
      const source = { loop: false, onended: null, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() };
      sources.push(source);
      return source;
    },
    createGain() {
      const node = {
        gain: { value: 0, cancelScheduledValues: vi.fn(), setTargetAtTime: vi.fn() },
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      gains.push(node);
      return node;
    },
  };
  const getAudio = vi.fn(async (_path: RequestInfo | URL, _init?: RequestInit) => new Response(new ArrayBuffer(4)));
  const ring = new RoomRingtone(ctx as unknown as AudioContext, [ROOM_RINGTONE_OGG, ROOM_RINGTONE_MP3], getAudio);
  return { ring, ctx, sources, gains, getAudio };
}

describe("room ringtone", () => {
  it("prepares once without playing and routes a warmed call immediately", async () => {
    const { ring, ctx, sources, gains, getAudio } = setup();
    await Promise.all([ring.prepare(), ring.prepare()]);
    expect(getAudio).toHaveBeenCalledTimes(1);
    expect(ctx.decodeAudioData).toHaveBeenCalledTimes(1);
    expect(sources).toHaveLength(0);

    ring.start(dest, .5);
    ring.start(dest, .5);

    expect(sources).toHaveLength(1);
    expect(sources[0].loop).toBe(true);
    expect(sources[0].start).toHaveBeenCalledExactlyOnceWith(20);
    expect(gains[0].connect).toHaveBeenCalledExactlyOnceWith(dest);
    expect(gains[0].gain.value).toBeCloseTo(1.1);
    ring.setLevel(.2);
    expect(gains[0].gain.setTargetAtTime).toHaveBeenCalledWith(expect.closeTo(.44, 6), 20, .018);
  });

  it("does not call the browser's native fetch with the controller as receiver", async () => {
    const { ctx, sources } = setup();
    const nativeLikeFetch = vi.fn(function (this: unknown) {
      if (this instanceof RoomRingtone) throw new TypeError("Illegal invocation");
      return Promise.resolve(new Response(new ArrayBuffer(4)));
    });
    vi.stubGlobal("fetch", nativeLikeFetch);
    try {
      const ring = new RoomRingtone(ctx as unknown as AudioContext, [ROOM_RINGTONE_OGG]);
      ring.start(dest);
      await ring.prepare();
      expect(nativeLikeFetch).toHaveBeenCalledTimes(1);
      expect(sources).toHaveLength(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("tries the other format on a decode failure", async () => {
    const { ring, getAudio, ctx, sources } = setup();
    ctx.decodeAudioData.mockRejectedValueOnce(new Error("Unsupported Vorbis"));
    ring.start(dest);
    await ring.prepare();
    expect(getAudio.mock.calls.map(([path]) => path)).toEqual([ROOM_RINGTONE_OGG, ROOM_RINGTONE_MP3]);
    expect(sources).toHaveLength(1);
  });

  it("does not ring late when answered while loading, and reuses the decoded clip", async () => {
    const { ring, getAudio, sources } = setup();
    ring.start(dest);
    ring.stop();
    await ring.prepare();
    expect(sources).toHaveLength(0);
    ring.start(dest);
    expect(getAudio).toHaveBeenCalledTimes(1);
    expect(sources).toHaveLength(1);
  });

  it("stops on the audio clock and never overlaps a rapid replacement ring", async () => {
    const { ring, ctx, sources, gains } = setup();
    await ring.prepare();
    ring.start(dest);
    ring.stop();
    ring.stop();
    expect(sources[0].stop).toHaveBeenCalledExactlyOnceWith(20.07);

    ctx.currentTime = 20.02;
    ring.start(dest);
    expect(sources).toHaveLength(2);
    expect(sources[0].stop).toHaveBeenLastCalledWith(20.02);
    expect(sources[0].disconnect).toHaveBeenCalledOnce();
    expect(gains[0].disconnect).toHaveBeenCalledOnce();

    ring.stop();
    sources[1].onended?.();
    expect(gains[1].disconnect).toHaveBeenCalledOnce();
  });

  it("cancels pending work when the room is left", async () => {
    const { ring, getAudio, ctx, sources } = setup();
    ring.start(dest);
    const pending = ring.prepare();
    const signal = getAudio.mock.calls[0][1]?.signal;
    ring.dispose();
    await pending;
    expect(signal?.aborted).toBe(true);
    expect(ctx.decodeAudioData).not.toHaveBeenCalled();
    expect(sources).toHaveLength(0);
  });
});
