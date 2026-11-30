// @vitest-environment node
import * as T from "three";
import { readFile } from "node:fs/promises";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { describe,expect,it,vi } from "vitest";
import { mountVisionFuelSeat } from "./cityVisionFuelSeat";

describe("Vision's original saddle",()=>{
  it("preserves the original closed render and opens over the uncovered bin",async()=>{
    vi.stubGlobal("self",globalThis);
    vi.stubGlobal("Image",class StubWebpProbe {
      height=1;
      onload?:()=>void;
      set src(_value:string){queueMicrotask(()=>this.onload?.());}
    });
    vi.stubGlobal("createImageBitmap",async()=>({width:1,height:1,close(){}}));
    try{
      const bytes=await readFile(new URL("../../../public/assets/saigon/scooters/vision.glb",import.meta.url));
      const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
      const {scene}=await loader.parseAsync(Uint8Array.from(bytes).buffer,"");
      const aligned=new T.Group(), scaleFrame=new T.Group(), chassis=new T.Group();
      aligned.add(scene);
      const bounds=new T.Box3().setFromObject(aligned,true);
      const size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3());
      aligned.position.set(-center.x,-bounds.min.y,-center.z);
      scaleFrame.scale.set(.7/size.x,1.08/size.y,1.83/size.z);
      scaleFrame.add(aligned);chassis.add(scaleFrame);
      chassis.position.set(-1.7,.01,.2);
      const world=new T.Group();
      world.position.set(141,.15,-95);world.add(chassis);world.updateMatrixWorld(true);
      const body=scene.getObjectByName("Body_draw") as T.Mesh;
      const bodyTriangles=body.geometry.index!.count/3;
      const wheel=scene.getObjectByName("Wheel_Rear")!;
      const wheelMatrix=wheel.matrixWorld.clone();
      const probe=new T.Vector3(-.055,.684,-.326);
      const ray=new T.Raycaster(scene.localToWorld(probe.clone().setY(1.2)),new T.Vector3(0,-1,0));
      const before=ray.intersectObject(chassis,true)[0].distance;
      const runtime=mountVisionFuelSeat(scene,chassis)!;
      expect(runtime).not.toBeNull();
      const cover=scene.getObjectByName("pechonimex-vision-open-saddle") as T.Mesh;
      expect(cover.geometry.getAttribute("position").count/3).toBe(478);
      expect(body.geometry.index!.count/3).toBe(bodyTriangles-478);
      expect(cover.material).toBe(body.material);
      world.updateMatrixWorld(true);
      expect(ray.intersectObject(chassis,true)[0].distance).toBeCloseTo(before,6);
      const closedHand=runtime.grip.clone(), fill=runtime.fill.clone();
      expect(chassis.localToWorld(fill.clone()).distanceTo(scene.localToWorld(probe))).toBeLessThan(1e-8);
      runtime.setOpen(1);world.updateMatrixWorld(true);
      expect(runtime.grip.y).toBeGreaterThan(closedHand.y+.35);
      expect(runtime.fill.toArray()).toEqual(fill.toArray());
      expect(wheel.matrixWorld.elements).toEqual(wheelMatrix.elements);
      const exposed=ray.intersectObject(chassis,true)[0];
      expect(exposed.object).toBe(body);
      expect(exposed.distance).toBeGreaterThan(before+.07);
      expect(chassis.localToWorld(fill.clone()).y).toBeGreaterThan(exposed.point.y);
      runtime.setOpen(0);world.updateMatrixWorld(true);
      expect(runtime.grip.toArray()).toEqual(closedHand.toArray());
      expect(ray.intersectObject(chassis,true)[0].distance).toBeCloseTo(before,6);
    }finally{vi.unstubAllGlobals();}
  });
});
