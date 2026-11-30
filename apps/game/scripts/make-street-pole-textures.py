"""Make neutral pole enamel maps from the project's licensed photo-based hoarding maps."""
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1] / "public/assets/saigon"
SOURCE = ROOT / "worksite"
OUTPUT = ROOT / "textures/street-pole"
SIZE = 384


def channel(name, mode):
    return Image.open(SOURCE / f"hoarding-{name}.webp").convert(mode).resize((SIZE, SIZE), Image.Resampling.LANCZOS)


def derib(data):
    """The repeated sheet corrugation is a column-wise signal, not pole detail."""
    return data - np.median(data, axis=0, keepdims=True)


def scale_detail(data):
    return np.clip(data / max(float(np.percentile(np.abs(data), 94)), 1.0), -1.5, 1.5)


def tile(data):
    """Crossfade opposite edges, retaining photographed detail through the interior."""
    result = data.copy()
    edge = 12
    for axis in (0, 1):
        grid = np.swapaxes(result, axis, 0)
        terminal = (grid[0] + grid[-1]) * .5
        for i in range(edge):
            alpha = (1 + np.cos(np.pi * i / edge)) * .5
            grid[i] = grid[i] * (1 - alpha) + terminal * alpha
            grid[-i-1] = grid[-i-1] * (1 - alpha) + terminal * alpha
    return result


def save(name, pixels):
    Image.fromarray(np.rint(pixels).clip(0, 255).astype(np.uint8)).save(
        OUTPUT / f"{name}.webp", format="WEBP", quality=91, method=6
    )


OUTPUT.mkdir(parents=True, exist_ok=True)
diffuse = channel("color", "L")
color = np.asarray(diffuse, dtype=float)
grain = derib(color - np.asarray(diffuse.filter(ImageFilter.GaussianBlur(2.7)), dtype=float))
conditions = scale_detail(derib(color))
coating = scale_detail(grain) * .57 + conditions * .43
# Neutral color multiplier; the actual red and ivory are independent vertex colors.
save("enamel-wear", tile(241 + 9*coating - 22*np.maximum(0, -coating-.42)))
rough = scale_detail(derib(np.asarray(channel("rough", "L"), dtype=float)))
save("enamel-roughness", tile(182 + rough*15 - coating*11))

normal = np.asarray(channel("normal", "RGB"), dtype=float)
nx = tile(derib(normal[:, :, 0] - 128)) / 126
ny = tile(derib(normal[:, :, 1] - 128)) / 126
# Retain the real normal variation, supported by the fine-scale photo relief.
relief = tile(scale_detail(grain))
nx = np.clip(nx*.72 - (np.roll(relief, -1, axis=1) - np.roll(relief, 1, axis=1))*.025, -.29, .29)
ny = np.clip(ny*.72 + (np.roll(relief, -1, axis=0) - np.roll(relief, 1, axis=0))*.025, -.29, .29)
nz = np.sqrt(1 - nx**2 - ny**2)
save("enamel-normal-gl", (np.stack((nx, ny, nz), axis=-1)+1)*127.5)
