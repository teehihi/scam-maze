"""Generate the original, seamless precast concrete albedo; requires Pillow."""
import math
import random
import sys
from pathlib import Path
from PIL import Image

size = 256
rng = random.Random(20261204)
layers = [(i,j,weight,rng.uniform(0,math.tau)) for i,j,weight in [
    (1,0,3.5),(0,1,3),(2,3,2.5),(4,-1,2),
    (11,9,1.25),(14,-16,1),(39,47,.8),(49,-38,1),
]]
pixels = []
for y in range(size):
    for x in range(size):
        variation = sum(w * math.cos(math.tau * (i*x+j*y)/size+a) for i,j,w,a in layers)
        micrograin = rng.gauss(0, 1.45) - (rng.uniform(5,11) if rng.random() < .008 else 0)
        v = round(171 + variation + micrograin)
        pixels.append((v, v-1, v-4))
image = Image.new("RGB", (size,size))
image.putdata(pixels)
image.save(Path(sys.argv[1]), "WEBP", quality=82, method=6)
