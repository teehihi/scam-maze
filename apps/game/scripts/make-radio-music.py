"""Render the two original, loopable chapter radio recordings (NumPy + FFmpeg).
Run from apps/game with: python3 scripts/make-radio-music.py
No imported recordings, loops, samples, or external artist melodies.
"""
from pathlib import Path
import subprocess
import wave
import tempfile

import numpy as np

RATE = 32000
OUT = Path(__file__).resolve().parents[1] / "src/features/roomv2/game/radio"


def compose(tempo, chords, lead, style):
    dt = 60.0 / tempo
    size = round(RATE * dt * 32)
    mix = np.zeros(size)
    rng = np.random.default_rng(867 if style == "lofi" else 142)
    beat = np.pi * 2

    def add(start, duration, gain, instrument, note=0):
        t = np.arange(round(RATE * duration * dt)) / RATE
        progress = t / (duration * dt)
        f = 440 * 2 ** ((note - 69) / 12)
        phase = beat * f * t
        start_index = round(start * dt * RATE)
        end = np.minimum(1, (1 - progress) * 24)
        if instrument == "keys":
            mod = np.sin(phase * 2.0009) * .63 * np.exp(-t * 1.9)
            sig = (np.sin(phase + mod) * .83 + np.sin(phase * 2.002) * .17) * np.exp(-t * 2.5)
        elif instrument == "pad":
            sig = (np.sin(phase * .9985) + np.sin(phase * 1.0016) + .18 * np.sin(2 * phase)) * .46
        elif instrument == "bass":
            sig = (np.sin(phase) + .24 * np.sin(phase * 2)) * np.exp(-t * 3.5)
        elif instrument == "pluck":
            sig = (np.sin(phase) + .5 * np.sin(phase * 2) * np.exp(-t * 5)
                   + .22 * np.sin(phase * 3) * np.exp(-t * 10)) * np.exp(-t * 3.4)
        elif instrument == "kick":
            sig = np.sin(beat * (48 * t + 52 * (1 - np.exp(-t * 18)) / 18)) * np.exp(-t * 14)
        else:
            noise = rng.standard_normal(len(t))
            if instrument == "hat":
                sig = (noise - np.roll(noise, 1)) * .3 * np.exp(-t * 47)
            else:
                sig = (noise * .53 + np.sin(beat * 189 * t) * .2 * np.exp(-t * 28)) * np.exp(-t * 19)
        attack = np.minimum(1, progress * (5 if instrument == "pad" else 47))
        if instrument == "pad":
            end = np.minimum(1, (1 - progress) * 3.5)
        indices = (start_index + np.arange(len(t))) % size
        mix[indices] += sig * attack * end * gain

    for bar in range(8):
        chord = chords[(bar // 2) % len(chords)]
        root, *voicing = chord
        for i, note in enumerate(voicing):
            if style == "lofi":
                add(bar * 4 + i * .023, 3.6, .095, "keys", note)
                add(bar * 4 + 2.76 + i * .026, 1.8, .052, "keys", note)
                add(bar * 4 - .22, 4.5, .035, "pad", note)
            else:
                add(bar * 4 - .35, 4.7, .044, "pad", note)
        if style == "lofi":
            for tick, pitch in ((0, root), (1.68, root), (2.5, root + 7), (3.45, root + 12)):
                add(bar * 4 + tick, .64, .14, "bass", pitch)
            for tick in (0, 2.53):
                add(bar * 4 + tick, .52, .22, "kick")
            for tick in (1.03, 3.03):
                add(bar * 4 + tick, .29, .16, "snare")
            for eighth in range(8):
                add(bar * 4 + eighth * .5 + (.046 if eighth % 2 else 0), .21,
                    .022 if eighth % 2 else .043, "hat")
        else:
            for i, n in enumerate((root + 12, voicing[1], voicing[0], voicing[2], root + 19, voicing[0], voicing[2], voicing[1])):
                add(bar * 4 + i * .5, 1.10, .12 if i % 2 == 0 else .084, "pluck", n)
            add(bar * 4, 1.25, .1, "bass", root)
            add(bar * 4 + 2, 1.2, .077, "bass", root + 7)
        for tick, pitch, duration in lead[bar]:
            add(bar * 4 + tick, duration, .10, "keys" if style == "lofi" else "pluck", pitch)

    # Circular ambience avoids a tail drop at the loop wrap. One stable soft peak for either station.
    mix += .075 * np.roll(mix, round(.073 * RATE)) + .052 * np.roll(mix, round(.179 * RATE))
    mix = np.tanh(mix * 1.7)
    return (mix / (np.max(np.abs(mix)) or 1) * 22800).astype("<i2")


def write(name, samples):
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as folder:
        source = Path(folder) / "score.wav"
        with wave.open(str(source), "wb") as wav:
            wav.setnchannels(1)
            wav.setsampwidth(2)
            wav.setframerate(RATE)
            wav.writeframes(samples.tobytes())
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(source),
                        "-c:a", "libmp3lame", "-b:a", "48k", str(OUT / name)], check=True)


write("night-drive.mp3", compose(80, [
    (42, 54, 57, 61, 64), (38, 54, 57, 61, 64), (45, 55, 59, 62, 66), (40, 56, 59, 62, 66),
], [
    [(1.5, 73, .75), (2.55, 76, .82), (3.57, 73, .45)], [(1.1, 69, 1.2), (2.8, 68, 1.1)],
    [(0.5, 64, 1.0), (2.2, 69, .62), (3.12, 73, 1.1)], [(1.7, 76, .65), (2.66, 73, .85)],
    [(0.78, 78, 1.25), (2.64, 74, .51), (3.37, 71, .55)], [(0.6, 67, .7), (1.51, 71, .68), (3.0, 74, .95)],
    [(0.9, 68, 1.0), (2.65, 71, .7), (3.39, 74, .53)], [(1.51, 76, .7), (2.65, 71, 1.15)],
], "lofi"))

write("riverside.mp3", compose(94, [
    (41, 57, 60, 64, 67), (48, 55, 60, 62, 67), (45, 57, 60, 64, 67), (43, 55, 59, 62, 65),
], [
    [(0, 76, .94), (1.3, 79, .74), (2.6, 81, 1.1)], [(1.1, 79, .63), (2.0, 76, .86), (3.2, 72, .7)],
    [(0.35, 74, .65), (1.52, 79, .82), (2.91, 84, .82)], [(1, 79, 1.1), (2.7, 74, .83)],
    [(0, 76, .98), (1.2, 72, .65), (2.55, 69, 1.1)], [(1.1, 72, .72), (2.31, 76, .78), (3.3, 79, 1)],
    [(0.25, 77, .75), (1.45, 74, .76), (2.6, 71, .85)], [(0.8, 74, .83), (2.2, 79, .82), (3.4, 77, .55)],
], "acoustic"))
