import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import { gameAssetCache } from "./scripts/gameAssetCache.ts";
import { hoaHungAssetBuild } from "./scripts/hoaHungAssetBuild.ts";
import { localHoaHungAsset } from "./scripts/localHoaHungAsset.ts";
import { localResidenceAsset } from "./scripts/localResidenceAsset.ts";
import { npcAssetBuild } from "./scripts/npcAssetBuild.ts";

/** Hosts a development preview may be served under. See `server.allowedHosts` above. */
function allowedHosts(): { allowedHosts?: string[] } {
  const hosts = process.env.DEV_ALLOWED_HOSTS?.split(",")
    .map((host) => host.trim())
    .filter((host) => host !== "");
  return hosts === undefined || hosts.length === 0 ? {} : { allowedHosts: hosts };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), gameAssetCache(), localResidenceAsset(), localHoaHungAsset(),
    hoaHungAssetBuild(import.meta.dirname, process.env.SCAMMAZE_HOA_HUNG_BUILD === "1"),
    npcAssetBuild(import.meta.dirname, process.env.SCAMMAZE_NPC_ASSET_DIR, process.env.SCAMMAZE_PRIVATE_NPC_BUILD === "1")],
  resolve: {
    alias: {
      "@scammaze/shared-types": path.resolve(import.meta.dirname, "../../packages/shared-types/src"),
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  server: {
    port: 5174,
    // Vite 8 rejects any Host header it does not know. A tunnel or a hosted preview sets its own
    // host here, comma-separated (`DEV_ALLOWED_HOSTS=".e2b.app,play.example.test"`); a leading dot
    // allows the subdomains. Unset, Vite's default (localhost and IP addresses) applies.
    ...allowedHosts(),
  },
  build: {
    chunkSizeWarningLimit: 1500,
  },
});
