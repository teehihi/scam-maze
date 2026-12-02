import { AnimationClip, type Object3D } from "three";
import type { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { browserFrameWork } from "../../game/world/streaming/frameWorkQueue";
import { disposeScene } from "../testbus/openworld/simulation/scene-kit";

import { HUMANO_STATIC_FILES as FILES, HUMANO_WALK_FILES as WALK_FILES,
  HUMANO_TALK_FILE as TALK, HUMANO_LISTEN_FILE as LISTEN } from "./cityHumanoAssets";

declare const __HUMANO_GAMEPLAY__: boolean;

export function humanoGameplayEnabled(
  dev: boolean, host: string,
  configured = typeof __HUMANO_GAMEPLAY__ !== "undefined" && __HUMANO_GAMEPLAY__,
): boolean {
  return configured && (!dev || ["localhost", "127.0.0.1", "[::1]"].includes(host));
}

type PreviewMode = "static" | "motion";
type CrowdMode = PreviewMode | "gameplay";
type Role = "static" | "walk" | "talk" | "listen";
type PreviewSpawn = { id: string; activity: string; partnerId?: string; x?: number; z?: number };
type Slot = { file: string; role: Role };
export type HumanoTemplate = { scene: Object3D; idle?: AnimationClip; walk?: AnimationClip; talk?: AnimationClip };

/** Regular or remote builds never request these licensed, non-redistributable files. */
export function humanoPreviewMode(development: boolean, host: string, search: string): PreviewMode | null {
  if (!development || !["localhost", "127.0.0.1", "[::1]"].includes(host)) return null;
  const value = new URLSearchParams(search).get("humano");
  return value === "1" ? "static" : value === "motion" ? "motion" : null;
}

export function allowHumanoPreview(development: boolean, host: string, search: string): boolean {
  return humanoPreviewMode(development, host, search) !== null;
}

export function humanoStaticSlots(spawns: readonly PreviewSpawn[]) {
  return new Map(spawns.filter(spawn => spawn.activity === "vendor").slice(0, FILES.length)
    .map((spawn, index) => [spawn.id, FILES[index]] as const));
}

export function humanoMotionSlots(spawns: readonly PreviewSpawn[]): Map<string, Slot> {
  const byId = new Map(spawns.map(spawn => [spawn.id, spawn]));
  const talker = spawns.find(spawn => {
    const partner = spawn.partnerId ? byId.get(spawn.partnerId) : undefined;
    return spawn.activity === "talking" && partner?.activity === "talking" && partner.partnerId === spawn.id;
  });
  const distance = (a: PreviewSpawn) => talker && a.x !== undefined && a.z !== undefined &&
    talker.x !== undefined && talker.z !== undefined ? (a.x - talker.x) ** 2 + (a.z - talker.z) ** 2 : 0;
  const walkers = spawns.filter(spawn => spawn.activity === "walking").sort((a, b) => distance(a) - distance(b));
  const slots = new Map<string, Slot>();
  WALK_FILES.forEach((file, index) => {
    if (walkers[index]) slots.set(walkers[index].id, { file, role: "walk" });
  });
  if (talker?.partnerId) {
    slots.set(talker.id, { file: TALK, role: "talk" });
    slots.set(talker.partnerId, { file: LISTEN, role: "listen" });
  }
  return slots;
}

export function humanoGameplaySlots(spawns: readonly PreviewSpawn[]): Map<string, Slot> {
  const slots = humanoMotionSlots(spawns);
  for (const [id, file] of humanoStaticSlots(spawns)) slots.set(id, { file, role: "static" });
  return slots;
}

export function canUseHumanoRole(role: Role, moving: boolean, running: boolean): boolean {
  return !running && (role === "walk" || !moving);
}

/** Own clips only, avoiding playback on the wrong skeleton and unexpected runtime retargeting. */
export function resolveHumanoTemplate(scene: Object3D, animations: readonly AnimationClip[], role: Role): HumanoTemplate | null {
  if (role === "static") return animations.length === 0 ? { scene } : null;
  const clip = animations[0];
  if (animations.length !== 1 || !clip || clip.duration <= 0 || !clip.tracks.length) return null;
  let body = false;
  scene.traverse(node => { body ||= "isSkinnedMesh" in node && node.isSkinnedMesh === true; });
  if (!body) return null;
  // An authored motion clip need not start in the bind (T/A) pose. Hold a grounded
  // pose using the same skeleton when the slot is waiting rather than marching.
  const idle = new AnimationClip("humano-stand", 1, clip.tracks.map(source => {
    const sample = source.createInterpolant().evaluate(role === "walk" ? Math.min(0.28, clip.duration) : 0);
    const track = source.clone();
    const size = source.getValueSize();
    track.times = new Float32Array([0, 1]);
    track.values = new Float32Array(size * 2);
    track.values.set(sample, 0);
    track.values.set(sample, size);
    return track;
  }));
  return role === "walk" ? { scene, idle, walk: clip } : { scene, idle, talk: clip };
}

/** Reuses existing nearby visual slots and frame budget, including in an asset-equipped release. */
export class CityHumanoPreview {
  private readonly slots: Map<string, Slot>;
  private readonly loader: GLTFLoader;
  private readonly templates = new Map<string, HumanoTemplate | null>();
  private readonly pending = new Set<string>();
  private readonly cancels = new Set<() => void>();
  private disposed = false;

  constructor(spawns: readonly PreviewSpawn[], loader: GLTFLoader, mode: CrowdMode = "static") {
    this.loader = loader;
    this.slots = mode === "gameplay" ? humanoGameplaySlots(spawns) : mode === "motion" ? humanoMotionSlots(spawns) : new Map(
      [...humanoStaticSlots(spawns)].map(([id, file]) => [id, { file, role: "static" }]),
    );
  }

  hasSlot(id: string): boolean { return this.slots.has(id); }

  /** Pending, missing, or ineligible assets never displace the shipped appearance. */
  forResident(id: string, moving: boolean, running: boolean): HumanoTemplate | null {
    const slot = this.slots.get(id);
    if (!slot || this.disposed || !canUseHumanoRole(slot.role, moving, running)) return null;
    const { file, role } = slot;
    if (this.templates.has(file)) return this.templates.get(file) ?? null;
    if (!this.pending.size) {
      this.pending.add(file);
      const cancel = browserFrameWork.enqueue("ambient", () => {
        this.cancels.delete(cancel);
        void this.loader.loadAsync(`${import.meta.env.BASE_URL}assets/saigon/residences/${file}`)
          .then(({ scene, animations }) => {
            const template = this.disposed ? null : resolveHumanoTemplate(scene, animations, role);
            if (template) scene.name = file;
            else disposeScene(scene);
            if (!this.disposed) this.templates.set(file, template);
          }, () => { if (!this.disposed) this.templates.set(file, null); })
          .finally(() => this.pending.delete(file));
      });
      this.cancels.add(cancel);
    }
    return null;
  }

  dispose(): void {
    this.disposed = true;
    for (const cancel of this.cancels) cancel();
    this.cancels.clear();
    for (const template of this.templates.values()) if (template) disposeScene(template.scene);
    this.templates.clear();
    this.pending.clear();
  }
}
