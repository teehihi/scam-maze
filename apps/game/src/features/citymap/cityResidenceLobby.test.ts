import * as T from "three";
import { describe, expect, it } from "vitest";
import { LOBBY_PENDANTS, pendantRotation, polishLobbyFloor } from "./cityResidenceLobby";
import { RESIDENCE_LEVELS, RESIDENCE_TOWERS } from "./cityResidencePlan";

describe("local lobby stone reflections",()=>{
  it("keeps the physical base material and aligns each reflected ring to its real fixture and tower",()=>{
    const base=new T.MeshPhysicalMaterial({roughness:.25,clearcoat:.45});
    const towers=RESIDENCE_TOWERS.map(({x,z})=>{
      const m=polishLobbyFloor(base,x,RESIDENCE_LEVELS[0].y,z);
      const shader={vertexShader:"#include <common>\n#include <project_vertex>",fragmentShader:"#include <common>\n#include <opaque_fragment>",uniforms:{}};
      m.onBeforeCompile(shader as Parameters<typeof m.onBeforeCompile>[0],{} as T.WebGLRenderer);
      expect(m.roughness).toBe(base.roughness);
      expect(m.clearcoat).toBe(base.clearcoat);
      expect(m.customProgramCacheKey()).toBe("song-xanh-local-fixture-reflections-v1");
      expect(shader.vertexShader).toContain("instanceMatrix*sxPoint");
      expect(shader.fragmentShader).toContain("cameraPosition-sxPosition");
      const u=shader.uniforms as Record<string,T.IUniform>;
      expect(u.sxOrigin.value.toArray()).toEqual([x,RESIDENCE_LEVELS[0].y,z]);
      expect(u.sxRing.value).toHaveLength(LOBBY_PENDANTS.length);
      for(const [i,[rx,ry,rz,r,t]] of LOBBY_PENDANTS.entries()){
        const offset=new T.Vector3(0,0,.024).applyEuler(pendantRotation(t));
        expect(u.sxRing.value[i].toArray()).toEqual([rx+offset.x,ry+offset.y,rz+offset.z,r-.011]);
        expect(u.sxAxis.value[i].length()).toBeCloseTo(1);
      }
      m.dispose();
      return u.sxOrigin.value;
    });
    expect(towers[0].x).not.toBe(towers[1].x);
    base.dispose();
  });
});
