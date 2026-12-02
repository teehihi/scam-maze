import { CITY_STRAY_ACTOR, getCityStrayPose, stepCityStrayBark } from "./cityStrayControl";
import { LEASHED_DOG_CLEARANCE, stepDogToward, type DogTraversal, type createDogStaticCollision } from "./dogStaticCollision";
import { ParkLeashTangle, resolvePlayerLeashMotion, type LeashSpan, type LeashTangleFrame } from "./cityLeashPhysics";
import { cityActorContactShadows } from "./cityActorContact";
import { CityNpcSunglasses } from "./cityNpcSunglasses";
import { cityFlyingAnimalScale, cityPetScale } from "./cityWildlifeScale";
import { updateWildlifeGroupPose, wildlifeGroupSize, type GroupAnimal, type WildlifeGroupPose } from "./cityWildlifeGroups";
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

type Animal = "cat" | GroupAnimal;
const WILDLIFE_URL = `${import.meta.env.BASE_URL}assets/saigon/wildlife/`;
const HUMAN_URL = `${import.meta.env.BASE_URL}assets/testbus/ow/models/`;
const CAT_SHOULDER_METERS = .245;
const ROOT_NAMES: Record<Animal, string> = {
  cat:"cat", dove:"dove", sparrow:"sparrow", butterfly:"butterfly", "ulysses-butterfly":"ulysses-butterfly",
};

