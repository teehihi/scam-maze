import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { Plugin } from "vite";

// Cache the shipped story's heavy public resources on demand. The native street
// shares files with the TestBus editor, but this never imports or preloads that route.
const storyFolders = ["assets/testbus/ow", "assets/saigon", "assets/3d/optimized/props"];
const playerFiles = [
  "assets/3d/characters/first_person_animations.glb",
  "assets/3d/characters/typing-hands.glb",
  "assets/3d/optimized/call-phone.optimized.glb",
  "assets/3d/optimized/street-props.optimized.glb",
];
// Reserve separate ceilings: adding the menu must not evict the models used by a
// street checkpoint. This is an allowlist only; no install-time network requests.
const frontDoorFiles = [
  "assets/3d/optimized/MenuBG.optimized.glb",
  "assets/3d/textures/sky.webp",
  "assets/audio/button_hover.mp3",
  "assets/audio/menu_music.mp3",
  "assets/audio/menu_ambient.mp3",
  "audio/ringtone.ogg",
  "audio/ringtone.mp3",
  "assets/ui/loading_bg.webp",
  "assets/ui/menu/menu-street.webp",
  "assets/ui/menu/menu-cart.webp",
  "assets/branding/scammaze-logo.webp",
];
const cacheable = /\.(glb|webp|jpg|jpeg|png|mp3)$/i;
const MAX_STREET_BYTES = 100 * 1024 * 1024;
const MAX_FRONT_DOOR_BYTES = 48 * 1024 * 1024;

const isPreviewOnly = (file: string) => file.startsWith("assets/saigon/buildings/");

async function listAssets(publicDir: string, folder: string): Promise<string[]> {
  const entries = await readdir(join(publicDir, folder), { withFileTypes: true });
  const files = await Promise.all(entries.map((entry) => {
    const file = folder + "/" + entry.name;
    if (entry.isDirectory()) return listAssets(publicDir, file);
    return entry.isFile() && cacheable.test(file) ? [file] : [];
  }));
  return files.flat();
}

/** All paths refer to shipped public assets. Decoded geometry and GPU objects are never persisted. */
export async function buildGameAssetRevisions(publicDir: string) {
  const entries: Record<string, string> = {};
  async function addWithinBudget(files: string[], limit: number) {
    let bytes = 0;
    for (const file of [...new Set(files)]) {
      if (isPreviewOnly(file)) continue;
      const resource = file.split("/").map(encodeURIComponent).join("/");
      if (Object.hasOwn(entries, resource)) continue;
      const data = await readFile(join(publicDir, file));
      if (bytes + data.length > limit) continue;
      entries[resource] = createHash("sha256").update(data).digest("hex").slice(0, 24);
      bytes += data.length;
    }
    return bytes;
  }
  const cityFiles = (await Promise.all(storyFolders.map(folder => listAssets(publicDir, folder)))).flat().sort();
  const streetBytes = await addWithinBudget([...playerFiles, ...cityFiles], MAX_STREET_BYTES);
  const frontDoorBytes = await addWithinBudget(frontDoorFiles, MAX_FRONT_DOOR_BYTES);
  return { entries, streetBytes, frontDoorBytes };
}

export function gameAssetCache(): Plugin {
  let publicDir: string;
  let workerPath: string;
  return {
    name: "scammaze-game-asset-cache",
    apply: "build",
    configResolved(config) {
      publicDir = config.publicDir;
      workerPath = resolve(config.root, "scripts/game-asset-worker.js");
    },
    async generateBundle() {
      const { entries } = await buildGameAssetRevisions(publicDir);
      const worker = await readFile(workerPath, "utf8");
      this.emitFile({
        type: "asset",
        fileName: "game-asset-worker.js",
        source: "const revisions = " + JSON.stringify(entries) + ";\n" + worker,
      });
    },
  };
}
