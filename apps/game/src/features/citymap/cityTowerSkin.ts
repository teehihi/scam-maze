import * as THREE from "three";

function paintTowerAtlas(): [THREE.CanvasTexture, THREE.CanvasTexture] {
  const albedo = document.createElement("canvas");
  const emission = document.createElement("canvas");
  albedo.width = emission.width = 256;
  albedo.height = emission.height = 256;
  const c = albedo.getContext("2d")!;
  const light = emission.getContext("2d")!;
  c.fillStyle = "#8a8c89";
  light.fillStyle = "#000";
  c.fillRect(0, 0, 256, 256);
  light.fillRect(0, 0, 256, 256);
  // Four stories and eight mullion bays per repeat. Only occasional interior windows emit.
  for (let row = 0; row < 4; row++) {
    for (let bay = 0; bay < 8; bay++) {
      const x = bay * 32, y = row * 64;
      const seed = (bay * 19 + row * 11 + bay * row * 7 + 3) % 23;
      const lit = seed < 4;
      c.fillStyle = "#3f474d";
      c.fillRect(x + 1, y + 4, 30, 49);
      const glass = c.createLinearGradient(0, y + 6, 0, y + 49);
      glass.addColorStop(0, lit ? "#8b8271" : seed % 4 === 0 ? "#95a6ab" : "#7e919a");
      glass.addColorStop(1, lit ? "#5c5146" : "#374955");
      c.fillStyle = glass;
      c.fillRect(x + 3, y + 6, 26, 45);
      c.fillStyle = "rgba(20,27,32,.36)";
      c.fillRect(x + 3, y + 37, 26, 1);
      if (lit) {
        light.fillStyle = seed % 2 === 0 ? "#dbb387" : "#c2c3b6";
        light.fillRect(x + 4, y + 9, 24, 36);
        light.fillStyle = "#756557";
        light.fillRect(x + 5, y + 10, 5, 34);
      }
    }
    c.fillStyle = "#626760";
    c.fillRect(0, row * 64 + 54, 256, 2);
    c.fillStyle = "#a2a499";
    c.fillRect(0, row * 64 + 62, 256, 2);
  }
  return [albedo, emission].map((canvas) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return tex;
  }) as [THREE.CanvasTexture, THREE.CanvasTexture];
}

export function makeCityTowerSkin(): THREE.MeshStandardMaterial {
  const [map, emissiveMap] = paintTowerAtlas();
  const material = new THREE.MeshStandardMaterial({
    map, emissiveMap, emissive: "#fff2dc", emissiveIntensity: 0,
    color: "#f2f4f4", roughness: 0.63, metalness: 0.12,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <uv_vertex>", `#include <uv_vertex>
      #ifdef USE_INSTANCING
      float towerX = length(instanceMatrix[0].xyz);
      float towerY = length(instanceMatrix[1].xyz);
      float towerZ = length(instanceMatrix[2].xyz);
      // Whole horizontal repeats close the cylinder seam. Keep the story pitch proportional to world height.
      vec2 towerRepeat = vec2(max(1.0, floor(3.06 * (towerX + towerZ) / 12.8 + 0.5)),
        max(0.5, floor(towerY / 3.15 + 0.5) * 0.25));
      vMapUv *= towerRepeat;
      vEmissiveMapUv *= towerRepeat;
      #endif
    `);
  };
  material.customProgramCacheKey = () => "saigon-tower-curtain-wall";
  return material;
}
