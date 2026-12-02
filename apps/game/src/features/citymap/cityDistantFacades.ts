import * as T from "three";
import type { CityBuilding, CitySide } from "./cityGen";
import type { Part } from "./cityMesh";
import { FACADE_BAND_UV } from "./cityFacadeBands";

/** Keep near materials unchanged; include the vertical distance when viewing from above. */
export const DISTANT_FACADE_BLEND = { near: 38, full: 104 } as const;
const facing: Record<CitySide, readonly [number, number]> = {
  n: [0,-1], s: [0,1], w: [-1,0], e: [1,0],
};
export interface DistantFacade {
  facing: CitySide;
  tile: number;
}

/** Main wall mass only: never dress authored or reserved anchors, roofs, or small utilities. */
export function distantFacadeFor(building: CityBuilding, shellHeight: number, tile: number): DistantFacade | undefined {
  const w = building.x1 - building.x0, d = building.z1 - building.z0;
  return !building.anchor && !building.walkable && building.on !== "anchor" &&
    building.kind !== "market" && building.kind !== "bridge" && building.kind !== "metro-site" &&
    shellHeight >= 5.2 && shellHeight <= 28 && w >= 3 && w <= 25 && d >= 3 && d <= 28
    ? { facing: building.facing, tile: Math.max(0, Math.min(5, Math.floor(tile))) }
    : undefined;
}

/** One static 12-byte flag per wall instance. Still the original two wall/roof batches. */
export function withDistantFacadeData(geometry: T.BufferGeometry, parts: readonly Part[]) {
  const result = geometry.clone();
  const data = new Float32Array(parts.length * 3);
  parts.forEach(({ distantFacade }, i) => {
    if (!distantFacade) return;
    const [x,z] = facing[distantFacade.facing];
    data[i*3] = x;
    data[i*3+1] = z;
    data[i*3+2] = distantFacade.tile;
  });
  result.setAttribute("aCityDistantFacade",new T.InstancedBufferAttribute(data,3));
  return result;
}

/**
 * Blend the existing rectified residential atlas into distant shell walls, not roofs.
 * No new wall planes, draw calls, texture request, render pass, shadow cost or CPU LOD scan.
 * Keep an instance's atlas choice fixed and sample a whole existing upper story per floor.
 */
export function addDistantFacadeLayer(
  material: T.MeshStandardMaterial,
  atlas: T.Texture,
  ready: T.IUniform<number>,
) {
  const previous = material.onBeforeCompile.bind(material);
  material.customProgramCacheKey = () => "city-facade-coarse-atlas-v2";
  material.onBeforeCompile = (shader, renderer) => {
    previous(shader,renderer);
    shader.uniforms.uCityDistantAtlas = { value: atlas };
    shader.uniforms.uCityDistantReady = ready;
    shader.vertexShader = shader.vertexShader.replace("#include <common>", `
      #include <common>
      varying vec2 vCityDistantUv;
      varying float vCityDistantTile;
      varying float vCityDistantAmount;
      #ifdef USE_INSTANCING
      attribute vec3 aCityDistantFacade;
      uniform float uCityDistantReady;
      #endif
    `).replace("#include <project_vertex>", `
      #include <project_vertex>
      #ifdef USE_INSTANCING
      vec2 frontage = aCityDistantFacade.xy;
      float hasFrontage = dot(frontage,frontage);
      float streetFace = step(.5,dot(normal.xz,frontage));
      vec3 boxCenter = (modelMatrix*vec4(instanceMatrix[3].xyz + vec3(0.0,instanceMatrix[1].y*.5,0.0),1.0)).xyz;
      float d = distance(cameraPosition,boxCenter);
      vCityDistantAmount = uCityDistantReady * hasFrontage *
        smoothstep(${DISTANT_FACADE_BLEND.near}.0,${DISTANT_FACADE_BLEND.full}.0,d) *
        mix(.66,.87,streetFace) * (1.0-step(.5,abs(normal.y)));
      float bayWidth = mix(6.4,4.8,streetFace);
      float faceWidth = abs(normal.x) > .5 ? length(instanceMatrix[2].xyz) : length(instanceMatrix[0].xyz);
      float floorHeight = length(instanceMatrix[1].xyz);
      vCityDistantUv = uv * vec2(facadePitch(faceWidth,bayWidth),facadePitch(floorHeight,3.12));
      float sideTile = abs(normal.x) > .5 ? (normal.x > 0.0 ? 2.0 : 4.0) : 1.0;
      vCityDistantTile = mod(aCityDistantFacade.z + (1.0-streetFace)*sideTile,6.0);
      #else
      vCityDistantUv = vec2(0.0);
      vCityDistantTile = 0.0;
      vCityDistantAmount = 0.0;
      #endif
    `);
    const [upperStart,upperEnd]=FACADE_BAND_UV.upper;
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `
      #include <common>
      varying vec2 vCityDistantUv;
      varying float vCityDistantTile;
      varying float vCityDistantAmount;
      uniform sampler2D uCityDistantAtlas;
    `).replace("#include <map_fragment>", T.ShaderChunk.map_fragment.replace(
      "diffuseColor *= sampledDiffuseColor;", `
      // Three defines USE_INSTANCING only on the vertex shader. Non-instanced
      // draws supply a zero blend instead of depending on a fragment macro.
      // Variant and weight are per wall instance/face, so mip derivatives stay stable.
      if (vCityDistantAmount > .002) {
        vec2 atlasCell = vec2(mod(vCityDistantTile,3.0),1.0-floor(vCityDistantTile/3.0));
        vec2 atlasScale = vec2(.958/3.0,.958*${upperEnd-upperStart}/2.0);
        vec2 atlasOrigin = (atlasCell+vec2(.021,.021+.958*${upperStart}))/vec2(3.0,2.0);
        vec2 at = atlasOrigin+fract(vCityDistantUv)*atlasScale;
        vec3 faceAlbedo = textureGrad(uCityDistantAtlas,at,dFdx(vCityDistantUv)*atlasScale,dFdy(vCityDistantUv)*atlasScale).rgb;
        sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb,faceAlbedo,vCityDistantAmount);
      }
      diffuseColor *= sampledDiffuseColor;`,
    ));
  };
  return material;
}
