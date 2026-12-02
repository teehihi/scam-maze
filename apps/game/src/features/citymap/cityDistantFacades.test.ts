import * as T from "three";
import { describe, expect, it } from "vitest";
import { addDistantFacadeLayer, distantFacadeFor, withDistantFacadeData } from "./cityDistantFacades";
import type { CityBuilding } from "./cityGen";
import type { Part } from "./cityMesh";

const lot: CityBuilding = { id:"test", district:"test",x0:-2,x1:2,z0:-3,z1:3,floors:3,heightM:9,
  kind:"house",facing:"s",on:"street" };
const box: Part = { x:0, y:0, z:0, sx:4, sy:9, sz:6, color:"#b9b0a5" };

describe("coarse residential walls", () => {
  it("keeps a stable atlas row on ordinary wall shells without painting protected anchors or utilities", () => {
    expect(distantFacadeFor(lot,9,3)).toEqual({facing:"s",tile:3});
    expect(distantFacadeFor(lot,9,8)).toEqual({facing:"s",tile:5});
    for (const excluded of [{...lot,anchor:"bitexco"},{...lot,walkable:true},{...lot,kind:"market"},{...lot,kind:"metro-site"}]) {
      expect(distantFacadeFor(excluded,9,3)).toBeUndefined();
    }
    expect(distantFacadeFor(lot,1.2,1)).toBeUndefined();
  });

  it("preserves grouped wall and roof draw indices and uploads only static instance flags", () => {
    const geometry = new T.BoxGeometry();
    const qualified = withDistantFacadeData(geometry, [
      box, {...box,distantFacade:{facing:"w",tile:4}}, {...box,distantFacade:{facing:"n",tile:2}},
    ]);
    expect(qualified.groups).toEqual(geometry.groups);
    expect(qualified.index?.array).toEqual(geometry.index?.array);
    expect(geometry.getAttribute("aCityDistantFacade")).toBeUndefined();
    const flags = qualified.getAttribute("aCityDistantFacade");
    expect(flags).toBeInstanceOf(T.InstancedBufferAttribute);
    expect(flags.array).toEqual(new Float32Array([0,0,0,-1,0,4,0,-1,2]));
    geometry.dispose();
    qualified.dispose();
  });

  it("composes with the wall UV patch and the actual Standard shader without an extra material", () => {
    const material = new T.MeshStandardMaterial();
    const atlas = new T.Texture();
    const ready = {value: 0};
    let previous = false;
    material.onBeforeCompile = () => {previous=true;};
    addDistantFacadeLayer(material,atlas,ready);
    const shader = {
      ...T.ShaderLib.standard, uniforms: {},
    } as unknown as Parameters<typeof material.onBeforeCompile>[0];
    material.onBeforeCompile(shader, {} as T.WebGLRenderer);
    expect(previous).toBe(true);
    expect(shader.uniforms.uCityDistantAtlas.value).toBe(atlas);
    expect(shader.uniforms.uCityDistantReady).toBe(ready);
    expect(shader.vertexShader).toContain("distance(cameraPosition,boxCenter)");
    expect(shader.vertexShader).toContain("abs(normal.y)");
    expect(shader.fragmentShader).toContain("textureGrad(uCityDistantAtlas");
    expect(shader.fragmentShader).not.toContain("#include <map_fragment>");
    expect(shader.fragmentShader).not.toContain("#ifdef USE_INSTANCING");
    material.dispose();
    atlas.dispose();
  });
});
