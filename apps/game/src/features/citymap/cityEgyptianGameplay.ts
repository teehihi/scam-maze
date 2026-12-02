import type { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { browserFrameWork } from "../../game/world/streaming/frameWorkQueue";
import { disposeScene } from "../testbus/openworld/simulation/scene-kit";
import { EGYPTIAN_GAMEPLAY_FILES, type EgyptianGameplayFile } from "./cityEgyptianAssets";
import { egyptianTemplate } from "./cityEgyptianPreview";

declare const __EGYPTIAN_GAMEPLAY_FILES__: readonly EgyptianGameplayFile[];

export interface EgyptianGameplayResident {
  id: string;
  activity: string;
}

type EgyptianTemplate = NonNullable<ReturnType<typeof egyptianTemplate>>;
export type EgyptianGameplayTemplate = EgyptianTemplate & { file: EgyptianGameplayFile };

/** No preview URL is needed. Dev assets are served over loopback only. */
export function configuredEgyptianGameplayFiles(
  dev: boolean, host: string,
  configured = typeof __EGYPTIAN_GAMEPLAY_FILES__ === "undefined" ? [] : __EGYPTIAN_GAMEPLAY_FILES__,
): readonly EgyptianGameplayFile[] {
  if (dev && !["localhost", "127.0.0.1", "[::1]"].includes(host)) return [];
  return EGYPTIAN_GAMEPLAY_FILES.filter(file => configured.includes(file));
}

/** Select unchanged walker slots deterministically, without spawning another pedestrian. */
export function makeEgyptianGameplaySlots(
  spawns: readonly EgyptianGameplayResident[], files: readonly EgyptianGameplayFile[],
): ReadonlyMap<string, EgyptianGameplayFile> {
  const selected = new Map<string, EgyptianGameplayFile>();
  if (!files.length) return selected;
  // The original plan orders walkers by street. Distribute three visual variants
  // along that order, rather than concentrating them around a single spawn point.
  let ordinal = 0;
  for (const spawn of spawns) {
    if (spawn.activity !== "walking") continue;
    if (ordinal % 8 === 0) selected.set(spawn.id, files[(ordinal / 8) % files.length]);
    ordinal += 1;
  }
  return selected;
}

export class CityEgyptianGameplay {
  private readonly loader: GLTFLoader;
  private readonly slots: ReadonlyMap<string, EgyptianGameplayFile>;
  private readonly pending = new Set<EgyptianGameplayFile>();
  private readonly attempted = new Set<EgyptianGameplayFile>();
  private readonly models = new Map<EgyptianGameplayFile, EgyptianGameplayTemplate>();
  private cancel?: () => void;
  private loading = false;
  private disposed = false;

  constructor(loader: GLTFLoader, slots: ReadonlyMap<string, EgyptianGameplayFile>) {
    this.loader = loader;
    this.slots = slots;
  }

  forResident(id: string): EgyptianGameplayTemplate | undefined {
    if (this.disposed) return undefined;
    const file = this.slots.get(id);
    if (!file) return undefined;
    if (!this.attempted.has(file)) {
      this.pending.add(file);
      this.schedule();
    }
    return this.models.get(file);
  }

  private schedule(): void {
    if (this.disposed || this.loading || this.cancel || !this.pending.size) return;
    this.cancel = browserFrameWork.enqueue("ambient", () => {
      this.cancel = undefined;
      const file = this.pending.values().next().value;
      if (!file || this.disposed) return;
      this.pending.delete(file);
      this.attempted.add(file);
      this.loading = true;
      void this.loader.loadAsync(`${import.meta.env.BASE_URL}assets/saigon/residences/${file}`)
        .then(({ scene, animations }) => {
          const model = this.disposed ? null : egyptianTemplate(scene, animations);
          if (model) this.models.set(file, { ...model, file });
          else disposeScene(scene);
        }, () => { /* Missing or invalid optional assets keep the shipped NPC. */ })
        .finally(() => {
          this.loading = false;
          this.schedule();
        });
    });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cancel?.();
    this.pending.clear();
    for (const model of this.models.values()) disposeScene(model.scene);
    this.models.clear();
  }
}
