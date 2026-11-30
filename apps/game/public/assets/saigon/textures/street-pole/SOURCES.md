# Street-name pole enamel

Photo-derived from [Corrugated Iron 02](https://polyhaven.com/a/corrugated_iron_02), photography by Sergej Majboroda, processing by Jenelle van Heerden, distributed by Poly Haven under [CC0 1.0](https://polyhaven.com/license).

The source maps already distributed with this game are in `assets/saigon/worksite`. For the round pole, their sheet ribs and green tint are removed. The retained photographed wear is remapped to neutral diffuse modulation, scalar roughness and an OpenGL tangent-space normal map. The original red/ivory bands are vertex colors, not transferred from the photo; the source does not affect the lettering, sign geometry or stripe widths.

To regenerate the three 384×384 WebP maps with Pillow/NumPy: `python3 apps/game/scripts/make-street-pole-textures.py` from the repository root.
