import { describe, expect, it } from "vitest";
import { i18n, resources } from "./index";
import { loadPreviewWorldLocales, PREVIEW_WORLD_AREAS } from "./previewWorldLocales";

describe("preview world dictionaries", () => {
  it("registers only the requested world, keeps the story locale, and supports fallback", async () => {
    for (const area of PREVIEW_WORLD_AREAS) {
      expect(i18n.getResource("en", "worlds", area)).toBeUndefined();
      expect(i18n.getResource("vi", "worlds", area)).toBeUndefined();
    }

    const story = i18n.getResource("vi", "chapter1", "ueh");
    expect(story).toBeDefined();
    await loadPreviewWorldLocales("hue");
    await loadPreviewWorldLocales("hue");

    expect(i18n.getResource("en", "worlds", "hue")).toBeDefined();
    expect(i18n.getResource("vi", "worlds", "hue")).toBeDefined();
    for (const area of ["ueh", "mientay", "testmove"]) {
      expect(i18n.getResource("en", "worlds", area)).toBeUndefined();
      expect(i18n.getResource("vi", "worlds", area)).toBeUndefined();
    }
    expect(i18n.getResource("vi", "chapter1", "ueh")).toBe(story);
    expect(i18n.getResource("vi", "worlds", "khupho")).toBeDefined();
    expect(resources.en.worlds).not.toHaveProperty("hue");
    expect(resources.vi.worlds).not.toHaveProperty("hue");

    // A missing key in the selected locale still finds the bundled English map dictionary.
    const viHue = i18n.getResource("vi", "worlds", "hue");
    const enHue = i18n.getResource("en", "worlds", "hue");
    const key = "hue.controls.toggle";
    const english = enHue.controls.toggle;
    const vietnamese = viHue.controls.toggle;
    delete viHue.controls.toggle;
    try {
      expect(i18n.t(key, { ns: "worlds", lng: "vi" })).toBe(english);
    } finally {
      viHue.controls.toggle = vietnamese;
    }
  });
});
