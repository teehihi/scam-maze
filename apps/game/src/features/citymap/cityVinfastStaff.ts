import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { clone as cloneSkeleton } from "three/addons/utils/SkeletonUtils.js";
import type { CitySurface } from "./citySurface";
import {
  VINFAST_BUILDING, VINFAST_DOOR_WIDTH, VINFAST_FLOOR_Y, VINFAST_LOT, VINFAST_X,
} from "./vinfastShowroomSite";

export const VINFAST_STAFF_OPEN_HOUR = 8;
// Atmosphere's normal cycle advances 1.6 game minutes per real second.
const GAME_MINUTES_PER_SECOND = 1.6;
// Calibrated to the authored stance: .342 model meters × (1.66 / 1.16) ÷ .62.
const WALK_CYCLE_METERS = .79;
const STAFF_ASSET = "saigon/showroom/vinfast-sales.glb";
const PAVEMENT_Y = .160;
const FRONT_WALK_Z = -67.28;
const HOME_WALK_X = 127.35;

const employees = [
  { name: "vinfast-sales-advisor", z: -55.4, lane: -.57, homeX: 127.51, homeZ: -35.89,
    speed: .99, departureDelay: 0, scale: 1, showroomYaw: 2.46, uniformTint: null },
  { name: "vinfast-sales-associate", z: -49.7, lane: .61, homeX: 127.91, homeZ: -31.82,
    speed: .95, departureDelay: 2.1, scale: .967, showroomYaw: -1.72, uniformTint: "#d7e4ff" },
] as const;

type StaffRoute = T.CurvePath<T.Vector3>;

export function vinfastStaffRoute(index: number): StaffRoute {
  const person = employees[index];
  const laneX = VINFAST_X + person.lane;
  const points = [
    [laneX, VINFAST_FLOOR_Y+.004, person.z],
    [laneX, VINFAST_FLOOR_Y+.006, VINFAST_BUILDING.z0-.48],
    [laneX, VINFAST_FLOOR_Y, VINFAST_LOT.z0+.10],
    [laneX, PAVEMENT_Y, FRONT_WALK_Z],
    [134.8, PAVEMENT_Y, FRONT_WALK_Z],
    [129.83, PAVEMENT_Y, FRONT_WALK_Z+.46],
    [129.83, .025, -65.10],
    [HOME_WALK_X, PAVEMENT_Y, -60.00],
    [HOME_WALK_X, PAVEMENT_Y, person.homeZ],
    // West-facing house / boarding house thresholds, around the yard and screened
    // from the showroom. Their facades remain solid; no exterior actor enters a wall.
    [person.homeX, PAVEMENT_Y, person.homeZ],
  ].map(([x,y,z]) => new T.Vector3(x,y,z));
  // Local quadratic corners preserve the physical route; a long spline could overshoot into cars.
  const route = new T.CurvePath<T.Vector3>();
  let previous = points[0];
  for (let i = 1; i < points.length-1; i++) {
    const here = points[i];
    const r = Math.min(.56, previous.distanceTo(here)*.26, here.distanceTo(points[i+1])*.26);
    const a = here.clone().lerp(previous, r/here.distanceTo(previous));
    const b = here.clone().lerp(points[i+1], r/here.distanceTo(points[i+1]));
    route.add(new T.LineCurve3(previous,a));
    route.add(new T.QuadraticBezierCurve3(a,here,b));
    previous = b;
  }
  route.add(new T.LineCurve3(previous,points.at(-1)!));
  return route;
}

export function vinfastStaffRouteClear(route: StaffRoute, surface: Pick<CitySurface,"onSurface">) {
  for (const point of route.getSpacedPoints(Math.ceil(route.getLength()/.3))) {
    if (surface.onSurface(point.x,point.z,"asphalt")) return false;
    // The long traverse follows the existing D32 south sidewalk, not the traffic lane.
    if (point.x >= 134 && point.z <= FRONT_WALK_Z+.18 && !surface.onSurface(point.x,point.z,"sidewalk")) return false;
    if (point.z >= -59.5 && point.x < 128 && !surface.onSurface(point.x,point.z,"sidewalk")) return false;
    if (Math.abs(point.z - VINFAST_BUILDING.z0) < .31 &&
        Math.abs(point.x - VINFAST_X) >= VINFAST_DOOR_WIDTH/2-.27 && point.x > VINFAST_BUILDING.x0-.5) return false;
  }
  return true;
}

