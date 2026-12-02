import { describe, expect, it } from "vitest";
import { createSaigonRiverWaterMaterials } from "./pbrTextures";

describe("Saigon near river water", () => {
  it("keeps the Landmark surface opaque, independent of the Bitexco reflecting pool", () => {
    const { landmark, reflectingPool } = createSaigonRiverWaterMaterials();
    expect(landmark).not.toBe(reflectingPool);
    expect(landmark.name).toBe("landmark-alluvial-water");
    expect(landmark.defines).toEqual({ LANDMARK_RIVER: 1 });
    expect(reflectingPool.defines).toEqual({});
    expect(landmark.transparent).toBe(false);
    expect(landmark.depthWrite).toBe(true);
    expect(landmark.uniforms.uWind.value).toBeGreaterThan(0);
    expect(reflectingPool.uniforms.uWind).toBeUndefined();
  });

  it("shares the world clock and weather, but not across independent scenes", () => {
    const { landmark, reflectingPool } = createSaigonRiverWaterMaterials();
    const other = createSaigonRiverWaterMaterials();
    for (const uniform of ["uTime", "uNight", "uRain", "uSunDir", "uFogColor", "uFogDensity", "uSkyHorizon"]) {
      expect(landmark.uniforms[uniform]).toBe(reflectingPool.uniforms[uniform]);
      expect(landmark.uniforms[uniform]).not.toBe(other.landmark.uniforms[uniform]);
    }
    reflectingPool.uniforms.uTime.value = 29.5;
    reflectingPool.uniforms.uRain.value = 0.8;
    expect(landmark.uniforms.uTime.value).toBe(29.5);
    expect(landmark.uniforms.uRain.value).toBe(0.8);
    expect(other.landmark.uniforms.uTime.value).toBe(0);
  });
});
