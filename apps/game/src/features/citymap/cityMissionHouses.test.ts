import { readFileSync } from "node:fs";
import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { buildSaigonLayout } from "./cityLayoutData";
import { buildCitySurface } from "./citySurface";
import { buildCityMesh } from "./cityMesh";
import { planLongQ9Backfill, selectMissionHouseSlots, type CityBuildingAssetSlot } from "./cityBuildingAssetPlan";
import { fitCityBuildingAsset, mountCityBuildingAssets } from "./cityBuildingAssets";

function geometryFor(stem: string) {
  // The supplied six GLBs are single-mesh exports without node transforms. Use
  // the actual POSITION extents, checking that assumptions hold across each LOD.
  const data = readFileSync(`public/assets/saigon/buildings/${stem}.glb`);
  const gltf = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString("utf8"));
  expect(gltf.nodes).toHaveLength(1);
  expect(gltf.nodes[0]).not.toHaveProperty("matrix");
  expect(gltf.nodes[0]).not.toHaveProperty("translation");
  expect(gltf.nodes[0]).not.toHaveProperty("scale");
  expect(gltf.nodes[0]).not.toHaveProperty("rotation");
  const positions = gltf.meshes[0].primitives.map((p: { attributes: { POSITION: number } }) => gltf.accessors[p.attributes.POSITION]);
  const low = [0,1,2].map(i => Math.min(...positions.map((a: { min: number[] }) => a.min[i])));
  const high = [0,1,2].map(i => Math.max(...positions.map((a: { max: number[] }) => a.max[i])));
  const size = high.map((v,i) => v-low[i]);
  const center = high.map((v,i) => (v+low[i])/2);
  return new THREE.Mesh(new THREE.BoxGeometry(...size as [number,number,number]).translate(...center as [number,number,number]));
}

describe("mission house replacement", () => {
  const city = buildSaigonLayout([]);
  const surface = buildCitySurface(city,{coreAttached:true});
  const slots = selectMissionHouseSlots(city.buildings,surface,city.apartmentClearance ? [city.apartmentClearance.parcel] : []);

  it("picks only three reserved-list-checked decorative lots and fits the shipped GLBs", () => {
    expect(slots.map(s => s.asset)).toEqual(["saigon-loggia","modern-villa","saigon-limestone-office"]);
    for (const s of slots) {
      expect(surface.intersectsReservation(s.building)).toBe(false);
      const pair = fitCityBuildingAsset(geometryFor(s.asset),geometryFor(s.asset+"-lod"),s);
      expect(pair,s.asset).not.toBeNull();
      const bounds = new THREE.Box3().setFromObject(pair!, true);
      expect(bounds.min.x).toBeGreaterThan(s.building.x0-.005);
      expect(bounds.max.x).toBeLessThan(s.building.x1+.005);
      expect(bounds.min.z).toBeGreaterThan(s.building.z0-.005);
      expect(bounds.max.z).toBeLessThan(s.building.z1+.005);
    }
    const blocked = slots.map(s=>s.building);
    expect(selectMissionHouseSlots(city.buildings,surface,blocked)).toEqual([]);
  });

  it("tags only the existing decorative mesh parts without changing roads, obstacles or prop counts", () => {
    const old = buildCityMesh(city,{surface});
    const next = buildCityMesh(city,{surface,buildingAssetLots:new Set(slots.map(s=>s.building.id))});
    expect(next.flat).toEqual(old.flat);
    expect(next.kerbs).toEqual(old.kerbs);
    expect(next.poleSolids).toEqual(old.poleSolids);
    expect(next.retailBays).toEqual(old.retailBays);
    expect(next.stats).toEqual(old.stats);
    const ids = new Set([...next.boxes,...next.prisms,...next.gables,...next.details].map(p=>p.buildingAssetFallback).filter(Boolean));
    expect(ids).toEqual(new Set(slots.map(s=>s.building.id)));
  });

  it("never materializes the new rescue house underneath the player",async()=>{
    const s=planLongQ9Backfill({onSurface:()=>false},[])!;
    const root = new THREE.Group();
    const onAdded=vi.fn();
    let publish: (()=>void) | undefined;
    const read = async (url: string) => geometryFor(s.asset+(url.endsWith("-lod.glb")?"-lod":""));
    const run=mountCityBuildingAssets(root,[s],new Map(),(_model,done)=>{publish=done;},read,onAdded);
    run.update(90,-55);
    await vi.waitFor(()=>expect(publish).toBeTypeOf("function"));
    publish!();
    expect(onAdded).not.toHaveBeenCalled();
    run.update(90,-68);
    expect(run.state()[0].state).toBe("mounted");
    expect(onAdded).toHaveBeenCalledExactlyOnceWith(s.building);
  });

  it("keeps originals visible until the GLB pair is prepared, then switches both near and far fallback groups", async () => {
    const s: CityBuildingAssetSlot = slots[0];
    const root = new THREE.Group(), near = new THREE.Group(), far = new THREE.Group();
    let publish: (()=>void) | undefined;
    const read = vi.fn(async (url: string) => geometryFor(s.asset+(url.endsWith("-lod.glb")?"-lod":"")));
    const run = mountCityBuildingAssets(root,[s],new Map([[s.building.id,[near,far]]]),
      (_group,ready)=>{publish=ready;}, read);
    run.update(-1000,-1000);
    expect(read).not.toHaveBeenCalled();
    run.update(s.building.x1,s.building.z1);
    await vi.waitFor(()=>expect(publish).toBeTypeOf("function"));
    expect(near.visible && far.visible).toBe(true);
    publish!();
    expect(near.visible || far.visible).toBe(false);
    expect(run.state()[0]).toMatchObject({state:"mounted",lod:"near"});
    run.update(s.building.x1+80,s.building.z1);
    expect(run.state()[0].lod).toBe("far");
    expect(read).toHaveBeenCalledTimes(2);
    run.stop();
    expect(near.visible && far.visible).toBe(true);
  });
});
