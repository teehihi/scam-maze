import * as T from "three";
import { CITY_RETAIL_ATLAS, type CityRetailSurface } from "./cityRetailFrontage";

/** One static mesh backs all nearby signs and displays: 2 triangles per plane, one shared material,
 * no per-store objects, fonts, canvas textures, per-frame CPU work or shader variants. */
export function buildCityRetailSurfaceGeometry(surfaces: readonly CityRetailSurface[]) {
  const xyz: number[] = [], uv: number[] = [], normals: number[] = [], colors: number[] = [], indices: number[] = [];
  const { columns, uPad, vPad } = CITY_RETAIL_ATLAS;
  for (const { kind, x, y, z, width, height, yaw, tile } of surfaces) {
    const cos = Math.cos(yaw), sin = Math.sin(yaw), i = xyz.length / 3;
    const column = tile % columns, row = Math.floor(tile / columns);
    const u0 = column / columns + uPad, u1 = (column + 1) / columns - uPad;
    const rowHeight = kind === "sign" ? .125 : .25;
    const rowTop = (kind === "sign" ? 1 : .5) - row * rowHeight;
    const v0 = rowTop - rowHeight + vPad, v1 = rowTop - vPad;
    const shade = kind === "display" ? .67 : 1;
    for (const [du, dv] of [[0,0],[1,0],[1,1],[0,1]] as const) {
      const along = (du - .5) * width;
      xyz.push(x + along*cos, y + (dv-.5)*height, z - along*sin);
      uv.push(du ? u1 : u0, dv ? v1 : v0);
      normals.push(sin,0,cos);
      colors.push(shade,shade,shade);
    }
    indices.push(i,i+1,i+2,i,i+2,i+3);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(xyz,3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv,2));
  geometry.setAttribute("normal", new T.Float32BufferAttribute(normals,3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}
