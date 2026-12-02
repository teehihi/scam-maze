import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";
import { EGYPTIAN_GAMEPLAY_FILES } from "../src/features/citymap/cityEgyptianAssets.ts";
import { HUMANO_GAMEPLAY_FILES } from "../src/features/citymap/cityHumanoAssets.ts";
import { RESIDENCE_ASSET_ROOT } from "./localResidenceAsset.ts";

const RELEASE_FILES = [...EGYPTIAN_GAMEPLAY_FILES, ...HUMANO_GAMEPLAY_FILES];

/** Advertise shipped runtime models and retain local-only overrides for older checkouts. */
export function npcAssetBuild(gameRoot: string, releaseDirectory: string | undefined, legacyPrivate: boolean): Plugin {
  const localDirectory = path.join(gameRoot, ".private-assets");
  const releaseSource = releaseDirectory ? path.resolve(gameRoot, releaseDirectory) : localDirectory;
  const publicDirectory = path.join(gameRoot, "public", RESIDENCE_ASSET_ROOT);
  const bundled = RELEASE_FILES.filter(file => existsSync(path.join(publicDirectory, file)));
  let files: readonly string[] = [];
  return {
    name: "scammaze-npc-gameplay-assets",
    config(_config, { command }) {
      files = command === "build" ? (releaseDirectory ? RELEASE_FILES : (legacyPrivate ? EGYPTIAN_GAMEPLAY_FILES : [])).filter(file => !bundled.includes(file)) : [];
      const absent = files.filter(file => !existsSync(path.join(releaseSource, file)));
      if (absent.length) throw new Error(`SCAMMAZE NPC release pack missing: ${absent.join(", ")}`);
      const available = [...bundled, ...(command === "serve"
        ? RELEASE_FILES.filter(file => !bundled.includes(file) && existsSync(path.join(localDirectory, file))) : files)];
      return { define: {
        __EGYPTIAN_GAMEPLAY_FILES__: JSON.stringify(EGYPTIAN_GAMEPLAY_FILES.filter(file => available.includes(file))),
        __HUMANO_GAMEPLAY__: JSON.stringify(HUMANO_GAMEPLAY_FILES.every(file => available.includes(file))),
      } };
    },
    async generateBundle() {
      for (const file of files) {
        const source = await readFile(path.join(releaseSource, file));
        if (source.length < 20 || source.toString("ascii", 0, 4) !== "glTF" || source.readUInt32LE(8) !== source.length) {
          throw new Error(`Invalid NPC GLB: ${file}`);
        }
        this.emitFile({ type: "asset", fileName: `${RESIDENCE_ASSET_ROOT}${file}`, source });
      }
    },
  };
}
