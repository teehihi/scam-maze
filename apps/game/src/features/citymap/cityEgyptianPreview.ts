import { SkinnedMesh, type AnimationClip, type Object3D } from "three";
import type { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { browserFrameWork } from "../../game/world/streaming/frameWorkQueue";
import { disposeScene } from "../testbus/openworld/simulation/scene-kit";

export const EGYPTIAN_PREVIEW_FILE = "egyptian-pedestrian-rigged.glb";

export function allowEgyptianPreview(development: boolean, url: Pick<Location, "hostname" | "pathname" | "search">): boolean {
  return development && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    && /^\/saigon\/?$/.test(url.pathname)
    && new URLSearchParams(url.search).get("egyptianNpc") === "1";
}

export function egyptianWalkingSlot(residents: readonly { id: string; activity: string }[]): string | undefined {
  return residents.find((resident) => resident.activity === "walking")?.id;
}

interface EgyptianTemplate {
  scene: Object3D;
  idle: AnimationClip;
  walk: AnimationClip;
}

export function egyptianTemplate(scene: Object3D, animations: readonly AnimationClip[]): EgyptianTemplate | null {
  const idle = animations.find((clip) => clip.name === "EgyptianIdle" && clip.duration > 0 && clip.tracks.length > 0);
  const walk = animations.find((clip) => clip.name === "EgyptianWalk" && clip.duration > 0 && clip.tracks.length > 0);
  const hasSkin = scene.getObjectsByProperty("isSkinnedMesh", true)
    .some((node) => node instanceof SkinnedMesh && node.skeleton?.bones.length);
  return hasSkin && idle && walk ? { scene, idle, walk } : null;
}

/** One localhost-only resident appearance; pedestrians keep their existing simulation and routes. */
export class CityEgyptianPreview {
  private residentId?: string;
  private model?: EgyptianTemplate;
  private cancel?: () => void;
  private disposed = false;

  private readonly loader: GLTFLoader;

  constructor(loader: GLTFLoader) {
    this.loader = loader;
  }

  assign(residents: readonly { id: string; activity: string }[]): void {
    if (this.disposed || this.residentId) return;
    this.residentId = egyptianWalkingSlot(residents);
    if (!this.residentId) return;
    this.cancel = browserFrameWork.enqueue("ambient", () => {
      this.cancel = undefined;
      void this.loader.loadAsync(`${import.meta.env.BASE_URL}assets/saigon/residences/${EGYPTIAN_PREVIEW_FILE}`)
        .then(({ scene, animations }) => {
          const validated = this.disposed ? null : egyptianTemplate(scene, animations);
          if (validated) this.model = validated;
          else disposeScene(scene);
        }, () => { /* Keep the normal resident visible when the private preview is absent. */ });
    });
  }

  forResident(id: string): EgyptianTemplate | undefined {
    return id === this.residentId ? this.model : undefined;
  }

  dispose(): void {
    this.disposed = true;
    this.cancel?.();
    if (this.model) disposeScene(this.model.scene);
    this.model = undefined;
  }
}
