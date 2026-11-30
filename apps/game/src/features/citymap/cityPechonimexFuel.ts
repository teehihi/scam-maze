import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { streetClips } from "../testbus/openworld/simulation/streetClips";
import { cityActorContactShadows } from "./cityActorContact";
import { disposeScene } from "../testbus/openworld/simulation/scene-kit";
import type { CityRect } from "./cityGen";
import { cityVehicleYawCorrection } from "./cityTraffic";

type VehicleBay = { x: number; z: number; width: number; length: number; height: number };

export const PECHONIMEX_FUEL_BAYS = {
  // Two vehicles at opposite pumps. Leave a pedestrian aisle between them and
  // keep the entrance, apron, signage and EV chargers outside the footprints.
  car: { x: 1.43, z: 1.04, width: 1.70, length: 4.24, height: 1.47 },
  scooter: { x: -1.76, z: .18, width: .74, length: 1.87, height: 1.08 },
} as const;

/** Customers dismount for fueling; they wait at the door side or next to the
 * scooter, not between the active hose and the dispenser. */
export const PECHONIMEX_CUSTOMERS = {
  car: { x: -.06, z: 1.48, targetX: 2.29, targetZ: -.30, height: 1.70, rig: "npc-minh.optimized", phase: .37 },
  scooter: { x: -1.10, z: -.54, targetX: -1.76, targetZ: .18, height: 1.64, rig: "npc-linh.optimized", phase: 1.67 },
} as const;

const CAR_PATH = "testbus/ow/models/vehicles/taxi_corolla.glb";
const MOTO_PATH = "saigon/scooters/vision.glb";
const ACTIVE_PUMP_X = 3.72;
const ACTIVE_PUMP_Z = .07;
const MAX_LITERS = 24.6;

export function fuelBayRect(bay: VehicleBay): CityRect {
  return { x0: bay.x - bay.width/2, x1: bay.x + bay.width/2, z0: bay.z - bay.length/2, z1: bay.z + bay.length/2 };
}

export function pechonimexFuelLiters(elapsed: number): number {
  return Math.min(MAX_LITERS, Math.max(0, elapsed-1.9)*.69);
}

/** Parked customers are scenic while their engines are off; they never drive across the sidewalk
 * or spawn into the street traffic graph. Load only near the pumps, and share no mutable materials.
 */
