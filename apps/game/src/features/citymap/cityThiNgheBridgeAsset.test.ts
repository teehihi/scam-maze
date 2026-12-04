import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { describe, expect, it, vi } from "vitest";
import type { StageCityAsset } from "./cityAssetReveal";
import { buildSaigonLayout } from "./cityLayoutData";
import { buildCitySurface } from "./citySurface";
import {
  hasThiNgheVisualDeck, mountThiNgheBridgeAsset, THI_NGHE_BRIDGE_MODEL, THI_NGHE_CONCRETE_MAP, THI_NGHE_BRIDGE_VISUAL, THI_NGHE_VISUAL_DECK,
} from "./cityThiNgheBridgeAsset";
import { THI_NGHE_BRIDGE_ID } from "./cityThiNgheBridge";
import { thiNgheDeckGrade } from "./cityThiNgheGrade";
import { applyThiNgheRailGrade } from "./cityThiNgheGradeMesh";
import type { City } from "./cityGen";

const canonical={
  streets:[{ id:THI_NGHE_BRIDGE_ID,name:"Cầu Thị Nghè",widthM:21.2,
    klass:"bridge",points:[[560,-330],[560,320]] }],
  decks:[{...THI_NGHE_VISUAL_DECK}],
} satisfies Pick<City,"streets"|"decks">;

function testObject() {
  const map=new THREE.Texture();
  const layer=new THREE.Scene();
  const mat=new THREE.MeshStandardMaterial();
  mat.name="Canal concrete fascia";
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(),mat);
  layer.add(mesh);
  const geometry=vi.fn(), material=vi.fn(), texture=vi.fn();
  mesh.geometry.addEventListener("dispose",geometry);
  mat.addEventListener("dispose",material);
  map.addEventListener("dispose",texture);
  return { layer, mesh, mat, map, events:{geometry,material,texture},
    load:{model:vi.fn(async()=>layer),concrete:vi.fn(async()=>map)} };
}

const settle=()=>new Promise<void>(resolve=>setTimeout(resolve,0));

