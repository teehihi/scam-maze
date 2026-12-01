import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { installSaigonDaySky, SAIGON_FAR_CLOUD_HEIGHT_M, SAIGON_NEAR_CLOUD_HEIGHT_M, SAIGON_DAY_SKY_URL } from "./saigonDaySky";

describe("visible daytime sky", () => {
  it("keeps live night and weather uniforms, degrades without a texture, and restores the shared dome", () => {
    const original = new THREE.ShaderMaterial({
      uniforms: {uNight:{value:0.95},uRain:{value:0.2},uTime:{value:15},uCloudCover:{value:.18}},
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
    expect(material.uniforms.uTime).toBe(original.uniforms.uTime);
    expect(material.uniforms.uCloudCover).toBe(original.uniforms.uCloudCover);
    expect(texture.generateMipmaps).toBe(false);
    expect(texture.minFilter).toBe(THREE.LinearFilter);
    expect(material.uniforms.uSaigonDaySkyReady.value).toBe(0);
    loaded?.(texture);
    expect(material.uniforms.uSaigonDaySkyReady.value).toBe(1);
    expect(material.fragmentShader).toContain("1.0 - smoothstep(0.09, 0.4, uNight)");
    expect(material.fragmentShader).toContain("1.0 - smoothstep(0.0, 0.17, uRain)");
    expect(material.fragmentShader).toContain("saigonCloudMatte(x + period, v, nearLayer)");
    expect(material.fragmentShader).toContain("mix(outgoing, incoming, smoothstep(0.0, overlap, x))");
    expect(SAIGON_FAR_CLOUD_HEIGHT_M).toBeGreaterThan(SAIGON_NEAR_CLOUD_HEIGHT_M * 2);
    expect(material.fragmentShader).toContain("direction.xz * (height / max(direction.y, 0.002))");
    expect(material.fragmentShader).toContain("point - wind * elapsed");
    expect(material.fragmentShader).toContain(`saigonWindProjectedCloudUV(d, ${SAIGON_FAR_CLOUD_HEIGHT_M.toFixed(1)}`);
    expect(material.fragmentShader).toContain(`saigonWindProjectedCloudUV(d, ${SAIGON_NEAR_CLOUD_HEIGHT_M.toFixed(1)}`);
    expect(material.fragmentShader).toContain("sampleSaigonCloudLayer(farUV.x, farUV.y, 0.0)");
    expect(material.fragmentShader).toContain("sampleSaigonCloudLayer(nearUV.x, nearUV.y, 1.0)");
    expect(material.fragmentShader).toContain("vec3 blue = saigonClearBlue(panoV)");
    expect(material.fragmentShader).toContain("clearPatch * midday");
    expect(material.fragmentShader).toContain("1.0 - smoothstep(0.44, 0.68, uCloudCover)");
    expect(material.fragmentShader).toContain("smoothstep(20.0, 80.0, uSaigonSkyHeight)");
    expect(material.fragmentShader).toContain("smoothstep(-0.009, 0.028, d.y)");
    expect(original.fragmentShader).not.toContain("uSaigonDaySky");
    restore();
    expect(sky.material).toBe(original);
    expect(dispose).toHaveBeenCalledOnce();
  });

  it.each([["preview", 1, 1.3], ["chapter", 2, 1.26]] as const)(
    "calibrates only the HDR gameplay target in %s",
    (presentation, mode, exposure) => {
      const original = new THREE.ShaderMaterial({fragmentShader:"void main(){ gl_FragColor = vec4(col, 1.0); }"});
      const sky = new THREE.Mesh(new THREE.SphereGeometry(), original);
      const onBeforeRender = vi.fn();
      sky.onBeforeRender = onBeforeRender;
      const loader = new THREE.TextureLoader();
      vi.spyOn(loader, "load").mockReturnValue(new THREE.Texture());
      const restore = installSaigonDaySky(sky, loader, presentation);
      const renderTarget = vi.fn();
      const renderer = { getRenderTarget: renderTarget, toneMappingExposure: 1.3 } as unknown as THREE.WebGLRenderer;
      const camera = new THREE.Camera();
      const draw = () => {
        camera.updateMatrixWorld();
        sky.onBeforeRender(renderer, new THREE.Scene(), camera, sky.geometry, sky.material, null as never);
      };

      draw();
      expect(sky.material.uniforms.uSaigonSkyPresentation.value).toBe(0);
      expect(sky.material.uniforms.uSaigonSkyHeight.value).toBe(0);

      const hdr = new THREE.WebGLRenderTarget(16, 16, {type:THREE.HalfFloatType});
      renderTarget.mockReturnValue(hdr);
      draw();
      expect(sky.material.uniforms.uSaigonSkyPresentation.value).toBe(0);
      hdr.depthTexture = new THREE.DepthTexture(16, 16);
      camera.position.y = 74.96;
      draw();
      expect(sky.material.uniforms.uSaigonSkyHeight.value).toBe(74.96);
      expect(sky.material.uniforms.uSaigonSkyPresentation.value).toBe(mode);
      expect(sky.material.uniforms.uSaigonSkyExposure.value).toBe(exposure);
      expect(onBeforeRender).toHaveBeenCalledTimes(3);
      hdr.dispose();

      restore();
      expect(sky.onBeforeRender).toBe(onBeforeRender);
      expect(sky.material).toBe(original);
    },
  );

});
