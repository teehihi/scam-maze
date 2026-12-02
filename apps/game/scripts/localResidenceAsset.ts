import { createReadStream, existsSync, statSync } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";
import { EGYPTIAN_GAMEPLAY_FILES } from "../src/features/citymap/cityEgyptianAssets.ts";

export const RESIDENCE_ASSET_ROOT = "assets/saigon/residences/";
const PRIVATE_ASSETS = new Map<string, string>([
  ...EGYPTIAN_GAMEPLAY_FILES.map(file => [file, file] as const),
  ["sx-b40-local.glb", "sx-b40-local.glb"],
  ["suite-sony-oled.private.glb", "suite-sony-oled.glb"],
  ["suite-loft-table.private.glb", "suite-loft-table.glb"],
  ["humano-shopping-woman.glb", "humano-shopping-woman.glb"],
  ["humano-shopping-man.glb", "humano-shopping-man.glb"],
  ["humano-arab-man.glb", "humano-arab-man.glb"],
  ["egyptian-pedestrian-rigged.glb", "egyptian-pedestrian-rigged.glb"],
  ["humano-walk-w5.glb", "humano-walk-w5.glb"],
  ["humano-walk-w3.glb", "humano-walk-w3.glb"],
  ["humano-talk-st3.glb", "humano-talk-st3.glb"],
  ["humano-listen-sl3.glb", "humano-listen-sl3.glb"],
]);

export function localResidenceAsset(): Plugin {
  return {
    name: "scammaze-local-residence-asset",
    apply: "serve",
    config: config => ({
      server: { fs: { deny: [
        // Vite replaces this list rather than extending its own defaults.
        ...(config.server?.fs?.deny ?? [
          ".env", ".env.*", "*.{crt,pem,key,p12,pfx,cer,der}", ".npmrc", ".yarnrc.yml", "**/.git/**",
        ]),
        "**/.private-assets/**",
      ] } },
    }),
    configureServer(server) {
      const urlRoot = server.config.base + RESIDENCE_ASSET_ROOT;
      // Keep the private file outside public/ so ordinary builds cannot package it.
      server.middlewares.use((req, res, next) => {
        const url = req.url?.split("?")[0];
        if (!url?.startsWith(urlRoot) || (req.method !== "GET" && req.method !== "HEAD")) return next();
        const filename = PRIVATE_ASSETS.get(url.slice(urlRoot.length));
        if (!filename) return next();
        const asset = path.join(server.config.root, ".private-assets", filename);
        if (!/^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(req.headers.host ?? "") ||
            !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "") ||
            !existsSync(asset)) {
          res.statusCode = 404;
          res.end();
          return;
        }
        res.setHeader("Content-Type", "model/gltf-binary");
        res.setHeader("Content-Length", statSync(asset).size);
        res.setHeader("Cache-Control", "private, max-age=300");
        if (req.method === "HEAD") return res.end();
        const stream = createReadStream(asset);
        stream.on("error", error => res.destroy(error));
        stream.pipe(res);
      });
    },
  };
}