describe("Thị Nghè rail/fascia asset owns no world surface",()=>{
  it("only accepts the corrected production canal deck and leaves its entire walking center and vehicle deck open",()=>{
    const city=buildSaigonLayout([]);
    expect(hasThiNgheVisualDeck(city)).toBe(true);
    expect(hasThiNgheVisualDeck({ ...canonical,decks:[{...THI_NGHE_VISUAL_DECK,z1:340}]})).toBe(false);
    expect(hasThiNgheVisualDeck({ ...canonical,streets:[] })).toBe(false);
    expect(hasThiNgheVisualDeck({ ...canonical,streets:[{ ...canonical.streets[0],klass:"street" }] })).toBe(false);
    const surface=buildCitySurface(city);
    for(let z=-313.5;z<=-286.5;z+=.2){
      for(const x of [548.6,571.4]){
        expect(surface.onSurface(x,z,"sidewalk"),`existing sidewalk @ ${x}, ${z}`).toBe(true);
      }
      for(const x of [551.5,557,563,568.5]){
        expect(surface.onSurface(x,z),`existing asphalt @ ${x}, ${z}`).toBe(true);
      }
    }
  },30_000);

  it("decodes the production glTF, with four batches and no geometry outside its envelope",async()=>{
    const file=new NodeURL(`../../../public/assets/${THI_NGHE_BRIDGE_MODEL}`,import.meta.url);
    const bytes=readFileSync(file);
    const texture=readFileSync(new NodeURL(`../../../public/assets/${THI_NGHE_CONCRETE_MAP}`,import.meta.url));
    expect(texture.toString("ascii",8,12)).toBe("WEBP");
    expect(bytes.byteLength+texture.byteLength).toBeLessThan(155_000);
    const json=JSON.parse(bytes.toString("utf8",20,20+bytes.readUInt32LE(12)));
    expect(json.extensionsUsed).toContain("EXT_meshopt_compression");
    expect(json.images??[]).toEqual([]);
    const gltf=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
      .parseAsync(new Uint8Array(bytes).buffer,"");
    const root=gltf.scene;
    root.updateMatrixWorld(true);
    let meshCount=0,triangles=0;
    const names:string[]=[];
    const xyz=new THREE.Vector3();
    root.traverse(object=>{
      if(!(object instanceof THREE.Mesh))return;
      meshCount++;
      names.push(object.material.name);
      const attr=object.geometry.getAttribute("position");
      triangles+=(object.geometry.index?.count??attr.count)/3;
      for(let i=0;i<attr.count;i++){
        xyz.fromBufferAttribute(attr,i).applyMatrix4(object.matrixWorld);
        expect(Math.abs(xyz.x)).toBeGreaterThan(11.8);
        expect(Math.abs(xyz.x)).toBeLessThanOrEqual(12.2001);
        expect(Math.abs(xyz.z)).toBeLessThanOrEqual(13.6001);
        expect(xyz.y).toBeLessThan(1.12);
        expect(xyz.y).toBeGreaterThan(-.5);
      }
    });
    expect(meshCount).toBe(4);
    expect(names.sort()).toEqual(["Canal concrete fascia","Red kerb marks","Weathered green steel","White kerb marks"]);
    expect(triangles).toBeLessThan(9000);
    const fascia=root.getObjectByName("Canal_concrete_fascia") ??
      root.children.find(child=>child instanceof THREE.Mesh && child.material.name==="Canal concrete fascia");
    expect(fascia).toBeDefined();
    for(const sign of [-1,1]){
      // Front-side raycasts catch reversed face winding on either mirrored edge.
      const top=new THREE.Raycaster(new THREE.Vector3(sign*12.04,1,4),new THREE.Vector3(0,-1,0));
      expect(top.intersectObject(fascia!)[0].point.y).toBeCloseTo(.193,3);
      const side=new THREE.Raycaster(new THREE.Vector3(sign*13,.02,4),new THREE.Vector3(-sign,0,0));
      expect(Math.abs(Math.abs(side.intersectObject(fascia!)[0].point.x)-12.145)).toBeLessThan(.002);
    }
    const down=(x:number,z:number)=>new THREE.Raycaster(
      new THREE.Vector3(x,2,z),new THREE.Vector3(0,-1,0)).intersectObject(fascia!)[0].point.y;
    const samples:{x:number;z:number;flatY:number}[]=[];
    for(const sign of [-1,1])for(let z=-313.55;z<-286.4;z+=.213){
      const x=sign*12.04;
      samples.push({x,z,flatY:down(x,z+300)});
    }
    root.position.set(560,0,-300);
    applyThiNgheRailGrade(root);
    // Includes periodic posts' concrete shoes: compare with each original ray,
    // not a single constant top height across all authored facade detail.
    for(const {x,z,flatY} of samples)
      expect(Math.abs(down(560+x,z)-flatY-thiNgheDeckGrade(z))).toBeLessThan(.001);
  },20_000);

  it("fetches once on approach; warms before reveal, disposes exactly once and toggles visibility at range",async()=>{
    const d=testObject(), parent=new THREE.Group();
    const stages:Parameters<StageCityAsset>[]=[];
    const stage:StageCityAsset=(...args)=>{stages.push(args);};
    expect(mountThiNgheBridgeAsset(parent,{...canonical,decks:[]},stage,false,d.load)).toBeUndefined();
    const bridge=mountThiNgheBridgeAsset(parent,canonical,stage,false,d.load)!;
    bridge.update(0,0);
    expect(d.load.model).not.toHaveBeenCalled();
    bridge.update(538,-301);bridge.update(538,-301);
    await settle();
    expect(d.load.model).toHaveBeenCalledOnce();
    expect(d.load.concrete).toHaveBeenCalledOnce();
    expect(stages).toHaveLength(1);
    expect(parent.children).toHaveLength(0);
    expect(stages[0][0]).toBe(d.layer);
    expect(stages[0][3]?.()).toBe(true);
    expect(d.mat.map).toBe(d.map);
    expect(d.map.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(d.mesh.castShadow).toBe(false);
    bridge.update(0,0);
    stages[0][1]();
    expect(parent.getObjectByName(THI_NGHE_BRIDGE_VISUAL)).toBe(d.layer);
    expect(d.layer.position.toArray()).toEqual([560,0,-300]);
    expect(d.layer.visible).toBe(false);
    bridge.update(561,-300);
    expect(d.layer.visible).toBe(true);
    bridge.dispose();stages[0][2]?.();
    expect(parent.children).toHaveLength(0);
    for(const event of Object.values(d.events))expect(event).toHaveBeenCalledOnce();
  });

  it("discards requests that complete after unmount and keeps the existing route on optional load failures",async()=>{
    const d=testObject(),stage=vi.fn<StageCityAsset>(),parent=new THREE.Group();
    const handle=mountThiNgheBridgeAsset(parent,canonical,stage,true,d.load)!;
    handle.update(558,-300);handle.dispose();
    await settle();
    expect(parent.children).toHaveLength(0);
    expect(stage).not.toHaveBeenCalled();
    for(const event of Object.values(d.events))expect(event).toHaveBeenCalledOnce();

    const missing=testObject();
    const failed=mountThiNgheBridgeAsset(parent,canonical,stage,true,
      { ...missing.load, model:async()=>{throw new Error("unavailable");} })!;
    failed.update(559,-300);
    await settle();
    expect(stage).not.toHaveBeenCalled();
    expect(missing.events.texture).toHaveBeenCalledOnce();
    failed.dispose();
    const untextured=testObject();
    const normal=mountThiNgheBridgeAsset(parent,canonical,stage,true,
      { ...untextured.load, concrete:async()=>{throw new Error("unavailable");} })!;
    normal.update(559,-300);
    await settle();
    expect(stage).toHaveBeenCalledOnce();
    expect(untextured.mat.map).toBeNull();
    normal.dispose();
  });
});