interface Actor {
  root: THREE.Group;
  model: THREE.Object3D;
  mixer: THREE.AnimationMixer;
}
function createActor(gltf: GLTF, label: string, height: number, software: boolean, yawOffset = 0, physicalScale?: number, restBounds?: THREE.Box3): Actor | null {
  const model = cloneSkinned(gltf.scene);
  const b = restBounds ?? new THREE.Box3().setFromObject(model, true);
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
  private readonly path = Array.from({ length: 13 }, () => new THREE.Vector3());
  readonly spans: readonly LeashSpan[] = this.path.slice(1).map((to, i) => ({ from: this.path[i], to }));
  readonly endpoints: LeashSpan = { from: this.path[0], to: this.path[12] };
  private knotOffset = 0;
  private readonly lastKnot = new THREE.Vector3();
  constructor() {
    this.root.name = "q10-dog-leash";
    this.segments = Array.from({ length: 12 }, () => new THREE.Mesh(this.geometry, this.material));
    this.root.add(...this.segments);
  }
  update(from: THREE.Vector3, to: THREE.Vector3, dt: number, knot: THREE.Vector3 | null, strength = 1): void {
    const d = from.distanceTo(to);
    const sag = Math.min(leashDrop(d), Math.max(0.06, (from.y + to.y) * 0.32));
    this.root.userData.sag = sag;
    this.root.userData.span = d;
    this.root.userData.tangled = knot !== null;
    this.knotOffset = THREE.MathUtils.damp(this.knotOffset, knot ? strength : 0, 15, dt);
    if (knot) this.lastKnot.copy(knot);
    this.previous.copy(from);
    this.root.updateWorldMatrix(true, false);
    this.path[0].copy(from).applyMatrix4(this.root.matrixWorld);
    this.segments.forEach((segment, i) => {
      const t = (i + 1) / this.segments.length;
      this.next.copy(from).lerp(to, t);
      this.next.y -= 4 * t * (1 - t) * sag;
      if (this.knotOffset > .005) {
        // Draw both strands meeting at the contact, with a slight over/under weave near it.
        const pulled = Math.max(0, 1 - Math.abs(t - .5) * 2) * this.knotOffset;
        this.next.lerp(this.lastKnot, pulled);
        this.next.y += Math.sin((t - .5) * Math.PI * 6) * .025 * pulled;
      }
      this.path[i + 1].copy(this.next).applyMatrix4(this.root.matrixWorld);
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
  member: number;
  animationElapsed: number;
}
const STRAY_JAW_BONE = "BN_Chin_01_49";
// The imported dog faces +X; negative rotation about its jaw's local Z lowers the chin.
const STRAY_JAW_OPEN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 9);
const strayJawClip = new THREE.AnimationClip("stray-bark-jaw", 1, [
  new THREE.QuaternionKeyframeTrack(`${STRAY_JAW_BONE}.quaternion`, [0], STRAY_JAW_OPEN.toArray()),
], THREE.AdditiveAnimationBlendMode);

interface StrayDog {
  actor: Actor;
  action: THREE.AnimationAction;
  jaw?: THREE.AnimationAction;
  spot: PetPoint;
  phase: number;
  radius: number;
  stretch: number;
}

const isParkSpot = (spot: PetPoint) => spot.x >= 182 && spot.x <= 244 && spot.z < -86.4;

const spots: readonly WildlifeSpot[] = [
  {animal:"cat",x:196,z:-96.5,radius:1.4,phase:1.2},
  {animal:"cat",x:230,z:-107.4,radius:1.2,phase:7},
  {animal:"dove",x:208,z:-98.5,radius:3.1,phase:0.4},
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

export function addCityWildlife(parent: THREE.Object3D, surface: CitySurface, traffic: SaigonTrafficManager, software: boolean, collision: ReturnType<typeof createDogStaticCollision>) {
  const root = new THREE.Group();
  root.name = "saigon-wildlife";
  parent.add(root);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const contact = cityActorContactShadows();
  const pairs: ParkPair[] = [];
  const fauna: WildlifeInstance[] = [];
  const strays: StrayDog[] = [];
  const clearStray: DogTraversal = (from, to) => collision.clear(from, to);
  const clearPark: DogTraversal = (from, to) => !surface.onSurface(to.x, to.z, "asphalt") && clearStray(from, to);
  const clearLeashed: DogTraversal = (from, to) => collision.clear(from, to, LEASHED_DOG_CLEARANCE);
  const clearWalker: DogTraversal = (from, to) => collision.clear(from, to, .28);
  const footpath: DogTraversal = (_from, to) => !surface.onSurface(to.x, to.z, "asphalt");
  const tangle = new ParkLeashTangle();
  let tangleFrame: LeashTangleFrame | null = null;
  const knotPoint = new THREE.Vector3();

  const habitats = [...spots, ...neighborhoodSpots(surface, software ? 6 : 10)];
  const loaded: GLTF[] = [];
  let sunglasses: CityNpcSunglasses | null = null;
  let disposed = false;
  let time = 0;
  let ambientTime = 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  const wildlifePose: WildlifeGroupPose = { x:0, z:0, y:0, yaw:0, pitch:0 };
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
      const shoulder = i ? .63 : .65;
      const animal = createActor(dog, "q10-leashed-dog", 0, software, 0, cityPetScale("labrador", shoulder));
      if (!owner || !animal || !clips.walk || !clips.idle) continue;
      animal.root.userData.shoulderMeters = shoulder;
      if (i === 0) sunglasses?.fit(owner.model);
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
      const motion = new ParkDogWalk(zebra, i > 0, clearLeashed, clearWalker, footpath);
      if (!clearLeashed(motion.dog, motion.dog) || !clearWalker(motion.owner, motion.owner)) continue;
      if (i) {
        // Have Sofia begin deeper on the loop, not on top of Alan at the west entrance.
        for (let n = 0; n < 300; n++) motion.update(.05, false);
      }
      contact.attach(owner.root, .71, .76);
      contact.attach(animal.root, .69, 1.37, -.035);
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
    const placements = habitats.filter(s => s.animal === kind && (isParkSpot(s) || surface.onSurface(s.x,s.z,"sidewalk")));
    const restBounds = new THREE.Box3().setFromObject(asset.scene,true);
    for (const [groupIndex, spot] of placements.entries()) {
      const forward = kind === "cat" || kind === "sparrow" ? -Math.PI/2 : kind === "ulysses-butterfly" ? Math.PI : 0;
      const clip = kind === "butterfly" ? asset.animations.find(c => c.name === "metarig|3") ?? asset.animations[0] : asset.animations[0];
      const size = kind === "cat" ? 1 : wildlifeGroupSize(kind, isParkSpot(spot), software);
      for (let member = 0; member < size; member++) {
        const scale = kind === "cat" ? cityPetScale("cat", CAT_SHOULDER_METERS) : cityFlyingAnimalScale(kind);
        const actor = createActor(asset, `q10-wild-${ROOT_NAMES[kind]}`, kind === "sparrow" ? .14 : 0, software, forward, scale, restBounds);
        if (!actor) continue;
        const action = clip ? actor.mixer.clipAction(clip).play() : undefined;
        if (action && clip) {
          action.time = (spot.phase + member*.17) % clip.duration;
          action.setEffectiveTimeScale((kind === "dove" ? 1.26 : 1) + (member%3-1)*.055);
        }
        if (kind === "cat") {
          actor.root.userData.shoulderMeters = CAT_SHOULDER_METERS;
          contact.attach(actor.root, .44, .76, -.025);
        }
        actor.root.userData.wildlifeGroup = `${kind}:${groupIndex}`;
        actor.root.userData.wildlifeMember = member;
        actor.root.visible = false;
        root.add(actor.root);
        fauna.push({actor,spot,action,member,animationElapsed:0});
      }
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
      {x:199.2,z:-89.3,phase:1.55,radius:2.35,stretch:.47,shoulder:.67},
      {x:230.5,z:-96.1,phase:4.1,radius:1.95,stretch:.69,shoulder:.64},
      {x:246.4,z:-67.6,phase:7.6,radius:1.45,stretch:.26,shoulder:.69},
    ];
    for (const spot of places) {
      if (spot.x > 244 && !surface.onSurface(spot.x,spot.z,"sidewalk")) continue;
      const initial = Array.from({ length: 17 }, (_, i) => {
        if (!i) return spot;
        const theta = (i - 1) * Math.PI / 8;
        return { x: spot.x + Math.sin(theta) * spot.radius, z: spot.z + Math.cos(theta) * spot.radius * spot.stretch };
      }).find(point => clearPark(point, point));
      if (!initial) continue;
      // This supplied rig faces +X before its parent gets turned to the game convention.
      const actor = createActor(asset, CITY_STRAY_ACTOR, 0, software, -Math.PI/2, cityPetScale("stray-dog",spot.shoulder));
      if (!actor) continue;
      contact.attach(actor.root, .67, 1.34, -.035);
      const action = actor.mixer.clipAction(walk).play();
      action.time = spot.phase % walk.duration;
      const jaw = actor.model.getObjectByName(STRAY_JAW_BONE) instanceof THREE.Bone
        ? actor.mixer.clipAction(strayJawClip).setEffectiveWeight(0).play() : undefined;
      if (jaw) jaw.paused = true; // The bark envelope drives weight, not the leg cycle.
      actor.root.userData.model = "stray-dog.glb";
      actor.root.userData.shoulderMeters = spot.shoulder;
      actor.root.position.set(initial.x, getY(initial), initial.z);
      root.add(actor.root);
      strays.push({actor, action, jaw, spot, phase:spot.phase, radius:spot.radius, stretch:spot.stretch});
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
    const dt = Math.min(.05, input.dt);
    tangleFrame = tangle.update(dt, pairs.map(({ root, motion, leash }) => ({
      id: root.name, owner: motion.owner, dog: motion.dog, canUntangle: motion.canUntangle,
      span: leash.root.userData.initialized ? leash.endpoints : undefined,
    })), (from, to) => footpath(from, to) && clearLeashed(from, to));
    for (const p of pairs) {
      const plan = tangleFrame?.plans.get(p.root.name);
      if (plan && p.motion.canUntangle) p.motion.untangle(dt, plan);
      else p.motion.update(dt, allowsCrossing);
    }
    const pedestrians = pairs.flatMap(p => p.motion.crossingObstacles());
    return originalStep.call(traffic, pedestrians.length ? {
      ...input, extraPedestrians:[...(input.extraPedestrians ?? []), ...pedestrians],
    } : input);
  };
  traffic.step = withWildlife;

  return {
    resolvePlayerLeashes(from: PetPoint, to: PetPoint, playerY: number, playerRadius: number) {
      const local: LeashSpan[] = [];
      for (const p of pairs) {
        if (!p.root.visible || !p.leash.root.userData.initialized ||
            Math.hypot(p.motion.owner.x - from.x, p.motion.owner.z - from.z) > 4) continue;
        local.push(...p.leash.spans);
      }
      return resolvePlayerLeashMotion(from, to, local, { radius: playerRadius, feetY: playerY, headY: playerY + 1.55 });
    },
    update(dt: number, cameraX: number, cameraZ: number, ambientDt = dt): void {
      time += dt;
      ambientTime += ambientDt;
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
        if (p.collar) { p.collar.getWorldPosition(b); b.y += 0.071 * p.dog.model.scale.y; } else b.copy(p.dog.root.position).add(new THREE.Vector3(0,.49,0));
        // Leash is parented at the origin of the outdoor scene tree.
        p.leash.root.worldToLocal(a);
        p.leash.root.worldToLocal(b);
        const knot = tangleFrame?.plans.has(p.root.name) ? tangleFrame.knot : null;
        if (knot) {
          const y = (knot.y ?? getY(knot) + .51) + (p === pairs[0] ? .025 : -.025);
          knotPoint.set(knot.x, y, knot.z);
          p.leash.root.worldToLocal(knotPoint);
        }
        p.leash.update(a, b, dt, knot ? knotPoint : null, tangleFrame?.strength);
        p.leash.root.userData.initialized = true;
      }

      for (const {actor, action, jaw, spot, phase, radius, stretch} of strays) {
        const openAmount = stepCityStrayBark(actor.root, dt);
        const override = getCityStrayPose(actor.root);
        const current = override ?? actor.root.position;
        actor.root.visible = Math.hypot(current.x - cameraX, current.z - cameraZ) < 82 && clearStray(current, current);
        if (!actor.root.visible) continue;
        jaw?.setEffectiveWeight(openAmount);
        if (override) {
          actor.root.position.set(override.x, getY(override), override.z);
          actor.root.rotation.y = override.yaw;
          // The supplied rig has one in-place paw cycle; speed it up for the
          // brief pursuit without translating the source skeleton root.
          action.setEffectiveTimeScale(override.gait === "idle" ? 0 : override.gait === "run" ? 2.2 : 1.05);
          actor.mixer.update(dt);
          actor.root.userData.gait = override.gait;
          continue;
        }
        // Short stops and unsynchronised loops, all on the park side of the curb.
        const clock = time + phase;
        const cycle = Math.floor(clock / 12);
        const elapsed = clock % 12;
        const step = (cycle * 9.5 + Math.min(elapsed,9.5)) * .49;
        const x = spot.x + Math.sin(step)*radius;
        const z = spot.z + Math.cos(step)*radius*stretch;
        const start = actor.root.position;
        const next = elapsed < 9.5 ? stepDogToward(start, { x, z }, dt * 1.7, clearPark) : start;
        const walking = next !== start;
        if (walking) {
          actor.root.rotation.y = Math.atan2(next.x - start.x, next.z - start.z);
          actor.root.position.set(next.x, getY(next), next.z);
        }
        action.setEffectiveTimeScale(walking ? .94 : 0);
        actor.mixer.update(dt);
        actor.root.userData.gait = walking ? "walk" : "idle";
      }

      for (const instance of fauna) {
        const {spot,actor,action,member} = instance;
        const butterfly = spot.animal.endsWith("butterfly");
        const range = butterfly ? 24 : 68;
        const distanceSq = (spot.x-cameraX)**2+(spot.z-cameraZ)**2;
        actor.root.visible = distanceSq < range**2;
        if (!actor.root.visible) { instance.animationElapsed = 0; continue; }
        const pose = wildlifePose;
        if (spot.animal === "cat") {
          // This supplied feline clip is a seated head/tail loop, not a walk.
          pose.x = spot.x; pose.z = spot.z; pose.y = 0;
          pose.yaw = spot.phase*.97; pose.pitch = 0;
        } else {
          updateWildlifeGroupPose(spot.animal, spot, member, ambientTime, pose);
        }
        if (spot.animal === "sparrow" && surface.onSurface(pose.x,pose.z,"asphalt")) {
          // Keep the hop inside the sidewalk with a smaller, individual offset near its edge.
          pose.x = spot.x + Math.cos(member*2.094395+spot.phase)*.15;
          pose.z = spot.z + Math.sin(member*2.094395+spot.phase)*.15;
          if (surface.onSurface(pose.x,pose.z,"asphalt")) { pose.x=spot.x; pose.z=spot.z; }
        }
        const ground = spot.animal === "cat" || spot.animal === "sparrow";
        actor.root.position.set(pose.x,(ground ? getY(pose) : .15)+pose.y,pose.z);
        actor.root.rotation.set(pose.pitch,pose.yaw,spot.animal === "dove" ? -.15 : 0);
        if (action) {
          // Keep trajectories full-rate. Only distant bones need a cheaper refresh.
          instance.animationElapsed += ambientDt;
          const interval = distanceSq < (butterfly ? 9 : 16)**2 ? 0 : software ? .065 : .042;
          if (instance.animationElapsed >= interval) {
            actor.mixer.update(instance.animationElapsed);
            instance.animationElapsed = 0;
          }
        }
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
      contact.dispose();
      root.clear();
      root.removeFromParent();
    },
  };
}
