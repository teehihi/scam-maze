import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildGameAssetRevisions } from "../../../scripts/gameAssetCache";

describe("shipped on-demand asset cache", () => {
  it("reserves repeat-entry assets without admitting the parked routes or catalog", async () => {
    const { entries, streetBytes, frontDoorBytes } = await buildGameAssetRevisions(resolve("public"));
    expect(entries).toHaveProperty(["assets/3d/optimized/MenuBG.optimized.glb"], expect.stringMatching(/^[0-9a-f]{24}$/));
    expect(entries).toHaveProperty(["assets/audio/menu_music.mp3"]);
    expect(entries).toHaveProperty(["assets/ui/menu/menu-street.webp"]);
    expect(entries).toHaveProperty(["assets/ui/menu/menu-cart.webp"]);
    expect(entries).toHaveProperty(["audio/ringtone.ogg"]);
    expect(entries).toHaveProperty(["audio/ringtone.mp3"]);
    expect(entries).toHaveProperty(["assets/3d/characters/first_person_animations.glb"]);
    expect(entries).toHaveProperty(["assets/testbus/ow/images/survey/map.webp"]);
    expect(Object.keys(entries).some(key => /(?:^|\/)(hue|mientay|ueh|dev|buildings)(?:\/|$)/i.test(key))).toBe(false);
    expect(streetBytes).toBeLessThanOrEqual(100 * 1024 * 1024);
    expect(frontDoorBytes).toBeLessThanOrEqual(48 * 1024 * 1024);
  });
});
