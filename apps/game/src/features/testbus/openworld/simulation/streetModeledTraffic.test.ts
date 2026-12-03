import * as T from "three";
import { afterEach, expect, it, vi } from "vitest";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { buildStreet } from "./street";
import { streetVehicles } from "./vehicles";
import { SaigonTrafficManager } from "../traffic";

vi.mock("./vehicles", () => ({
  VAN_LENGTH: 3.9,
  streetVehicles: vi.fn(() => ({update: () => undefined, dispose: () => undefined})),
}));
vi.mock("./vehicleLights", () => ({
  attachDynamicLamps: () => ({setBrake: () => undefined, setBlinker: () => undefined}),
}));
afterEach(()=>vi.restoreAllMocks());

it("admits only ready street models into the simulation and waits for a clear lane away from Alex", () => {
  const noop = () => undefined;
  const ctx = new Proxy({}, {get: (_target, key) => {
    if (key === "measureText") return () => ({width:0});
    if (key === "createImageData" || key === "getImageData")
      return (w:number,h:number) => ({data:new Uint8ClampedArray(w*h*4)});
    if (key === "createRadialGradient" || key === "createLinearGradient")
      return () => ({addColorStop:noop});
    return noop;
  }, set:() => true});
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as never);
  vi.spyOn(T.TextureLoader.prototype, "load").mockImplementation(() => new T.Texture());
  vi.spyOn(GLTFLoader.prototype, "loadAsync").mockImplementation(() => new Promise(() => undefined));
  const manager = new SaigonTrafficManager();
  const street = buildStreet(new T.Scene(), true, undefined, undefined, manager);
  const call = vi.mocked(streetVehicles).mock.lastCall!;
  const slots=call[0];
  const markReady=call[6]!;
  expect(slots[0].body.children).toHaveLength(0);
  street.update(1/30,{x:3,z:-133},1);
  expect(manager.vehicles).toHaveLength(0);

  const target = manager.graph.edges.get("LTT_M2_NB")!;
  const head = new T.Bone();
  slots[0].body.add(new T.Mesh(new T.BufferGeometry()), head);
  markReady(0,{wheels:[],wheelRadius:.27,crewHead:head});
  // Block all candidate positions with a long existing queue covering the segment.
  const blockers = Array.from({length: Math.ceil(target.length/4)},(_,i)=>manager.spawnVehicle({
    id:`queue-${i}`,edgeId:target.id,s:i*4,latOffset:target.motoLatRange[0],
    category:"car",halfWidth:2,halfLength:3,
  }));
  street.update(1/30,{x:3,z:-133},2);
  expect(manager.vehicles.some(v=>v.id==="LTT_MOTO_0")).toBe(false);
  expect(slots[0].body.parent?.parent?.visible).toBe(false);
  for(const v of blockers) { v.x+=500;v.z+=500; }
  street.update(1/30,{x:300,z:300},3);
  const modeled=manager.vehicles.filter(v=>v.id.startsWith("LTT_"));
  expect(modeled.map(v=>v.id)).toEqual(["LTT_MOTO_0"]);
  expect(modeled[0].rig?.crewHead).toBe(head);
  expect(modeled[0].rig?.root.visible).toBe(true);
  street.dispose();
});
