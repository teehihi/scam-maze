import { CityNpcSunglasses } from "./cityNpcSunglasses";
import { cityFlyingAnimalScale } from "./cityWildlifeScale";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import type { SaigonTrafficManager } from "../testbus/openworld/traffic";
import { streetClips } from "../testbus/openworld/simulation/streetClips";
import { disposeScene } from "../testbus/openworld/simulation/scene-kit";
import { CityResidentMotion } from "./cityResidentMotion";
import { ParkDogWalk, leashDrop, type PetPoint } from "./cityPetWalk";
import type { CitySurface } from "./citySurface";
import { D32_PED_CROSSING_ID } from "./roadSpec";

type Animal = "cat" | "dove" | "sparrow" | "butterfly" | "ulysses-butterfly";
const WILDLIFE_URL = `${import.meta.env.BASE_URL}assets/saigon/wildlife/`;
const HUMAN_URL = `${import.meta.env.BASE_URL}assets/testbus/ow/models/`;
const GROUNDED_ANIMAL_HEIGHT: Partial<Record<Animal, number>> = { cat: 0.32, sparrow: 0.14 };
const ROOT_NAMES: Record<Animal, string> = {
  cat:"cat", dove:"dove", sparrow:"sparrow", butterfly:"butterfly", "ulysses-butterfly":"ulysses-butterfly",
};

interface Actor {
  root: THREE.Group;
  model: THREE.Object3D;
  mixer: THREE.AnimationMixer;
}
function createActor(gltf: GLTF, label: string, height: number, software: boolean, yawOffset = 0, physicalScale?: number): Actor | null {
  const model = cloneSkinned(gltf.scene);
  const b = new THREE.Box3().setFromObject(model, true);
  if (b.isEmpty()) return null;
  const s = physicalScale ?? height / Math.max(b.max.y - b.min.y, 0.001);
  const center = b.getCenter(new THREE.Vector3());
  model.scale.multiplyScalar(s);
  // Center before applying the model's imported forward axis.
  model.position.set(-center.x * s, -b.min.y * s, -center.z * s);
  model.traverse(n => {
    if (n instanceof THREE.Mesh) {
      n.castShadow = !software && (b.max.y - b.min.y) * s > 0.2;
      n.receiveShadow = true;
    }
  });
  const root = new THREE.Group();
  root.name = label;
  const forward = new THREE.Group();
  forward.rotation.y = yawOffset;
  forward.add(model);
  root.add(forward);
  return { root, model, mixer: new THREE.AnimationMixer(model) };
}

const worldUp = new THREE.Vector3(0, 1, 0);
class DogLeash {
  readonly root = new THREE.Group();
  private readonly geometry = new THREE.CylinderGeometry(0.008, 0.008, 1, 6);
  private readonly material = new THREE.MeshStandardMaterial({ color: "#785039", roughness: 0.78 });
  private readonly segments: THREE.Mesh[];
  private readonly previous = new THREE.Vector3();
  private readonly next = new THREE.Vector3();
  private readonly delta = new THREE.Vector3();
  constructor() {
    this.root.name = "q10-dog-leash";
    this.segments = Array.from({ length: 12 }, () => new THREE.Mesh(this.geometry, this.material));
    this.root.add(...this.segments);
  }
  update(from: THREE.Vector3, to: THREE.Vector3): void {
    const d = from.distanceTo(to);
    const sag = Math.min(leashDrop(d), Math.max(0.06, (from.y + to.y) * 0.32));
    this.root.userData.sag = sag;
    this.root.userData.span = d;
    this.previous.copy(from);
    this.segments.forEach((segment, i) => {
      const t = (i + 1) / this.segments.length;
      this.next.copy(from).lerp(to, t);
      this.next.y -= 4 * t * (1 - t) * sag;
      segment.position.copy(this.previous).lerp(this.next, .5);
      this.delta.subVectors(this.next, this.previous);
      segment.scale.y = Math.max(.001, this.delta.length() + .005);
      segment.quaternion.setFromUnitVectors(worldUp, this.delta.normalize());
      this.previous.copy(this.next);
    });
  }
  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.root.removeFromParent();
  }
}

interface ParkPair {
  motion: ParkDogWalk;
  owner: Actor;
  dog: Actor;
  root: THREE.Group;
  ownerMotion: CityResidentMotion;
  leash: DogLeash;
  hand?: THREE.Object3D;
  collar?: THREE.Object3D;
  nose?: THREE.Object3D;
  restNose: THREE.Quaternion;
  sniffAngle: number;
  actions: Partial<Record<"idle" | "walk" | "trot", THREE.AnimationAction>>;
  gait: "idle" | "walk" | "trot";
}

