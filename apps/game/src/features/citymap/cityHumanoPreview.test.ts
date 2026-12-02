import { AnimationClip, Group, NumberKeyframeTrack, SkinnedMesh } from "three";
import { describe, expect, it } from "vitest";
import { allowHumanoPreview, canUseHumanoRole, humanoGameplayEnabled, humanoGameplaySlots, humanoMotionSlots, humanoPreviewMode, humanoStaticSlots, resolveHumanoTemplate } from "./cityHumanoPreview";

describe("private Humano model previews", () => {
  it("stays off by default, in production, and on remote hosts", () => {
    expect(allowHumanoPreview(false, "localhost", "?humano=1")).toBe(false);
    expect(allowHumanoPreview(true, "scammaze.vercel.app", "?humano=1")).toBe(false);
    expect(allowHumanoPreview(true, "localhost", "")).toBe(false);
    expect(allowHumanoPreview(true, "127.0.0.1", "?humano=1")).toBe(true);
  });

  it("assigns three independent scans to stationary slots only", () => {
    const spawns = ["walking", "vendor", "talking", "vendor", "queue", "vendor", "vendor"]
      .map((activity, index) => ({ id: String(index), activity }));
    const slots = humanoStaticSlots(spawns);
    expect([...slots.keys()]).toEqual(["1", "3", "5"]);
    expect(new Set(slots.values()).size).toBe(3);
  });
});

describe("Humano motion slots", () => {
  it("assigns up to two nearby walkers plus one reciprocal conversation pair without adding agents", () => {
    const slots = humanoMotionSlots([
      { id: "stationary", activity: "vendor" },
      { id: "far", activity: "walking", x: 20, z: 20 },
      { id: "orphan", activity: "talking", partnerId: "far" },
      { id: "near", activity: "walking", x: 1, z: 0 },
      { id: "speaker", activity: "talking", partnerId: "listener", x: 0, z: 0 },
      { id: "listener", activity: "talking", partnerId: "speaker", x: 0, z: 1 },
    ]);
    expect([...slots].map(([id, slot]) => [id, slot.role])).toEqual([
      ["near", "walk"], ["far", "walk"], ["speaker", "talk"], ["listener", "listen"],
    ]);
    expect(humanoPreviewMode(false, "localhost", "?humano=motion")).toBeNull();
    expect(humanoPreviewMode(true, "192.168.1.2", "?humano=motion")).toBeNull();
    expect(humanoPreviewMode(true, "localhost", "?humano=motion")).toBe("motion");
  });

  it("keeps dialogue and walking clips off running and returning residents when inappropriate", () => {
    expect(canUseHumanoRole("talk", false, false)).toBe(true);
    expect(canUseHumanoRole("listen", true, false)).toBe(false);
    expect(canUseHumanoRole("walk", true, false)).toBe(true);
    expect(canUseHumanoRole("walk", true, true)).toBe(false);
    expect(canUseHumanoRole("static", true, true)).toBe(false);
  });

  it("rejects posed assets in motion slots, and derives a hold pose on the asset's own skeleton", () => {
    const scene = new Group();
    const moving = new AnimationClip("vendor scene", 1, [
      new NumberKeyframeTrack("Stand.position[x]", [0, 1], [2, 4]),
    ]);
    expect(resolveHumanoTemplate(scene, [moving], "talk")).toBeNull();
    scene.add(new SkinnedMesh());
    expect(resolveHumanoTemplate(scene, [], "walk")).toBeNull();
    expect(resolveHumanoTemplate(scene, [moving, moving], "walk")).toBeNull();
    const walk = resolveHumanoTemplate(scene, [moving], "walk");
    expect(walk?.walk).toBe(moving);
    expect(walk?.talk).toBeUndefined();
    expect(walk?.idle?.tracks[0].values[0]).toBeCloseTo(2.56);
    const talk = resolveHumanoTemplate(scene, [moving], "listen");
    expect(talk?.walk).toBeUndefined();
    expect(talk?.talk).toBe(moving);
    expect(talk?.idle?.tracks[0].values[0]).toBe(2);
  });
});

describe("asset-equipped main game", () => {
  it("loads release models on production without a debug query, and only on loopback in dev", () => {
    expect(humanoGameplayEnabled(false, "play.example", true)).toBe(true);
    expect(humanoGameplayEnabled(false, "play.example", false)).toBe(false);
    expect(humanoGameplayEnabled(true, "play.example", true)).toBe(false);
    expect(humanoGameplayEnabled(true, "localhost", true)).toBe(true);
  });

  it("assigns every Humano model once, only to appropriate existing slots", () => {
    const spawns = [
      ...["a", "b", "c"].map(id => ({ id, activity: "vendor" })),
      { id: "walk-0", activity: "walking" },
      { id: "walk-1", activity: "walking" },
      { id: "talk-0", activity: "talking", partnerId: "talk-1" },
      { id: "talk-1", activity: "talking", partnerId: "talk-0" },
      { id: "stock", activity: "walking" },
    ];
    const slots = humanoGameplaySlots(spawns);
    expect(slots.size).toBe(7);
    expect(new Set([...slots.values()].map(slot => slot.file)).size).toBe(7);
    expect([...slots].filter(([, slot]) => slot.role === "static").map(([id]) => id)).toEqual(["a", "b", "c"]);
    expect(slots.has("stock")).toBe(false);
  });
});
