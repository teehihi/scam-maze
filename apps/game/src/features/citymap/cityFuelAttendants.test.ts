// @vitest-environment node
import { readFile } from "node:fs/promises";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { describe, expect, it, vi } from "vitest";
import { ATTENDANT_BODY_RADIUS, mountFuelAttendant, STATION_ATTENDANT_ASSET } from "./cityFuelAttendants";

import { ACTIVE_FUEL_PUMP, FUEL_DISPENSER_WIDTH, stowedFuelPistol } from "./cityFuelNozzle";
import { PCX_PUMP } from "./cityPcxStation";
import { FUEL_ISLAND_LAYERS, FUEL_ISLAND_X, FUEL_ISLAND_Z, fuelIslandStepHeight } from "./cityFuelIsland";

/** Sample actual skinned vertices, not just the pelvis: the cap and left
 * shoulder used to hit the housing while the worker turned to dock the gun. */
function checkPumpHousing(group:T.Group, actor:T.Group, pump:typeof ACTIVE_FUEL_PUMP | typeof PCX_PUMP) {
  group.updateMatrixWorld(true);
  const mesh=actor.getObjectByProperty("isSkinnedMesh",true) as T.SkinnedMesh;
  const vertex=new T.Vector3();
  const count=mesh.geometry.getAttribute("position").count;
  const sections=[
    { bottom:.205, top:.935, halfWidth:.52, halfDepth:.28 },
    { bottom:.915, top:1.785, halfWidth:.535, halfDepth:.295 },
    { bottom:1.75, top:1.83, halfWidth:FUEL_DISPENSER_WIDTH/2, halfDepth:.31 },
  ];
  let intrusion=0;
  let deckSamples=0, deckIntrusion=0;
  for(let i=0;i<count;i+=17) {
    mesh.getVertexPosition(i,vertex).applyMatrix4(mesh.matrixWorld).sub(group.position);
    if(vertex.y<.27){
      for(const x of FUEL_ISLAND_X)for(const { y,height,width,depth } of FUEL_ISLAND_LAYERS){
        if(Math.abs(vertex.x-x)>=width/2||Math.abs(vertex.z-FUEL_ISLAND_Z)>=depth/2)continue;
        deckSamples++;
        deckIntrusion=Math.max(deckIntrusion,y+height/2-vertex.y);
      }
    }
    const z=Math.abs(vertex.z-pump.z), inward=(vertex.x-pump.x)*pump.side;
    for(const {bottom,top,halfWidth,halfDepth} of sections){
      if (vertex.y<bottom || vertex.y>top || z>halfDepth || Math.abs(inward)>=halfWidth) continue;
      intrusion=Math.max(halfWidth-inward,intrusion);
    }
  }
  expect(intrusion).toBeLessThan(.004);
  expect(deckIntrusion).toBeLessThan(.004);
  return deckSamples;
}

/** Ready/idle means on two straight-enough legs and fully off the raised
 * section; the shoe solver must only bend them during an actual step. */
function checkRestStance(group:T.Group,actor:T.Group) {
  for(const side of ["l","r"]){
    const joint=(name:string)=>actor.getObjectByName(name+"_"+side)!.getWorldPosition(new T.Vector3());
    const knee=joint("shin"), ankle=joint("foot"), hip=joint("thigh");
    expect(hip.sub(knee).angleTo(ankle.clone().sub(knee))).toBeGreaterThan(2.80);
    const foot=group.worldToLocal(ankle);
    expect(foot.y).toBeCloseTo(.128,3);
    expect(fuelIslandStepHeight(foot.x,foot.z,actor.rotation.y)).toBe(.014);
  }
}