interface WildlifeSpot extends PetPoint {
  animal: Animal;
  radius: number;
  altitude?: number;
  phase: number;
}
interface WildlifeInstance {
  actor: Actor;
  spot: WildlifeSpot;
  action?: THREE.AnimationAction;
}
interface StrayDog {
  actor: Actor;
  action: THREE.AnimationAction;
  spot: PetPoint;
  phase: number;
  radius: number;
  stretch: number;
}

const spots: readonly WildlifeSpot[] = [
  {animal:"cat",x:196,z:-96.5,radius:1.4,phase:1.2},
  {animal:"cat",x:230,z:-107.4,radius:1.2,phase:7},
  {animal:"dove",x:208,z:-98.5,radius:3.1,phase:0.4},
  {animal:"dove",x:211,z:-99.6,radius:3.4,phase:1.45},
  {animal:"dove",x:226.5,z:-101.8,radius:3.4,phase:2.2},
  {animal:"sparrow",x:206.8,z:-98.8,radius:0.8,phase:1.1},
  {animal:"sparrow",x:222.3,z:-91.3,radius:0.65,phase:2.8},
  {animal:"sparrow",x:235.7,z:-104,radius:0.95,phase:1.6},
  {animal:"butterfly",x:187.1,z:-93.6,radius:0.77,altitude:0.65,phase:0.3},
  {animal:"butterfly",x:201.7,z:-101.7,radius:0.9,altitude:0.71,phase:1.9},
  {animal:"butterfly",x:240,z:-93.95,radius:0.86,altitude:0.65,phase:4.3},
  {animal:"ulysses-butterfly",x:188.5,z:-95.3,radius:0.87,altitude:0.88,phase:2.7},
  {animal:"ulysses-butterfly",x:212,z:-102,radius:1.06,altitude:0.98,phase:1.4},
  // Wider intervals outside the park, on existing sidewalks only.
  {animal:"cat",x:153.6,z:-83.8,radius:0.68,phase:5.4},
  {animal:"sparrow",x:161.6,z:-68.1,radius:0.57,phase:0.2},
  {animal:"dove",x:245,z:-68.4,radius:3.0,phase:2.8},
  {animal:"butterfly",x:252.4,z:-83.1,radius:0.52,altitude:0.9,phase:2.9},
];

/** Sparse secondary habitats, on already clipped generated sidewalks only. */
function neighborhoodSpots(surface: CitySurface, budget: number): WildlifeSpot[] {
  const result: WildlifeSpot[] = [];
  const kinds = ["sparrow", "cat", "dove", "butterfly"] as const;
  for (const seg of surface.segments) {
    if (result.length >= budget) break;
    if (seg.street.klass === "alley" || seg.street.klass === "bridge" || seg.length < 90) continue;
    for (const t of [.31,.64]) {
      if (result.length >= budget) break;
      const edge = seg.street.widthM / 2 + .67;
      const sign = result.length % 2 ? 1 : -1;
      const x = seg.a[0] + seg.ux * seg.length * t - seg.uz * edge * sign;
      const z = seg.a[1] + seg.uz * seg.length * t + seg.ux * edge * sign;
      if (Math.hypot(x-212,z+97) < 105 || result.some(p => Math.hypot(p.x-x,p.z-z)<80) ||
          !surface.onSurface(x,z,"sidewalk")) continue;
      result.push({x,z,animal:kinds[result.length % kinds.length],radius:.56,phase:(result.length+1)*1.87});
    }
  }
  return result;
}

