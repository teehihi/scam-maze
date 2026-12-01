// @vitest-environment node
import * as T from "three";
import { readFile } from "node:fs/promises";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { describe, expect, it, vi } from "vitest";
import { makeFuelHose, refitFuelHose, ACTIVE_FUEL_PUMP, activeFuelPistol, findFuelFiller, fuelHosePath, fuelPumpOutlet, isActivePumpSocket, makeFuelPistol, openFuelFlap, stowedFuelPistol } from "./cityFuelNozzle";
import { PECHONIMEX_CUSTOMERS, PECHONIMEX_FUEL_BAYS } from "./cityPechonimexFuel";
import { fitCityStandingHelmet } from "./cityRiderHelmets";
import { cityVehicleYawCorrection } from "./cityTraffic";

it("refits the walking nozzle hose without recreating vertex or index buffers",()=>{
  const path=[new T.Vector3(0,1,0),new T.Vector3(.2,.4,.2),new T.Vector3(.7,.7,.4)];
  const hose=makeFuelHose(path,true);
  const positions=hose.getAttribute("position"), index=hose.index;
  path[2].set(.6,.82,.57);
  refitFuelHose(hose,new T.CatmullRomCurve3(path,false,"centripetal"));
  const reference=makeFuelHose(path,true);
  expect(hose.getAttribute("position")).toBe(positions);
  expect(hose.index).toBe(index);
  const updated=positions.array, expected=reference.getAttribute("position").array;
  expect(updated.every((v,i)=>Math.abs(v-expected[i])<1e-6)).toBe(true);
  const curved=new T.CurvePath<T.Vector3>();
  curved.add(new T.CubicBezierCurve3(path[0],path[1],path[2],new T.Vector3(1.1,.7,.7)));
  const expectedCurve=new T.TubeGeometry(curved,18,.021,8,false);
  refitFuelHose(hose,curved);
  expect(updated.every((v,i)=>Math.abs(v-expectedCurve.getAttribute("position").array[i])<1e-6)).toBe(true);
  hose.dispose();reference.dispose();expectedCurve.dispose();
});

function loader() {
  vi.stubGlobal("self",globalThis);
  vi.stubGlobal("Image",class StubWebpProbe {
    height=1;
    onload?: ()=>void;
    set src(_value:string) { queueMicrotask(()=>this.onload?.()); }
  });
  vi.stubGlobal("createImageBitmap",async ()=>({width:1,height:1,close(){}}));
  const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  return async (path:string)=>{
    const file=await readFile(new URL(`../../../public/assets/${path}`,import.meta.url));
    return gltf.parseAsync(Uint8Array.from(file).buffer,"");
  };
}

