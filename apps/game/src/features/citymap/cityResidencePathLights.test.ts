import * as T from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { generateCity, type CityRect } from "./cityGen";
import { RESIDENCE_TOWERS, GATE } from "./cityResidencePlan";
import { mountResidencePathLights, planResidencePathLamps, residencePathIrradianceAt } from "./cityResidencePathLights";

describe("Sông Xanh exterior apartment path lamps",()=>{
  let parcel:CityRect;
  beforeAll(()=>{
    parcel=generateCity(undefined,{realWorld:true,apartmentClearance:true}).apartmentClearance!.parcel;
    expect(parcel).toBeDefined();
  });
  it("covers both wings' entrance and at least two other sides without colliding with towers/gate/plaza",()=>{
    const items=planResidencePathLamps(parcel);
    for(const tower of RESIDENCE_TOWERS){
      const wing=items.filter(f=>f.wing===tower.id);
      expect(wing.length).toBeGreaterThan(8);
      expect(wing.some(f=>f.z>tower.z+19)).toBe(true);
      expect(wing.some(f=>f.z<tower.z-18)).toBe(true);
      expect(wing.some(f=>f.x<tower.x-16.2||f.x>tower.x+16.2)).toBe(true);
    }
    expect(items.every(({x,z})=>!RESIDENCE_TOWERS.some(t=>Math.abs(t.x-x)<=16.13&&Math.abs(t.z-z)<=17.63))).toBe(true);
    expect(items.every(({x,z})=>!(x>=171&&x<=225&&z>=49&&z<=127))).toBe(true);
    expect(items.every(({x,z})=>Math.hypot(GATE.x-x,GATE.z-z)>8)).toBe(true);
  });
  it("aims a visible warm pool along each doorstep and does not influence the colorful plaza or public road",()=>{
    const lamps=planResidencePathLamps(parcel);
    expect(residencePathIrradianceAt(153.4,75.28,parcel,lamps)).toBeGreaterThan(.54);
    expect(residencePathIrradianceAt(238.9,136.58,parcel,lamps)).toBeGreaterThan(.54);
    expect(residencePathIrradianceAt(153.4,75.28,parcel,lamps))
      .toBeGreaterThan(residencePathIrradianceAt(153.4,79.48,parcel,lamps)+.35);
    for(const t of RESIDENCE_TOWERS)
      expect(residencePathIrradianceAt(t.x,t.z+19.35,parcel,lamps)).toBeGreaterThan(.60);
    expect(residencePathIrradianceAt(198,89,parcel,lamps)).toBeLessThan(.02);
    expect(residencePathIrradianceAt(parcel.x1+.3,113,parcel,lamps)).toBe(0);
  });
  it("uses one scoped draw for each shell/lens/halo and turns lights off again at dawn",()=>{
    const world=new T.Group(),solids:CityRect[]=[];
    const local=mountResidencePathLights(world,parcel,true,b=>solids.push(b));
    const lens=world.getObjectByName("residence-perimeter-weather-sealed-lenses") as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
    const glow=world.getObjectByName("residence-perimeter-subtle-halos") as T.Points;
    expect(glow.geometry.getAttribute("position").count).toBeGreaterThan(8);
    expect(solids).toHaveLength(planResidencePathLamps(parcel).length);
    const original=new T.MeshStandardMaterial({color:"#ad9272"});
    const clone=local.shadeGround(original,1.1);
    expect(clone).not.toBe(original);
    expect(clone.color).toEqual(original.color);
    expect(clone.customProgramCacheKey()).toMatch(/song-xanh-ground/);
    expect(original.customProgramCacheKey()).not.toMatch(/song-xanh-ground/);
    expect(glow.visible).toBe(false);
    local.update(1);
    expect(glow.visible).toBe(true);
    expect(lens.material.emissiveIntensity).toBeGreaterThan(2);
    local.update(0);
    expect(glow.visible).toBe(false);
    expect(lens.material.emissiveIntensity).toBe(0);
    world.traverse(o=>expect(o instanceof T.Light).toBe(false));
  });
});
