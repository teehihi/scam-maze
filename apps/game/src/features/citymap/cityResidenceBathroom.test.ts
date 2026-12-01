import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {describe,expect,it} from "vitest";
import {BATHROOM_DOOR, BATHROOM_FIXTURES, RESIDENCE_LEVELS, RESIDENCE_UNITS, canStandInTower, type ResidenceFloorAccess} from "./cityResidencePlan";

describe("Sông Xanh bathrooms",()=>{
  const floor=RESIDENCE_LEVELS[1];
  const base={liftOpen:false,insideLift:false};
  it.each(RESIDENCE_UNITS)("opens the bathroom's ordinary hinged door in mirrored unit $id",({id,side,bank})=>{
    const canPass=(angle:number)=>{
      const access:ResidenceFloorAccess={...base,bathroomDoorAngles:{[id]:angle}};
      return [12.26,12.43,12.57,12.75,12.92,13.2,13.5].every(x=>canStandInTower(floor,x*side,7.04*bank,access));
    };
    expect(canPass(0)).toBe(false);
    expect(canPass(BATHROOM_DOOR.maxAngle)).toBe(true);
  });

  it.each(RESIDENCE_UNITS)("keeps lavatory fixture collision without filling the approach in unit $id",({id,side,bank})=>{
    const access={...base,bathroomDoorAngles:{[id]:BATHROOM_DOOR.maxAngle}};
    for(const {x0,x1,z0,z1} of BATHROOM_FIXTURES){
      expect(canStandInTower(floor,(x0+x1)*side*.5,(z0+z1)*bank*.5,access)).toBe(false);
    }
    expect(canStandInTower(floor,13.37*side,7.32*bank,access)).toBe(true);
  });

  it.each([{style:"warm",meshes:7,maxBytes:975_000},{style:"modern",meshes:5,maxBytes:725_000}])(
    "ships only the fitted PBR fixtures for $style, not the original scene",
    ({style,meshes,maxBytes})=>{
      const glb=readFileSync(resolve(process.cwd(),`public/assets/saigon/residences/suites/bathroom-${style}.glb`));
      expect(glb.length).toBeLessThan(maxBytes);
      expect(glb.toString("ascii",0,4)).toBe("glTF");
      const json=JSON.parse(glb.toString("utf-8",20,20+glb.readUInt32LE(12)));
      expect(json.meshes).toHaveLength(meshes);
      expect(json.extensionsUsed).toEqual(expect.arrayContaining(["EXT_meshopt_compression","EXT_texture_webp"]));
      expect(json.extensionsUsed).not.toContain("KHR_materials_pbrSpecularGlossiness");
      expect(json.materials.some((material:{alphaMode?:string})=>material.alphaMode==="BLEND")).toBe(true);
    },
  );
});