export class VinfastStaffShift {
  distance = 0;
  private working: boolean | null = null;
  private delay = 0;

  readonly length: number;
  readonly speed: number;
  private readonly departureDelay: number;

  constructor(length: number, speed: number, departureDelay: number) {
    this.length = length;
    this.speed = speed;
    this.departureDelay = departureDelay;
  }

  /** Signed meters walked per update. Keeps walking at a debug clock fixed to midnight. */
  update(dt: number, hour: number): number {
    if (!Number.isFinite(hour)) return 0;
    const clock = ((hour % 24)+24)%24;
    const next = clock >= VINFAST_STAFF_OPEN_HOUR;
    if (this.working === null) {
      const simulatedSeconds = (clock-(next ? VINFAST_STAFF_OPEN_HOUR : 0))*60/GAME_MINUTES_PER_SECOND;
      if (next) this.distance = Math.max(0,this.length-this.speed*simulatedSeconds);
      else this.distance = Math.min(this.length,this.speed*Math.max(0,simulatedSeconds-this.departureDelay));
      this.delay = next ? 0 : Math.max(0,this.departureDelay-simulatedSeconds);
    } else if (this.working !== next) {
      this.delay = next || this.distance > 0 ? 0 : this.departureDelay;
    }
    this.working = next;
    const elapsed = T.MathUtils.clamp(dt,0,.12);
    const moveSeconds = Math.max(0,elapsed-this.delay);
    this.delay = Math.max(0,this.delay-elapsed);
    const from = this.distance;
    this.distance = T.MathUtils.clamp(from+(next ? -1 : 1)*this.speed*moveSeconds,0,this.length);
    return this.distance-from;
  }

  get atHome() {
    return this.working === false && this.distance >= this.length-.01;
  }
}

function disposeStaffAssets(root: T.Object3D) {
  const geometries = new Set<T.BufferGeometry>(), materials = new Set<T.Material>(), textures = new Set<T.Texture>();
  root.traverse(n => {
    if (!(n instanceof T.Mesh)) return;
    geometries.add(n.geometry);
    for (const material of Array.isArray(n.material) ? n.material : [n.material]) {
      materials.add(material);
      for (const value of Object.values(material)) if (value instanceof T.Texture) textures.add(value);
    }
  });
  geometries.forEach(x => x.dispose()); materials.forEach(x => x.dispose()); textures.forEach(x => x.dispose());
}

