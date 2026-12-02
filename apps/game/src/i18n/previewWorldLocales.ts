import { i18n } from "./index";

export const PREVIEW_WORLD_AREAS = ["hue", "ueh", "mientay", "testmove"] as const;
export type PreviewWorldArea = (typeof PREVIEW_WORLD_AREAS)[number];

type Bundle = { default: Record<string, object> };
const loaders: Record<PreviewWorldArea, () => Promise<[Bundle, Bundle]>> = {
  hue: () => Promise.all([import("./locales/en/worlds/hue"), import("./locales/vi/worlds/hue")]),
  ueh: () => Promise.all([import("./locales/en/worlds/ueh"), import("./locales/vi/worlds/ueh")]),
  mientay: () => Promise.all([import("./locales/en/worlds/mientay"), import("./locales/vi/worlds/mientay")]),
  testmove: () => Promise.all([import("./locales/en/worlds/testmove"), import("./locales/vi/worlds/testmove")]),
};

/** Register both languages before the world mounts, preserving English fallback and instant language switching. */
export async function loadPreviewWorldLocales(area: PreviewWorldArea): Promise<void> {
  if (i18n.getResource("en", "worlds", area) && i18n.getResource("vi", "worlds", area)) return;
  const [en, vi] = await loaders[area]();
  i18n.addResourceBundle("en", "worlds", en.default);
  i18n.addResourceBundle("vi", "worlds", vi.default);
}
