import * as T from "three";
import { describe, expect, it } from "vitest";
import { addSongXanhFacadeBounce, residenceWindowLight, songXanhStreetLightWeight } from "./citySongXanhNight";

describe("Sông Xanh night neighbourhood",()=>{
  it("lights the park-facing blocks with a smooth local falloff only",()=>{
    expect(songXanhStreetLightWeight(198,78)).toBe(1);
    expect(songXanhStreetLightWeight(153,52.5)).toBeGreaterThan(.8);
    expect(songXanhStreetLightWeight(200,-5)).toBeGreaterThan(.5);
    expect(songXanhStreetLightWeight(200,-55)).toBeLessThan(.25);
    expect(songXanhStreetLightWeight(0,0)).toBe(0);
  });
  it("preserves visited apartments and produces irregular mixed occupied windows",()=>{
    const states=[];
    for(let floor=2;floor<25;floor++) for(const bay of [-11,-6,6,11]) {
      const light=residenceWindowLight("A","x",1,floor,bay);
      if(floor===12||floor===24)expect(light).toBe("dark");
      states.push(light);
    }
    expect(new Set(states).size).toBe(3);
    expect(states.filter(x=>x!=="dark").length).toBeLessThan(states.length*.64);
  });
  it("composes with the original material shader and tracks the live night factor",()=>{
    const material=new T.MeshStandardMaterial();
    material.onBeforeCompile=shader=>{shader.vertexShader+="\n// original texture UV";};
    const clock={value:0};addSongXanhFacadeBounce(material,clock);
    const shader={uniforms:{},vertexShader:"#include <common>\n#include <project_vertex>",fragmentShader:"#include <common>\n#include <opaque_fragment>"};
    material.onBeforeCompile(shader as Parameters<typeof material.onBeforeCompile>[0],{} as T.WebGLRenderer);
    expect(shader.vertexShader).toContain("original texture UV");
    expect(shader.vertexShader).toContain("instanceMatrix*sxFacade");
    expect(shader.fragmentShader).toContain("uSongXanhFacadeNight*sxWeight");
    expect((shader.uniforms as Record<string,T.IUniform>).uSongXanhFacadeNight).toBe(clock);
  });
});
