import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { installSaigonDaySky, SAIGON_DAY_SKY_URL } from "./saigonDaySky";

describe("visible daytime sky", () => {
  it("keeps live night and weather uniforms, degrades without a texture, and restores the shared dome", () => {
    const original = new THREE.ShaderMaterial({
      uniforms: {uNight:{value:0.95},uRain:{value:0.2}},
      fragmentShader:"void main(){ gl_FragColor = vec4(col, 1.0); }",
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(),original);
    const texture = new THREE.Texture();
    const dispose = vi.spyOn(texture,"dispose");
    let loaded: ((t:THREE.Texture)=>void)|undefined;
    const loader = new THREE.TextureLoader();
    vi.spyOn(loader,"load").mockImplementation((url, done) => {
      expect(url).toBe(SAIGON_DAY_SKY_URL);
      loaded=done;
      return texture;
    });
    const restore = installSaigonDaySky(sky,loader);
    const material=sky.material;
    expect(material).not.toBe(original);
    expect(material.uniforms.uNight).toBe(original.uniforms.uNight);
    expect(material.uniforms.uRain).toBe(original.uniforms.uRain);
    expect(material.uniforms.uSaigonDaySkyReady.value).toBe(0);
    loaded?.(texture);
    expect(material.uniforms.uSaigonDaySkyReady.value).toBe(1);
    expect(material.fragmentShader).toContain("1.0 - smoothstep(0.09, 0.4, uNight)");
    expect(original.fragmentShader).not.toContain("uSaigonDaySky");
    restore();
    expect(sky.material).toBe(original);
    expect(dispose).toHaveBeenCalledOnce();
  });
});