export function addCityWildlife(parent: THREE.Object3D, surface: CitySurface, traffic: SaigonTrafficManager, software: boolean) {
  const root = new THREE.Group();
  root.name = "saigon-wildlife";
  parent.add(root);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const pairs: ParkPair[] = [];
  const fauna: WildlifeInstance[] = [];
  const strays: StrayDog[] = [];
  const habitats = [...spots, ...neighborhoodSpots(surface, software ? 6 : 10)];
  const loaded: GLTF[] = [];
  let sunglasses: CityNpcSunglasses | null = null;
  let disposed = false;
  let time = 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  const scentAxis = new THREE.Vector3(1,0,0);
  const scentRotation = new THREE.Quaternion();
  const zebra = traffic.graph.crosswalks.get(`${D32_PED_CROSSING_ID}_CW_NS`);
  const getY = (p: PetPoint) => surface.onSurface(p.x,p.z,"asphalt") ? 0.012 :
    surface.onSurface(p.x,p.z,"sidewalk") ? 0.177 : 0.082;
  const load = async (url: string): Promise<GLTF | null> => {
    try {
      const gltf = await loader.loadAsync(url);
      if (disposed) { disposeScene(gltf.scene); return null; }
      loaded.push(gltf);
      return gltf;
    } catch (error) {
      if (!disposed) console.warn("[saigon] Could not load wildlife asset:", url, error);
      return null;
    }
  };

  void Promise.all([
    load(WILDLIFE_URL + "dog.glb"),
    load(HUMAN_URL + "npc-alan.optimized.glb"),
    load(HUMAN_URL + "npc-sofia.optimized.glb"),
    CityNpcSunglasses.load(loader),
  ]).then(async ([dog, alan, sofia, glasses]) => {
    if (!dog || disposed) {
      glasses?.dispose();
      return;
    }
    sunglasses = glasses;
    const candidates = [alan, sofia].map((human, i) => ({human, i})).filter(x => x.human !== null);
    // Keep both familiar animated handlers where possible; stagger the second pair's route.
    for (const {human,i} of candidates) {
      if (!human) continue;
      const clips = await streetClips(i ? "npc-sofia.optimized" : "npc-alan.optimized", human.scene, human.animations);
      if (disposed) return;
      const owner = createActor(human, i ? "q10-owner-sofia" : "q10-owner-alan", i ? 1.64 : 1.73, software);
      const animal = createActor(dog, "q10-leashed-dog", 0.69, software);
      if (!owner || !animal || !clips.walk || !clips.idle) continue;
      sunglasses?.fit(owner.model);
      const rig = {hand:undefined as THREE.Object3D|undefined, collar:undefined as THREE.Object3D|undefined, nose:undefined as THREE.Object3D|undefined};
      owner.model.traverse(o => { if (/hand_r$|righthand$|right_hand$/i.test(o.name)) rig.hand = o; });
      animal.model.traverse(o => {
        if (/neck1$/i.test(o.name)) rig.collar = o;
        if (/^head$/i.test(o.name)) rig.nose = o;
      });
      const actions: ParkPair["actions"] = {};
      for (const gait of ["idle","walk","trot"] as const) {
        const clip = dog.animations.find(c => c.name.toLowerCase() === gait);
        if (clip) actions[gait] = animal.mixer.clipAction(clip);
      }
      if (!actions.walk) continue;
      (actions.idle ?? actions.walk).play();
      const motion = new ParkDogWalk(zebra, i > 0);
      if (i) {
        // Have Sofia begin deeper on the loop, not on top of Alan at the west entrance.
        for (let n = 0; n < 300; n++) motion.update(.05, false);
      }
      const leash = new DogLeash();
      const pairRoot = new THREE.Group();
      pairRoot.name = i ? "q10-dog-pair-sofia" : "q10-dog-pair-alan";
      pairRoot.add(owner.root, animal.root, leash.root);
      root.add(pairRoot);
      pairs.push({
        motion, owner, dog:animal, root:pairRoot, leash, actions, gait:"idle",
        ownerMotion:new CityResidentMotion(owner.mixer, clips.walk, clips.idle, clips.walkSpeedAt(i ? 1.64 : 1.73), 0.21 * i),
        ...rig, restNose: rig.nose?.quaternion.clone() ?? new THREE.Quaternion(), sniffAngle:0,
      });
    }
  });

  for (const kind of Object.keys(ROOT_NAMES) as Animal[]) void load(WILDLIFE_URL + kind + ".glb").then((asset) => {
    if (!asset || disposed) return;
    const placements = habitats.filter(s => s.animal === kind).filter(s => s.x >= 182 && s.x <= 244 && s.z < -86.4 ||
      surface.onSurface(s.x,s.z,"sidewalk"));
    for (const spot of placements) {
      const forward = kind === "cat" || kind === "sparrow" ? -Math.PI/2 : kind === "ulysses-butterfly" ? Math.PI : 0;
      const actor = createActor(asset, `q10-wild-${ROOT_NAMES[kind]}`, GROUNDED_ANIMAL_HEIGHT[kind] ?? 0, software, forward, cityFlyingAnimalScale(kind));
      if (!actor) continue;
      const clip = kind === "butterfly" ? asset.animations.find(c => c.name === "metarig|3") ?? asset.animations[0] : asset.animations[0];
      const action = clip ? actor.mixer.clipAction(clip).play() : undefined;
      if (action && clip) action.time = spot.phase % clip.duration;
      root.add(actor.root);
      fauna.push({actor,spot,action});
    }
  });

  void load(WILDLIFE_URL + "stray-dog.glb").then((asset) => {
    if (!asset || disposed || !asset.animations.length) return;
    const source = asset.animations[0];
    // The exported walk translates its outer node. Keep that loop in place
    // and let the Saigon route own the world position.
    const walk = new THREE.AnimationClip("stray-in-place", source.duration,
      source.tracks.filter(t => !/^walk_3\.position$/i.test(t.name)));
    const places = [
      {x:199.2,z:-89.3,phase:1.55,radius:2.35,stretch:.47},
      {x:230.5,z:-96.1,phase:4.1,radius:1.95,stretch:.69},
      {x:246.4,z:-67.6,phase:7.6,radius:1.45,stretch:.26},
    ];
    for (const spot of places) {
      if (spot.x > 244 && !surface.onSurface(spot.x,spot.z,"sidewalk")) continue;
      // This supplied rig faces +X before its parent gets turned to the game convention.
      const actor = createActor(asset, "q10-stray-dog", 0.58, software, -Math.PI/2);
      if (!actor) continue;
      const action = actor.mixer.clipAction(walk).play();
      action.time = spot.phase % walk.duration;
      actor.root.userData.model = "stray-dog.glb";
      root.add(actor.root);
      strays.push({actor, action, spot, phase:spot.phase, radius:spot.radius, stretch:spot.stretch});
    }
  });

  const originalStep = traffic.step;
  const withWildlife: typeof traffic.step = function(input) {
    let allowsCrossing = false;
    if (zebra && pairs.length) {
      const signal = traffic.signals.getSnapshot(zebra.intersectionId)?.[zebra.parallelVehicleAxis];
      // Read the shared phase rather than using a second timer; never start on a flashing hand.
      allowsCrossing = signal?.pedLamp === "walk" && signal.pedCountdown >= zebra.length / 1.28 + 1.3 &&
        !traffic.vehicles.some(v =>
          Math.abs(v.x-zebra.a.x) <= zebra.halfWidth + v.halfLength + Math.max(0,v.speed)*0.42 &&
          v.z > zebra.a.z + 0.85 && v.z < zebra.b.z - 0.85 && v.speed > 0.55);
    }
    for (const p of pairs) p.motion.update(Math.min(.05,input.dt), allowsCrossing);
    const pedestrians = pairs.flatMap(p => p.motion.crossingObstacles());
    return originalStep.call(traffic, pedestrians.length ? {
      ...input, extraPedestrians:[...(input.extraPedestrians ?? []), ...pedestrians],
    } : input);
  };
  traffic.step = withWildlife;

  return {
    update(dt: number, cameraX: number, cameraZ: number): void {
      time += dt;
      for (const p of pairs) {
        const m = p.motion;
        p.root.visible = Math.hypot(m.owner.x-cameraX,m.owner.z-cameraZ) < 112;
        const displacement = p.owner.root.userData.initialized
          ? Math.hypot(p.owner.root.position.x-m.owner.x,p.owner.root.position.z-m.owner.z) : 0;
        p.owner.root.userData.initialized = true;
        p.owner.root.position.set(m.owner.x,getY(m.owner),m.owner.z);
        p.owner.root.rotation.y = m.direction;
        p.dog.root.position.set(m.dog.x,getY(m.dog),m.dog.z);
        p.dog.root.rotation.y = m.dogDirection;
        p.root.userData.phase = m.phase;
        p.root.userData.gait = m.gait;
        if (!p.root.visible) continue;
        p.ownerMotion.update(dt, displacement);
        const gait = m.gait === "sniff" ? "idle" : m.gait;
        if (p.gait !== gait) {
          const previous = p.actions[p.gait] ?? p.actions.walk;
          const next = p.actions[gait] ?? p.actions.walk;
          if (previous !== next) { previous?.fadeOut(.16); next?.reset().setEffectiveWeight(1).fadeIn(.16).play(); }
          p.gait = gait;
        }
        if (p.nose) p.nose.quaternion.copy(p.restNose);
        p.dog.mixer.update(dt);
        if (p.nose) {
          p.restNose.copy(p.nose.quaternion);
          p.sniffAngle = THREE.MathUtils.damp(p.sniffAngle, m.gait === "sniff" ? .39 + .11*Math.sin(time*7) : 0, 10, dt);
          p.nose.quaternion.multiply(scentRotation.setFromAxisAngle(scentAxis, p.sniffAngle));
        }
        p.owner.root.updateMatrixWorld(true);
        p.dog.root.updateMatrixWorld(true);
        if (p.hand) p.hand.getWorldPosition(a); else a.copy(p.owner.root.position).add(new THREE.Vector3(.22,.83,0));
        if (p.collar) { p.collar.getWorldPosition(b); b.y += 0.068; } else b.copy(p.dog.root.position).add(new THREE.Vector3(0,.49,0));
        // Leash is parented at the origin of the outdoor scene tree.
        p.leash.root.worldToLocal(a);
        p.leash.root.worldToLocal(b);
        p.leash.update(a,b);
      }

      for (const {actor, action, spot, phase, radius, stretch} of strays) {
        actor.root.visible = Math.hypot(spot.x-cameraX,spot.z-cameraZ) < 82;
        if (!actor.root.visible) continue;
        // Short stops and unsynchronised loops, all on the park side of the curb.
        const clock = time + phase;
        const cycle = Math.floor(clock / 12);
        const elapsed = clock % 12;
        const step = (cycle * 9.5 + Math.min(elapsed,9.5)) * .49;
        const x = spot.x + Math.sin(step)*radius;
        const z = spot.z + Math.cos(step)*radius*stretch;
        if (!surface.onSurface(x,z,"asphalt")) {
          actor.root.position.set(x,getY({x,z}),z);
          actor.root.rotation.y = Math.atan2(Math.cos(step),-Math.sin(step)*stretch);
        }
        const walking = elapsed < 9.5;
        action.setEffectiveTimeScale(walking ? .94 : 0);
        actor.mixer.update(dt);
        actor.root.userData.gait = walking ? "walk" : "idle";
      }

      for (const {spot,actor,action} of fauna) {
        actor.root.visible = Math.hypot(spot.x-cameraX,spot.z-cameraZ) < (spot.animal.endsWith("butterfly") ? 32 : 75);
        if (!actor.root.visible) continue;
        const t = time + spot.phase;
        let x=spot.x,z=spot.z,y=0,yaw=0;
        if (spot.animal.endsWith("butterfly")) {
          x += Math.cos(t*1.2)*spot.radius;
          z += Math.sin(t*1.55)*spot.radius*.77;
          y = (spot.altitude ?? .75) + .16*Math.sin(t*2.6);
          yaw = Math.atan2(-Math.sin(t*1.2)*1.2, Math.cos(t*1.55)*1.18);
        } else if (spot.animal === "dove") {
          // The authored flapping clip accompanies a small landing loop, not a walk on the tarmac.
          const turn = (t * .32) % (Math.PI*2);
          x += Math.sin(turn)*spot.radius;
          z += Math.cos(turn)*spot.radius*.68;
          y = .55 + 1.05*(.5+.5*Math.sin(turn+.55));
          yaw = Math.atan2(Math.cos(turn),-Math.sin(turn)*.68);
        } else if (spot.animal === "sparrow") {
          // No rig in the supplied GLB: short hops from one pecking stop to the next.
          const beat = Math.floor(t / 1.35);
          const s = THREE.MathUtils.clamp((t % 1.35-.88)/.27,0,1);
          const from = beat*2.39996, to=(beat+1)*2.39996;
          x += THREE.MathUtils.lerp(Math.cos(from),Math.cos(to),s)*spot.radius;
          z += THREE.MathUtils.lerp(Math.sin(from),Math.sin(to),s)*spot.radius*.6;
          y = Math.sin(s*Math.PI)*.14;
          yaw = Math.atan2(Math.cos(to)-Math.cos(from),Math.sin(to)-Math.sin(from));
          actor.root.rotation.x = Math.sin(t*12)*.08*(s===0?1:0);
        } else {
          // This supplied feline clip is a seated head/tail loop, not a walk.
          yaw = spot.phase * 0.97;
        }
        if (spot.animal === "cat" || spot.animal === "sparrow") {
          if (surface.onSurface(x,z,"asphalt")) { x=spot.x; z=spot.z; }
        }
        actor.root.position.set(x,getY({x,z})+y,z);
        actor.root.rotation.y = yaw;
        if (action) actor.mixer.update(dt);
      }
    },
    dispose(): void {
      disposed = true;
      if (traffic.step === withWildlife) traffic.step = originalStep;
      for (const p of pairs) { p.owner.mixer.stopAllAction(); p.dog.mixer.stopAllAction(); p.leash.dispose(); }
      for (const f of fauna) f.actor.mixer.stopAllAction();
      for (const d of strays) d.actor.mixer.stopAllAction();
      for (const g of loaded) disposeScene(g.scene);
      sunglasses?.dispose();
      root.clear();
      root.removeFromParent();
    },
  };
}
