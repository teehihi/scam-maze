import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";
import { EGYPTIAN_GAMEPLAY_FILES } from "../src/features/citymap/cityEgyptianAssets.ts";
import { RESIDENCE_ASSET_ROOT } from "./localResidenceAsset.ts";

/** Explicitly prepare a private, playable build. Never enabled in the regular CI build. */
export function egyptianNpcBuild(gameRoot: string, includePrivate: boolean): Plugin {
  const directory = path.join(gameRoot, ".private-assets");
  const sourcePath = (file: string) => path.join(directory, file);
  let bundleModels = false;
  return {
    name: "scammaze-egyptian-gameplay",
    config(_config, { command }) {
      bundleModels = command === "build" && includePrivate;
      const available = EGYPTIAN_GAMEPLAY_FILES.filter(file =>
        (command === "serve" || bundleModels) && existsSync(sourcePath(file)));
      if (bundleModels && available.length !== EGYPTIAN_GAMEPLAY_FILES.length) {
        throw new Error("The private NPC build needs all three Egyptian gameplay GLBs in apps/game/.private-assets/.");
      }
      return { define: { __EGYPTIAN_GAMEPLAY_FILES__: JSON.stringify(available) } };
    },
    async generateBundle() {
      if (!bundleModels) return;
      for (const file of EGYPTIAN_GAMEPLAY_FILES) {
        const source = await readFile(sourcePath(file));
        if (source.length < 20 || source.toString("ascii", 0, 4) !== "glTF") {
          throw new Error(`Invalid Egyptian NPC GLB: ${file}`);
        }
        this.emitFile({ type: "asset", fileName: `${RESIDENCE_ASSET_ROOT}${file}`, source });
      }
    },
  };
}
