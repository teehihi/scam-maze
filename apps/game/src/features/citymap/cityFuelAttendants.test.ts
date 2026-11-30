// @vitest-environment node
import { readFile } from "node:fs/promises";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { describe, expect, it, vi } from "vitest";
import { mountFuelAttendant, STATION_ATTENDANT_ASSET } from "./cityFuelAttendants";

describe("Pechonimex attendant supplied model", () => {
  it("mounts two independent skeletons, shares the uniform mesh, and attaches the palm to the active pistol", async () => {
    vi.stubGlobal("self",globalThis);
    vi.stubGlobal("createImageBitmap",async ()=>({width:1,height:1,close(){}}));
    try {
      const file=await readFile(new URL(`../../../public/assets/${STATION_ATTENDANT_ASSET}`,import.meta.url));
      expect(file.byteLength).toBeLessThan(2_800_000);
      const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
      const {scene}=await loader.parseAsync(Uint8Array.from(file).buffer,"");
      const group=new T.Group();
      group.position.set(141.45,.148,-94.99);
      const car=mountFuelAttendant(scene,group,"car",false)!;
      const scooter=mountFuelAttendant(scene,group,"scooter",false)!;
      const mesh=(root:T.Object3D)=>root.getObjectByProperty("isSkinnedMesh",true) as T.SkinnedMesh;
      expect(mesh(car.actor).geometry).toBe(mesh(scooter.actor).geometry);
      expect(mesh(car.actor).skeleton).not.toBe(mesh(scooter.actor).skeleton);
      const leftHand=scooter.actor.getObjectByName("hand_l")!;
      const leftHandBefore=leftHand.quaternion.clone();
      const targets=[new T.Vector3(2.44,.85,-.35),new T.Vector3(3.04,1.12,-.05),new T.Vector3(2.45,.94,-.3)];
      for(let i=0;i<20;i++)car.pose(.05,targets[0],"corolla");
      expect(car.actor.userData.forecourtRole).toBe("attendant");
      expect(car.actor.userData.serving).toBe("corolla");
      expect(car.actor.userData.gripError).toBeLessThan(.031);
      expect(leftHand.quaternion.angleTo(leftHandBefore)).toBeLessThan(.001);
      for(const target of targets.slice(1)) {
        for(let i=0;i<20;i++)car.pose(.05,target,"corolla");
        expect(car.actor.userData.gripError).toBeLessThan(.031);
      }
      for(let i=0;i<20;i++)scooter.pose(.05,new T.Vector3(-1.99,.83,-.14),"vision");
      expect(scooter.actor.userData.serving).toBe("vision");
      expect(scooter.actor.userData.gripError).toBeLessThan(.031);
    } finally {vi.unstubAllGlobals();}
  });
});
