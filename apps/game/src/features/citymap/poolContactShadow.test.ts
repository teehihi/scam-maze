import { ShaderChunk } from "three";
import { describe, expect, it } from "vitest";
import { poolContactShadowFragment } from "./poolContactShadow";

describe("pool contact-hardening shadow", () => {
  it("only replaces the directional-light shadow lookup and reuses the original atlas", () => {
    const shader=poolContactShadowFragment("#include <shadowmap_pars_fragment>\n#include <lights_fragment_begin>");
    expect(shader).toContain("sxPoolSunShadow( directionalShadowMap[ i ]");
    expect(shader).not.toContain("getShadow( directionalShadowMap[ i ]");
    expect(shader).toContain("getShadow( spotShadowMap[ i ]");
    expect(shader).toContain("getPointShadow( pointShadowMap[ i ]");
    expect(shader).toContain("return getShadow(depths, size, intensity, bias, radius, coord)");
    expect(shader).not.toContain("uniform sampler2D");
  });

  it("leaves a shader with no compatible receiving light stage untouched", () => {
    expect(poolContactShadowFragment(ShaderChunk.shadowmap_pars_fragment)).toBe(ShaderChunk.shadowmap_pars_fragment);
  });
});
