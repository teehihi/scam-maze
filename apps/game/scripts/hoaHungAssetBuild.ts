import { createHash } from "node:crypto";
import { lstatSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";
import { HOA_HUNG_PACK_FILES } from "../src/features/citymap/cityMetroQuixelPack.ts";

export function hoaHungAssetBuild(gameRoot: string, releaseEnabled: boolean): Plugin {
  const directory = path.join(gameRoot, ".private-assets", "hoa-hung");
  let pack: Array<{ file: string; data: Buffer }> = [];
  let runtimePath = "";
  return {
    name: "scammaze-hoa-hung-gameplay-assets",
    config(_config, { command }) {
      const present = HOA_HUNG_PACK_FILES.every(file => {
        const stat = lstatSync(path.join(directory, file), { throwIfNoEntry: false });
        return stat?.isFile() && stat.size > 0;
      });
      if (command === "build" && releaseEnabled) {
        if (!present) throw new Error("Hòa Hưng release pack missing. Run prepare-hoa-hung-quixel.py first.");
        pack = HOA_HUNG_PACK_FILES.map(file => {
          const data = readFileSync(path.join(directory, file));
          const valid = file.endsWith(".glb")
            ? data.length >= 20 && data.toString("ascii", 0, 4) === "glTF" && data.readUInt32LE(8) === data.length
            : data.length >= 4 && data[0] === 0xff && data[1] === 0xd8;
          if (!valid) throw new Error(`Invalid Hòa Hưng runtime asset: ${file}`);
          return { file, data };
        });
        const hash = createHash("sha256");
        for (const {file, data} of pack) hash.update(file).update("\0").update(String(data.length)).update("\0").update(data);
        runtimePath = `assets/hoa-hung/${hash.digest("hex").slice(0, 16)}/`;
      }
      return { define: {
        __HOA_HUNG_RUNTIME_PATH__: JSON.stringify(runtimePath),
        __HOA_HUNG_LOCAL_READY__: command === "serve" && present,
      } };
    },
    generateBundle() {
      for (const {file, data} of pack) {
        this.emitFile({ type: "asset", fileName: runtimePath + file, source: data });
      }
    },
  };
}