export function mountPechonimexFuel(station: T.Group, software: boolean, register: (r: CityRect) => void) {
  const group = new T.Group();
  group.name = "pechonimex-fuel-customers";
  station.add(group);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const base = import.meta.env.BASE_URL;
  const contact = cityActorContactShadows();
  const customers: { actor: T.Group; mixer: T.AnimationMixer; accumulated: number }[] = [];
  let started = false, disposed = false, filling = false, elapsed = 0, tenths = -1;
  const screen = document.createElement("canvas");
  screen.width = 384;
  screen.height = 57;
  const pen = screen.getContext("2d")!;
  const map = new T.CanvasTexture(screen);
  map.colorSpace = T.SRGBColorSpace;
  const display = new T.MeshStandardMaterial({ map, emissiveMap: map, emissive: "#b9ffd2", emissiveIntensity: .16, roughness: .8 });
  const panelGeo = new T.PlaneGeometry(.747, .150);
  const front = new T.Mesh(panelGeo, display), back = new T.Mesh(panelGeo, display);
  front.position.set(ACTIVE_PUMP_X, 1.519, ACTIVE_PUMP_Z+.300);
  back.position.set(ACTIVE_PUMP_X, 1.519, ACTIVE_PUMP_Z-.301);
  back.rotation.y = Math.PI;
  front.visible = back.visible = false;
  group.add(front, back);

  async function loadCustomer(key: keyof typeof PECHONIMEX_CUSTOMERS) {
    const p = PECHONIMEX_CUSTOMERS[key];
    const { scene, animations } = await loader.loadAsync(base+"assets/testbus/ow/models/"+p.rig+".glb");
    try {
      const clip = (await streetClips(p.rig, scene, animations)).idle;
      if (disposed || !clip || !scene.getObjectByProperty("isSkinnedMesh", true)) { disposeScene(scene); return; }
      const bounds = new T.Box3().setFromObject(scene, true);
      const size = bounds.getSize(new T.Vector3());
      if (size.y < .01) { disposeScene(scene); return; }
      const center = bounds.getCenter(new T.Vector3()), scale = p.height / size.y;
      scene.scale.multiplyScalar(scale);
      scene.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
      scene.traverse(o => { if (o instanceof T.Mesh) o.receiveShadow = !software; });

      const actor = new T.Group();
      actor.name = "pechonimex-"+key+"-customer";
      actor.position.set(p.x, .013, p.z);
      actor.rotation.y = Math.atan2(p.targetX-p.x, p.targetZ-p.z);
      actor.add(scene);
      contact.attach(actor, .62, .68);
      const mixer = new T.AnimationMixer(scene);
      mixer.clipAction(clip).play().time = p.phase % clip.duration;
      mixer.update(0);
      group.add(actor);
      customers.push({ actor, mixer, accumulated: 0 });
    } catch (error) {
      disposeScene(scene);
      throw error;
    }
  }

  async function loadVehicle(key: keyof typeof PECHONIMEX_FUEL_BAYS, path: string) {
    let scene: T.Group;
    try { ({ scene } = await loader.loadAsync(base+"assets/"+path)); }
    catch (error) {
      if (!disposed) console.warn("[saigon] fuel station vehicle unavailable", key, error);
      return;
    }
    if (disposed) { disposeScene(scene); return; }
    const bay = PECHONIMEX_FUEL_BAYS[key];
    if (key==="car") scene.rotation.y += cityVehicleYawCorrection(scene, "car");
    const aligned = new T.Group();
    aligned.add(scene);
    const bounds = new T.Box3().setFromObject(aligned, true);
    const size = bounds.getSize(new T.Vector3()), center = bounds.getCenter(new T.Vector3());
    if (Math.min(size.x, size.y, size.z)<.05) { disposeScene(aligned); return; }
    const wrapper = new T.Group();
    wrapper.name = "pechonimex-fueling-"+key;
    aligned.position.set(-center.x, -bounds.min.y, -center.z);
    wrapper.scale.set((bay.width-.04)/size.x, bay.height/size.y, (bay.length-.04)/size.z);
    wrapper.position.set(bay.x,.012,bay.z);
    wrapper.add(aligned);
    wrapper.traverse(o => {
      if (o instanceof T.Mesh) { o.castShadow = !software; o.receiveShadow = !software; }
    });
    group.add(wrapper);
    const rect = fuelBayRect(bay);
    register({ x0: station.position.x+rect.x0, x1: station.position.x+rect.x1, z0: station.position.z+rect.z0, z1: station.position.z+rect.z1 });
    void loadCustomer(key).catch(error => { if (!disposed) console.warn("[saigon] fuel station customer unavailable", key, error); });
    if (key !== "car") return;

    // Corolla's fuel door is on the rear quarter; the hose runs well above the
    // pavement and connects the dispenser's inward side to that filler.
    const nozzleSite = new T.Vector3(bay.x+bay.width*.49, .76, bay.z-1.34);
    const points = [
      new T.Vector3(ACTIVE_PUMP_X-.62,1.22,ACTIVE_PUMP_Z-.12),
      new T.Vector3(ACTIVE_PUMP_X-.74,.61,ACTIVE_PUMP_Z-.08),
      new T.Vector3(2.83,.31,-.16),
      new T.Vector3(2.48,.43,-.29),
      nozzleSite.clone().add(new T.Vector3(.14, -.04, 0)),
    ];
    const hose = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points), 22, .023, 6, false),
      new T.MeshStandardMaterial({color:"#242728",roughness:.87}));
    hose.name = "pechonimex-active-fuel-hose";
    const nozzle = new T.Mesh(new T.CapsuleGeometry(.032,.125,4,8),
      new T.MeshStandardMaterial({color:"#bb4627",roughness:.65}));
    nozzle.position.copy(nozzleSite).add(new T.Vector3(.075,0,0));
    nozzle.rotation.z = -Math.PI*.43;
    group.add(hose,nozzle);
    filling = true;
    front.visible = back.visible = true;
  }

  return {
    update(night: number, cameraX?: number, cameraZ?: number, dt = 0) {
      if (!started && cameraX !== undefined && cameraZ !== undefined &&
          Math.hypot(cameraX-station.position.x,cameraZ-station.position.z)<72) {
        started = true;
        void loadVehicle("car", CAR_PATH);
        void loadVehicle("scooter", MOTO_PATH);
      }
      const step = T.MathUtils.clamp(dt,0,.12);
      const distance = cameraX !== undefined && cameraZ !== undefined
        ? Math.hypot(cameraX-station.position.x,cameraZ-station.position.z) : Infinity;
      for (const customer of customers) {
        customer.actor.visible = distance < 54;
        if (!customer.actor.visible) continue;
        customer.accumulated += step;
        if (distance < 17 || customer.accumulated >= .085) {
          customer.mixer.update(customer.accumulated);
          customer.accumulated = 0;
        }
      }
      if (!filling) return;
      elapsed += step;
      display.emissiveIntensity = .16 + night*.42;
      const next = Math.floor(pechonimexFuelLiters(elapsed)*10);
      if (next===tenths) return;
      tenths=next;
      pen.fillStyle="#a7bc97"; pen.fillRect(0,0,screen.width,screen.height);
      pen.fillStyle="#16271c"; pen.font="600 30px monospace";
      pen.textBaseline="middle"; pen.fillText(`LÍT    ${(next/10).toFixed(1).padStart(4,"0")}`,13,screen.height/2);
      map.needsUpdate=true;
      group.userData.dispensedLiters=next/10;
    },
    dispose() {
      disposed = true;
      for (const { actor, mixer } of customers) {
        mixer.stopAllAction();
        // Contact resources belong to the pool, not to the individual customer.
        actor.getObjectByName("saigon-actor-ground-contact")?.removeFromParent();
      }
      disposeScene(group);
      contact.dispose();
      group.removeFromParent();
    },
  };
}
