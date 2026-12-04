import * as T from "three";

export const CITY_VACANT_SOIL_URL = "assets/saigon/park/garden-loam-color.webp";
export const CITY_VACANT_SOIL_TILE_M = 4.5;
const LOAM_RESOLUTION = 512;

/** The existing 36 kB loam albedo is already shipped for the park. Keep a
 * matching placeholder until it arrives so the city needn't wait or recompile. */
export function makeCityVacantGroundTexture(widthM: number, depthM: number, software: boolean): T.Texture {
  const placeholder = document.createElement("canvas");
  placeholder.width = placeholder.height = LOAM_RESOLUTION;
  const ctx = placeholder.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#594c3b";
    ctx.fillRect(0, 0, LOAM_RESOLUTION, LOAM_RESOLUTION);
  }
  const texture = new T.CanvasTexture(placeholder);
  texture.name = CITY_VACANT_SOIL_URL;
  texture.colorSpace = T.SRGBColorSpace;
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.repeat.set(widthM / CITY_VACANT_SOIL_TILE_M, depthM / CITY_VACANT_SOIL_TILE_M);
  texture.anisotropy = software ? 1 : 4;
  let disposed = false;
  texture.addEventListener("dispose", () => { disposed = true; });
  new T.ImageLoader().load(`${import.meta.env.BASE_URL}${CITY_VACANT_SOIL_URL}`, image => {
    // WebGL allocates immutable texture storage; only swap at the same size.
    if (disposed || image.width !== LOAM_RESOLUTION || image.height !== LOAM_RESOLUTION) return;
    texture.image = image;
    texture.needsUpdate = true;
  });
  return texture;
}
