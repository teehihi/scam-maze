// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { BackgroundMusic, musicGain } from "./backgroundAudio";

afterEach(() => vi.unstubAllGlobals());

it("respects the music slider independently and ducks during speech or ringing", () => {
  expect(musicGain(.75, false, false)).toBeCloseTo(.18);
  expect(musicGain(.75, true, false)).toBeCloseTo(.0432);
  expect(musicGain(.75, true, true)).toBeCloseTo(.0216);
  expect(musicGain(0, false, false)).toBe(0);
  expect(musicGain(2, false, false)).toBe(.24);
});

it("streams one looping track, restores volume on the same source and stops cleanly on chapter exit", async () => {
  const play = vi.fn().mockRejectedValueOnce(new DOMException("gesture required", "NotAllowedError")).mockResolvedValue(undefined);
  const track = { paused: true, play, pause: vi.fn(), load: vi.fn(), removeAttribute: vi.fn() };
  vi.stubGlobal("Audio", class { constructor() { return track; } });
  const gain = { value: 1, setTargetAtTime: vi.fn() };
  const level = { gain, connect: vi.fn(), disconnect: vi.fn() };
  const source = { connect: vi.fn(() => level), disconnect: vi.fn() };
  const ctx = { currentTime: 1, createGain: () => level, createMediaElementSource: vi.fn(() => source) };
  const out = {} as AudioNode;
  const music = new BackgroundMusic(ctx as unknown as AudioContext, out);
  music.update(0, false, false);
  expect(ctx.createMediaElementSource).not.toHaveBeenCalled();
  music.update(1, false, false);
  expect(track).toMatchObject({ loop: true, src: "/assets/audio/soundtrack/trick-or-trust.mp3" });
  expect(level.connect).toHaveBeenCalledWith(out);
  await Promise.resolve(); await Promise.resolve();
  window.dispatchEvent(new Event("pointerdown"));
  expect(play).toHaveBeenCalledTimes(2);
  music.update(1, true, false);
  expect(gain.setTargetAtTime).toHaveBeenLastCalledWith(.0576, 1, .08);
  music.update(1, false, false);
  expect(gain.setTargetAtTime).toHaveBeenLastCalledWith(.24, 1, .55);
  expect(ctx.createMediaElementSource).toHaveBeenCalledTimes(1);
  music.dispose();
  expect(track.pause).toHaveBeenCalledOnce();
  expect(track.removeAttribute).toHaveBeenCalledWith("src");
  expect(source.disconnect).toHaveBeenCalledOnce();
});

it("previews, switches and turns off without allocating a second audio source or bypassing the current duck", () => {
  const track = { src: "", paused: true, play: vi.fn().mockResolvedValue(undefined),
    pause: vi.fn(), load: vi.fn(), removeAttribute: vi.fn() };
  vi.stubGlobal("Audio", class { constructor() { return track; } });
  const gain = { value: 1, setTargetAtTime: vi.fn() };
  const level = { gain, connect: vi.fn(), disconnect: vi.fn() };
  const element = { connect: vi.fn(() => level), disconnect: vi.fn() };
  const ctx = { currentTime: 1, createGain: () => level, createMediaElementSource: vi.fn(() => element) };
  const music = new BackgroundMusic(ctx as unknown as AudioContext, {} as AudioNode);
  music.setStation("off");
  music.update(.5, true, false);
  expect(ctx.createMediaElementSource).not.toHaveBeenCalled();
  music.setStation("blueHours");
  expect(track.src).toContain("blue-hours.mp3");
  expect(gain.setTargetAtTime).toHaveBeenLastCalledWith(.0288, 1, .9);
  music.setStation("welcomeToScammaze");
  expect(track.src).toContain("welcome-to-the-scammaze.mp3");
  expect(gain.setTargetAtTime).toHaveBeenLastCalledWith(.0288, 1, .9);
  expect(track.play).toHaveBeenCalledTimes(2);
  expect(ctx.createMediaElementSource).toHaveBeenCalledOnce();
  music.setStation("off");
  expect(track.removeAttribute).toHaveBeenCalledWith("src");
  music.resume();
  expect(track.play).toHaveBeenCalledTimes(2);
  music.dispose();
});

it("plays the chase cue independently of radio selection and resumes the same song position", () => {
  const track = { src: "", currentTime: 0, paused: true, play: vi.fn().mockResolvedValue(undefined),
    pause: vi.fn(), load: vi.fn(), removeAttribute: vi.fn() };
  vi.stubGlobal("Audio", class { constructor() { return track; } });
  const level = { gain: { value: 0, setTargetAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() };
  const element = { connect: vi.fn(() => level), disconnect: vi.fn() };
  const ctx = { currentTime: 1, createGain: () => level, createMediaElementSource: vi.fn(() => element) };
  const music = new BackgroundMusic(ctx as unknown as AudioContext, {} as AudioNode);
  music.setStation("blueHours");
  music.update(1, false, false);
  track.currentTime = 31;
  music.setChase(true);
  expect(track.src).toContain("running-from-sth.mp3");
  const plays = track.play.mock.calls.length;
  music.setChase(true);
  expect(track.play).toHaveBeenCalledTimes(plays);
  music.update(0, false, false);
  expect(track.pause).toHaveBeenCalled();
  track.currentTime = 7;
  music.setChase(false);
  expect(track.src).toContain("blue-hours.mp3");
  expect(track.currentTime).toBe(31);
  expect(track.play).toHaveBeenCalledTimes(plays);
  music.update(1, false, false);
  expect(track.play).toHaveBeenCalledTimes(plays + 1);

  music.setStation("off");
  music.setChase(true);
  expect(track.src).toContain("running-from-sth.mp3");
  music.setChase(false);
  expect(track.removeAttribute).toHaveBeenCalledWith("src");
  expect(ctx.createMediaElementSource).toHaveBeenCalledOnce();
  music.dispose();
});