describe("Pechonimex attendant supplied model", () => {
  it("starts lifting a shoe before the toe crosses the raised concrete edge", () => {
    const left=FUEL_ISLAND_X[0], edge=left+FUEL_ISLAND_LAYERS[0].width/2;
    expect(fuelIslandStepHeight(edge+.43,FUEL_ISLAND_Z,-Math.PI/2)).toBe(.014);
    expect(fuelIslandStepHeight(edge+.30,FUEL_ISLAND_Z,-Math.PI/2)).toBeGreaterThan(.014);
    expect(fuelIslandStepHeight(edge+.22,FUEL_ISLAND_Z,-Math.PI/2)).toBeGreaterThanOrEqual(.182);
    expect(fuelIslandStepHeight(left,FUEL_ISLAND_Z,0)).toBeCloseTo(.226);
  });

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
      checkRestStance(group,car.actor);
      checkRestStance(group,scooter.actor);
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
      const head=car.actor.getObjectByName("head")!;
      const beforeGlance=head.quaternion.clone();
      car.pose(.05,targets[0],"corolla",1,1);
      expect(head.quaternion.angleTo(beforeGlance)).toBeGreaterThan(.35);
      expect(car.actor.userData.gripError).toBeLessThan(.031);
      expect(checkPumpHousing(group,car.actor,ACTIVE_FUEL_PUMP)).toBeGreaterThanOrEqual(0);
      car.pose(.05,targets[0],"corolla",1,0);
      expect(head.quaternion.angleTo(beforeGlance)).toBeLessThan(1e-6);
      for(const target of targets.slice(1)) {
        for(let i=0;i<20;i++)car.pose(.05,target,"corolla");
        expect(car.actor.userData.gripError).toBeLessThan(.031);
      }
      for(let i=0;i<20;i++)scooter.pose(.05,new T.Vector3(-1.99,.83,-.14),"vision");
      expect(scooter.actor.userData.serving).toBe("vision");
      expect(scooter.actor.userData.gripError).toBeLessThan(.031);
      const scooterHead=scooter.actor.getObjectByName("head")!;
      for(const [visit,grip] of [["vision",new T.Vector3(-1.99,.83,-.14)],["pcx",new T.Vector3(-1.93,.94,.40)]] as const) {
        for(let i=0;i<20;i++)scooter.pose(.05,grip,visit);
        const before=scooterHead.quaternion.clone();
        scooter.pose(.05,grip,visit,1,1);
        expect(scooterHead.quaternion.angleTo(before)).toBeGreaterThan(.35);
        expect(scooter.actor.userData.gripError).toBeLessThan(.031);
        checkPumpHousing(group,scooter.actor,PCX_PUMP);
      }
      // The old pose added a body offset to the dock grip and drew a direct line
      // into the dispenser. Exercise the entire outward/return blend with the real rig.
      let bootsOnDeck=0;
      for(const [worker,pump,label,filler] of [
        [car,ACTIVE_FUEL_PUMP,"corolla",targets[0]],
        [scooter,PCX_PUMP,"pcx",new T.Vector3(-1.93,.94,.40)],
        [scooter,PCX_PUMP,"vision",new T.Vector3(-1.99,.83,-.14)],
      ] as const) {
        const dock=stowedFuelPistol(pump.x,pump.z,pump.side).grip;
        const clear=()=>{
          const gap=(worker.actor.position.x-pump.x)*pump.side - FUEL_DISPENSER_WIDTH/2;
          expect(gap).toBeGreaterThanOrEqual(ATTENDANT_BODY_RADIUS-1e-6);
        };
        for(let i=0;i<57;i++){
          const before=worker.actor.position.clone();
          worker.prepare(.05);clear();
          expect(before.distanceTo(worker.actor.position)).toBeLessThanOrEqual(.082);
          if(i%2===0)bootsOnDeck+=checkPumpHousing(group,worker.actor,pump);
        }
        for(let i=0;i<24;i++){worker.pose(.05,dock,label);clear();}
        expect(worker.actor.userData.gripError).toBeLessThan(.04);
        for(let i=0;i<=40;i++){worker.pose(.05,dock.clone().lerp(filler,i/40),label);clear();}
        for(let i=0;i<=40;i++){
          const point=filler.clone().lerp(dock,i/40);
          // Approximate arcing the heavy hose around the housing, which sweeps
          // the attendant's shoulder across the dispenser during turn-in.
          point.z+=(label==="corolla"?.105:-.07)*Math.sin(Math.PI*i/40);
          worker.pose(.05,point,label);clear();
          if(i%2===0)bootsOnDeck+=checkPumpHousing(group,worker.actor,pump);
        }
        for(let i=0;i<65;i++){worker.pose(.05);clear();if(i%2===0)bootsOnDeck+=checkPumpHousing(group,worker.actor,pump);}
        expect(worker.actor.userData.serving).toBeNull();
        expect(worker.actor.userData.gripError).toBeNull();
        checkRestStance(group,worker.actor);
      }
      expect(bootsOnDeck).toBeGreaterThan(100);

    } finally {vi.unstubAllGlobals();}
  });
});