export function mountVinfastStaff(parent: T.Object3D, surface: CitySurface, software: boolean) {
  const group = new T.Group();
  group.name = "saigon-vinfast-sales-staff";
  parent.add(group);
  const shifts = employees.map((person,index) => {
    const route = vinfastStaffRoute(index);
    return {person,route,clear:vinfastStaffRouteClear(route,surface),shift:new VinfastStaffShift(route.getLength(),person.speed,person.departureDelay)};
  });
  const performers: Array<{
    actor:T.Group; rig:T.Object3D; mixer:T.AnimationMixer; idle:T.AnimationAction; walk:T.AnimationAction;
    talk:T.AnimationAction|null; walkMix:number; phase:number; yaw:number; slot:number;
  }> = [];
  const tinted = new Set<T.Material>();
  let started = false, disposed = false, template: T.Object3D|null = null;
  const p = new T.Vector3(), ahead = new T.Vector3(), back = new T.Vector3();
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

  async function load() {
    const {scene,animations} = await loader.loadAsync(`${import.meta.env.BASE_URL}assets/${STAFF_ASSET}`);
    if (disposed) {disposeStaffAssets(scene);return;}
    template = scene;
    const idle = animations.find(c => /^idle$/i.test(c.name));
    const walk = animations.find(c => /^walk$/i.test(c.name));
    const talk = animations.find(c => /^talk$/i.test(c.name));
    if (!idle || !walk || !scene.getObjectByProperty("isSkinnedMesh",true)) {
      console.warn("[saigon] VinFast staff asset needs a skinned model and both Idle and Walk clips");
      return;
    }
    for (const [slot,{person,clear}] of shifts.entries()) {
      if (!clear) {
        console.warn(`[saigon] VinFast staff route ${slot+1} does not clear the live road surface`);
        continue;
      }
      const actor = new T.Group(), rig = cloneSkeleton(scene);
      actor.name = person.name;
      actor.scale.setScalar(person.scale);
      actor.rotation.y=person.showroomYaw;
      actor.add(rig);
      actor.visible = false;
      rig.traverse(node => {
        if (!(node instanceof T.Mesh)) return;
        node.castShadow = node.receiveShadow = !software;
        if (person.uniformTint && /part_3|shirt|uniform/i.test(node.name)) {
          const tone = (mat:T.Material) => {
            if (!(mat instanceof T.MeshStandardMaterial)) return mat;
            const copy=mat.clone(); copy.color.multiply(new T.Color(person.uniformTint!)); tinted.add(copy);
            return copy;
          };
          node.material=Array.isArray(node.material) ? node.material.map(tone) : tone(node.material);
        }
      });
      group.add(actor);
      const mixer = new T.AnimationMixer(rig);
      const idleAction = mixer.clipAction(idle).play(), walkAction = mixer.clipAction(walk).play();
      const talkAction = talk ? mixer.clipAction(talk).play() : null;
      idleAction.time = slot*.82;
      walkAction.time = slot*.29;
      walkAction.setEffectiveWeight(0);
      talkAction?.setEffectiveWeight(0);
      mixer.update(0);
      performers.push({actor,rig,mixer,idle:idleAction,walk:walkAction,talk:talkAction,walkMix:0,phase:slot*5.1,yaw:person.showroomYaw,slot});
    }
  }

  return {
    update(dt:number,hour:number,cameraX:number,cameraZ:number) {
      if (disposed) return;
      if (!started && Math.hypot(cameraX-VINFAST_X,cameraZ+56) < 102) {
        started = true;
        void load().catch(error => { if(!disposed) console.warn("[saigon] VinFast staff unavailable",error); });
      }
      // Keep the shift clock running even if nobody is watching. Models only mount near the lot.
      const motion = shifts.map(({shift}) => shift.update(dt,hour));
      for (const staff of performers) {
        const {shift,route,person} = shifts[staff.slot];
        const d = shift.distance, moved = motion[staff.slot], u = d/shift.length;
        route.getPoint(u,p);
        staff.actor.position.copy(p);
        staff.actor.visible = !shift.atHome && Math.hypot(cameraX-p.x,cameraZ-p.z)<114;
        if (!staff.actor.visible) continue;
        if (Math.abs(moved)>1e-5) {
          route.getPoint(Math.min(1,u+.003),ahead);
          route.getPoint(Math.max(0,u-.003),back);
          const direction = Math.sign(moved);
          staff.yaw = Math.atan2(direction*(ahead.x-back.x),direction*(ahead.z-back.z));
        } else if (d < .01) staff.yaw = person.showroomYaw;
        const delta = Math.atan2(Math.sin(staff.yaw-staff.actor.rotation.y),Math.cos(staff.yaw-staff.actor.rotation.y));
        staff.actor.rotation.y += delta*(1-Math.exp(-dt*8));
        staff.walkMix = T.MathUtils.damp(staff.walkMix,Math.abs(moved)>1e-5 ? 1 : 0,12,dt);
        staff.phase += dt;
        const chatting = staff.talk && d < .01 && (staff.phase%23)<3.8 ? 1-staff.walkMix : 0;
        const talkWeight = staff.talk ? T.MathUtils.damp(staff.talk.getEffectiveWeight(),chatting,5,dt) : 0;
        staff.talk?.setEffectiveWeight(talkWeight);
        staff.idle.setEffectiveWeight(Math.max(0,1-staff.walkMix-talkWeight));
        staff.walk.setEffectiveWeight(staff.walkMix);
        staff.walk.setEffectiveTimeScale(person.speed * staff.walk.getClip().duration / (WALK_CYCLE_METERS * person.scale));
        staff.mixer.update(dt);
      }
    },
    dispose() {
      disposed = true;
      for (const staff of performers) {
        staff.mixer.stopAllAction();
        staff.mixer.uncacheRoot(staff.rig);
        const skeletons = new Set<T.Skeleton>();
        staff.rig.traverse(n => { if (n instanceof T.SkinnedMesh) skeletons.add(n.skeleton); });
        skeletons.forEach(s => s.dispose());
      }
      if (template) disposeStaffAssets(template);
      tinted.forEach(m => m.dispose());
      group.removeFromParent();
    },
  };
}
