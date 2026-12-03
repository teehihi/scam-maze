import * as THREE from "three";
import type { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { mountAtlasVehicleLamps } from "./cityVehicleAtlasLamps";
import { addCrew, type SeatSpec } from "../testbus/openworld/simulation/vehicleCrew";
import { fitCityStandingHelmet } from "./cityRiderHelmets";
import { MTP_SCOOTER_ASSET, mountCityMtpScooterRider } from "./cityMtpScooterRider";

const SCOOTER_NAMES = ["vario", "vision"] as const;
type CityScooterName = (typeof SCOOTER_NAMES)[number];
type XYZ = readonly [number, number, number];

interface ScooterLandmarks {
  saddle: XYZ;
  hand: XYZ;
  floorboard: XYZ;
  riderVariant: number;
}

// Measured contact points on the supplied meshes in the optimized GLBs' ground-local
// metres (+Z forward). Rider placement uses the same arm/leg IK as the main traffic.
const LANDMARKS: Record<CityScooterName, ScooterLandmarks> = {
  vario: { saddle: [0, 0.85, -0.25], hand: [0.29, 0.99, 0.355], floorboard: [0.17, 0.28, 0.14], riderVariant: 0 },
  vision: { saddle: [0, 0.765, -0.26], hand: [0.285, 0.93, 0.28], floorboard: [0.16, 0.27, 0.12], riderVariant: 1 },
};

export function cityScooterSeat(name: CityScooterName): SeatSpec {
  const { saddle, hand, floorboard } = LANDMARKS[name];
  const pair = (point: XYZ, sign: 1 | -1) => new THREE.Vector3(sign * point[0], point[1], point[2]);
  return {
    seatSurface: new THREE.Vector3(...saddle),
    pelvis: new THREE.Vector3(saddle[0], saddle[1] + 0.10, saddle[2]),
    forward: new THREE.Vector3(0, 0, 1),
    right: new THREE.Vector3(-1, 0, 0),
    handL: pair(hand, 1),
    handR: pair(hand, -1),
    gripAxisL: new THREE.Vector3(1, 0, -0.20).normalize(),
    gripAxisR: new THREE.Vector3(-1, 0, -0.20).normalize(),
    gripRadius: 0.017,
    footL: pair(floorboard, 1),
    footR: pair(floorboard, -1),
    kneeHalfWidth: 0.11,
    torsoLean: 0.12,
  };
}

export function cityScooterWheels(bike: THREE.Object3D): readonly THREE.Object3D[] {
  // Exact names select the axle wrappers, not the quantized geometry beneath them.
  const front = bike.getObjectByName("Wheel_Front");
  const rear = bike.getObjectByName("Wheel_Rear");
  if (!front || !rear || front.position.z <= rear.position.z) return [];
  return [front, rear];
}

export interface CityScooterTemplate {
  name: CityScooterName;
  chassis: THREE.Group;
  mtpChassis?: THREE.Group;
}

export async function loadCityScooters(loader: GLTFLoader, cancelled: () => boolean, compatibility = false): Promise<CityScooterTemplate[]> {
  const mtpSource = compatibility ? Promise.resolve(null) : loader.loadAsync(MTP_SCOOTER_ASSET).then(gltf => gltf.scene, () => null);
  const names = compatibility ? (["vision"] as const) : SCOOTER_NAMES;
  const results = await Promise.all(names.map(async (name): Promise<CityScooterTemplate | null> => {
    try {
      const { scene } = await loader.loadAsync(`/assets/saigon/scooters/${name}.glb`);
      if (cancelled() || cityScooterWheels(scene).length !== 2) return null;
      const chassis = new THREE.Group();
      scene.name = `saigon-scooter-${name}`;
      chassis.add(scene);
      mountAtlasVehicleLamps(scene, name);
      scene.traverse((node) => {
        if (node instanceof THREE.Mesh) {
          node.castShadow = false;
          node.receiveShadow = true;
        }
      });
      const seat = cityScooterSeat(name);
      const [rider, source] = await Promise.all([addCrew(chassis, seat, "moto", LANDMARKS[name].riderVariant, cancelled), mtpSource]);
      if (!rider || cancelled()) return null;
      // Fit once on this seated template; instances clone its correct bone-local pose.
      fitCityStandingHelmet(rider.root, LANDMARKS[name].riderVariant);
      const mtpChassis = new THREE.Group();
      mtpChassis.add(scene.clone(true));
      try {
        if (source && mountCityMtpScooterRider(mtpChassis, source, seat)) return { name, chassis, mtpChassis };
      } catch (error) {
        console.warn(`[saigon] could not pose MTP on ${name}; retaining the normal rider`, error);
      }
      return { name, chassis };
    } catch (error) {
      console.warn(`[saigon] could not prepare ${name}; skipping that model without a seated rider`, error);
      return null;
    }
  }));
  return results.filter((s): s is CityScooterTemplate => s !== null);
}

export function selectCityScooter(templates: readonly CityScooterTemplate[], motoOrdinal: number): CityScooterTemplate | undefined {
  // Up to one quarter of the existing scooters are replacements, not additional vehicles.
  // A failed download or unusable rider never introduces an unmanned moving bike.
  return motoOrdinal % 4 === 0 && templates.length > 0 ? templates[((motoOrdinal / 4) % templates.length)] : undefined;
}

export function cloneCityScooter(template: CityScooterTemplate, withMtp = false): { chassis: THREE.Group; wheels: readonly THREE.Object3D[] } {
  const chassis = cloneSkinned((withMtp && template.mtpChassis) || template.chassis) as THREE.Group;
  const wheels = cityScooterWheels(chassis);
  for (const wheel of wheels) {
    // Traffic applies X wheel roll and Y front steering. Resolve steering first so the
    // rolling wheel doesn't change the steer axis on each revolution.
    wheel.rotation.order = "YXZ";
  }
  return { chassis, wheels };
}
