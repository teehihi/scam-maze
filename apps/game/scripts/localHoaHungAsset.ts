import { lstatSync, createReadStream } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";
import { HOA_HUNG_PACK_FILES, HOA_HUNG_QUIXEL_URL } from "../src/features/citymap/cityMetroQuixelPack.ts";

const files = new Set(HOA_HUNG_PACK_FILES);
const assetSize = (file: string): number => {
  const stat = lstatSync(file, { throwIfNoEntry: false });
  return stat?.isFile() ? stat.size : 0;
};

/** Opt-in, loopback-only intake. Never register this endpoint on vite build/preview. */
export function localHoaHungAsset(): Plugin {
  return {
    name: "scammaze-local-hoa-hung-asset",
    apply: "serve",
    configureServer(server) {
      const assets = path.join(server.config.root, ".private-assets", "hoa-hung");
      const prefix = server.config.base + HOA_HUNG_QUIXEL_URL;
      server.middlewares.use((req, res, next) => {
        const url = req.url?.split("?")[0];
        if (!url?.startsWith(prefix) || (req.method !== "GET" && req.method !== "HEAD")) return next();
        res.setHeader("Cache-Control", "private, no-store");
        const missing = () => { res.statusCode = 404; res.end(); };
        if (!/^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(req.headers.host ?? "") ||
            !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "")) return missing();
        const file = url.slice(prefix.length);
        if (file === "ready") {
          const ready = HOA_HUNG_PACK_FILES.every(name => assetSize(path.join(assets, name)) > 0);
          res.statusCode = ready ? 204 : 404;
          return res.end();
        }
        if (!files.has(file)) return missing();
        const filename = path.join(assets, file);
        const size = assetSize(filename);
        if (!size) return missing();
        res.setHeader("Content-Type", file.endsWith(".jpg") ? "image/jpeg" : "model/gltf-binary");
        res.setHeader("Content-Length", size);
        res.setHeader("X-Content-Type-Options", "nosniff");
        if (req.method === "HEAD") return res.end();
        const stream = createReadStream(filename);
        stream.on("error", error => res.destroy(error));
        res.on("close", () => stream.destroy());
        stream.pipe(res);
      });
    },
  };
}
