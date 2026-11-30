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
const cacheable = /\.(glb|webp|jpg|jpeg|png)$/i;
const MAX_CACHE_BYTES = 100 * 1024 * 1024;

async function listAssets(publicDir: string, folder: string): Promise<string[]> {
  const entries = await readdir(join(publicDir, folder), { withFileTypes: true });
  const files = await Promise.all(entries.map((entry) => {
    const file = folder + "/" + entry.name;
    if (entry.isDirectory()) return listAssets(publicDir, file);
    return entry.isFile() && cacheable.test(file) ? [file] : [];
  }));
  return files.flat();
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
      const entries: Record<string, string> = {};
      let bytes = 0;
      const files = [...playerFiles, ...(await Promise.all(storyFolders.map((folder) => listAssets(publicDir, folder)))).flat()];
      for (const file of [...new Set(files)].sort()) {
        const data = await readFile(join(publicDir, file));
        // Keep cache growth bounded even if more models are added to the game.
        if (bytes + data.length > MAX_CACHE_BYTES) continue;
        const resource = file.split("/").map(encodeURIComponent).join("/");
        entries[resource] = createHash("sha256").update(data).digest("hex").slice(0, 24);
        bytes += data.length;
      }
      const worker = await readFile(workerPath, "utf8");
      this.emitFile({
        type: "asset",
        fileName: "game-asset-worker.js",
        source: "const revisions = " + JSON.stringify(entries) + ";\n" + worker,
      });
    },
  };
}
