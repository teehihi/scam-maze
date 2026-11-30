// @vitest-environment node
import { readFile } from "node:fs/promises";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isPcxPumpSocket, mountStationPcx, PCX_ASSET_YAW, PCX_NOZZLE_DEPTH, pcxSeatRotation, STATION_PCX_ASSET } from "./cityPcxStation";

import { fuelPoseFromTransform, fuelPumpOutlet, pcxFuelHoseCurve } from "./cityFuelNozzle";

afterEach(()=>vi.unstubAllGlobals());

describe("Pechonimex PCX DLX",()=>{
  it("docks the independent fuel nozzle and closes the tunnel lid before mounting",()=>{
    expect(isPcxPumpSocket(-3.72,.07,1)).toBe(true);
    expect(isPcxPumpSocket(-3.72,.07,-1)).toBe(false);
  });

  it("preserves the contributed saddle clip, real tunnel cover and both wheel axles with a normalized rideable model",async()=>{
    vi.stubGlobal("self",globalThis);
    vi.stubGlobal("Image",class StubWebpProbe {
      height=1;onload?:()=>void;
      set src(_value:string){queueMicrotask(()=>this.onload?.());}
    });
    vi.stubGlobal("createImageBitmap",async()=>({width:1,height:1,close(){}}));
    const file=await readFile(new URL(`../../../public/assets/${STATION_PCX_ASSET}`,import.meta.url));
    expect(file.byteLength).toBeLessThan(2_400_000);
    const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const {scene,animations}=await loader.parseAsync(Uint8Array.from(file).buffer,"");
    const clip=animations.find(a=>a.name==="PCX_Seat_Open")!;
    expect(clip.duration).toBeGreaterThan(.75);
    expect(clip.tracks).toHaveLength(1);
    const closed=pcxSeatRotation(clip,0)!,open=pcxSeatRotation(clip,1)!;
    expect(closed.angleTo(open)).toBeGreaterThan(1.15);

    const frame=new T.Group(),chassis=new T.Group(),model=new T.Group();
    scene.rotation.y+=PCX_ASSET_YAW;
    model.add(scene);
    const bounds=new T.Box3().setFromObject(model,true);
    const size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3());
    model.position.set(-center.x,-bounds.min.y,-center.z);
    const normalized=new T.Group();
    normalized.scale.set(.72/size.x,1.14/size.y,1.91/size.z);
    normalized.add(model);chassis.add(normalized);frame.add(chassis);
    chassis.position.set(-1.76,.012,.18);
    const pcx=mountStationPcx(scene,animations,chassis,frame,false)!;
    const saddle=scene.getObjectByName("pcx_seat_hinge")!;
    const gasHinge=chassis.getObjectByName("pcx-fuel-door-hinge")!;
    expect(saddle.children.length).toBeGreaterThan(0);
    expect(pcx.wheels[0].position.z).toBeGreaterThan(pcx.wheels[1].position.z+1);
    expect(gasHinge.children).toHaveLength(1);
    expect(gasHinge.position.z).toBeGreaterThan(0);
    expect(pcx.seat.seatSurface.z).toBeLessThan(0);
    expect(pcx.seat.handL!.x).toBeGreaterThan(0);
    const pistol=frame.getObjectByName("pechonimex-pcx-fuel-pistol")!;
    expect(gasHinge.rotation.x).toBe(0);
    pcx.setCap(1);
    pcx.setNozzle(1);
    const [x,y,z]=pistol.userData.filler as number[],[tx,ty,tz]=pistol.userData.spoutTip as number[];
    expect(tx).toBeCloseTo(x,6);
    expect(tz).toBeCloseTo(z,6);
    expect(y-ty).toBeCloseTo(PCX_NOZZLE_DEPTH,6);
    expect(gasHinge.rotation.x).toBeGreaterThan(1);
    const pose=fuelPoseFromTransform(pistol.position,pistol.quaternion);
    const outlet=fuelPumpOutlet(-3.72,.07,1);
    expect(pose.hoseEnd.x).toBeLessThan(x);
    expect(pose.hoseTail.x).toBeLessThan(-.75);
    const hose=pcxFuelHoseCurve(outlet,pose,1);
    expect(hose.getPoint(0).distanceTo(outlet)).toBeLessThan(1e-6);
    expect(hose.getPoint(1).distanceTo(pose.hoseEnd)).toBeLessThan(1e-6);
    expect(hose.getTangent(1).dot(pose.hoseTail)).toBeLessThan(-.999);
    const vertices=hose.getPoints(48);
    expect(vertices.every((p,i)=>i===0||p.x>=vertices[i-1].x-1e-6)).toBe(true);
    pcx.setNozzle(0);
    pcx.setCap(0);
    expect(pistol.userData.state).toBe("stowed");
    expect(gasHinge.rotation.x).toBeCloseTo(0,6);
    expect(saddle.quaternion.angleTo(closed)).toBeCloseTo(0,5);
  });
});