describe("Pechonimex fuel pistol",()=>{
  it("builds a shaped assembly and docks all seven stowed pistols upright with connected hoses",()=>{
    const parts=makeFuelPistol();
    expect(Object.keys(parts)).toEqual(["red","steel","black"]);
    expect(new Set(Object.values(parts).map(g=>g.attributes.position.count)).size).toBe(3);
    Object.values(parts).forEach(g=>g.dispose());
    let active=0, stowed=0;
    for(const x of [-3.72,3.72])for(const z of [-2.37,.07])for(const side of [-1,1] as const) {
      const outlet=fuelPumpOutlet(x,z,side);
      if(isActivePumpSocket(x,z,side)){active++;continue;}
      stowed++;
      const pose=stowedFuelPistol(x,z,side),path=fuelHosePath(outlet,pose,new T.Vector3(side,0,0),false);
      expect(pose.tip.y-pose.hoseEnd.y).toBeGreaterThan(.42);
      expect(pose.tip.x).toBeCloseTo(x+side*.539,6);
      expect(path[0].distanceTo(outlet)).toBeLessThan(1e-7);
      expect(path.at(-1)!.distanceTo(pose.hoseEnd)).toBeLessThan(1e-7);
    }
    expect([active,stowed]).toEqual([1,7]);
  });

  it("puts the spout through the actual installed Corolla body rather than near the bounding box",async()=>{
    try {
      const read=loader();
      const {scene}=await read("testbus/ow/models/vehicles/taxi_corolla.glb");
      const bay=PECHONIMEX_FUEL_BAYS.car;
      scene.rotation.y+=cityVehicleYawCorrection(scene,"car");
      const aligned=new T.Group();aligned.add(scene);
      const bounds=new T.Box3().setFromObject(aligned,true);
      const size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3());
      aligned.position.set(-center.x,-bounds.min.y,-center.z);
      const wrapper=new T.Group();
      wrapper.scale.set((bay.width-.04)/size.x,bay.height/size.y,(bay.length-.04)/size.z);
      wrapper.position.set(bay.x,.012,bay.z);wrapper.add(aligned);
      const frame=new T.Group();frame.position.set(141.45,.148,-94.99);frame.add(wrapper);
      const filler=findFuelFiller(wrapper,frame,.91,bay.z-1.37);
      expect(filler?.contact.x).toBeCloseTo(2.069,2);
      const retained=filler!.mesh.geometry.index!.count;
      const flap=openFuelFlap(filler!,frame,new T.MeshStandardMaterial())!;
      expect(flap.door.userData.sourceTriangles).toBe(9);
      expect(filler!.mesh.geometry.index!.count).toBe(retained-27);
      expect(flap.door.rotation.y).toBeGreaterThan(1.3);
      const materials=Array.isArray(flap.door.material)?flap.door.material:[flap.door.material];
      expect(materials.every(m=>m.side===T.DoubleSide)).toBe(true);
      const pose=activeFuelPistol(filler!);
      expect(pose.tip.clone().sub(filler!.contact).dot(filler!.normal)).toBeCloseTo(-.055,6);
      const axis=new T.Vector3(1,0,0).transformDirection(pose.matrix);
      // At the outer face of the trim ring, 61 mm from the inserted tip, the shaft should
      // still be straight and cross its exact center, not scrape its lower edge.
      const ringCenter=filler!.contact.clone().addScaledVector(filler!.normal,.006);
      const shaftAtRing=pose.tip.clone().addScaledVector(axis,.061);
      expect(shaftAtRing.distanceTo(ringCenter)).toBeLessThan(.001);
      expect(axis.dot(filler!.normal)).toBeGreaterThan(.999);
      const outlet=fuelPumpOutlet(ACTIVE_FUEL_PUMP.x,ACTIVE_FUEL_PUMP.z,ACTIVE_FUEL_PUMP.side);
      const path=fuelHosePath(outlet,pose,new T.Vector3(-1,0,0),true);
      expect(path[0].distanceTo(outlet)).toBeLessThan(1e-7);
      expect(path.at(-1)!.distanceTo(pose.hoseEnd)).toBeLessThan(1e-7);
      expect(path.every(p=>p.y>.3)).toBe(true);
    } finally { vi.unstubAllGlobals(); }
  });

  it("leaves the car driver bareheaded and fits the scooter helmet to its real moving head bone",async()=>{
    try {
      const read=loader();
      for(const person of Object.values(PECHONIMEX_CUSTOMERS)) {
        expect(person.rig).not.toMatch(/minh|linh/);
        const {scene}=await read(`testbus/ow/models/${person.rig}.glb`);
        const bounds=new T.Box3().setFromObject(scene,true);
        scene.scale.multiplyScalar(person.height/(bounds.max.y-bounds.min.y));
        if(person.helmetStyle===null) {
          expect(person).toBe(PECHONIMEX_CUSTOMERS.car);
          expect(scene.getObjectByName("pechonimex-customer-helmet")).toBeUndefined();
          continue;
        }
        expect(person).toBe(PECHONIMEX_CUSTOMERS.scooter);
        const result=fitCityStandingHelmet(scene,person.helmetStyle);
        expect(result?.helmet.parent).toBeInstanceOf(T.Bone);
        expect(result?.helmet.parent?.name).toBe("head");
        expect(result?.strap.parent).toBe(result?.helmet.parent);
        expect(result?.helmet.getWorldPosition(new T.Vector3()).y).toBeGreaterThan(1.25);
        result?.helmet.geometry.dispose();
        result?.strap.geometry.dispose();
      }
    } finally { vi.unstubAllGlobals(); }
  });
});
