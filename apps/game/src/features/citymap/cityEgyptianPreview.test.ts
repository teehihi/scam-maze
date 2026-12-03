import { describe, expect, it, vi } from "vitest";
import { AnimationClip, Bone, BoxGeometry, Group, MeshBasicMaterial, QuaternionKeyframeTrack, Skeleton, SkinnedMesh } from "three";
import type { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { browserFrameWork } from "../../game/world/streaming/frameWorkQueue";
import { allowEgyptianPreview, CityEgyptianPreview, egyptianTemplate, egyptianWalkingSlot } from "./cityEgyptianPreview";

function sampleTemplate() {
  const scene = new Group();
  const bone = new Bone();
  bone.name = "Pelvis";
  const actor = new SkinnedMesh(new BoxGeometry(), new MeshBasicMaterial());
  actor.add(bone);
  actor.bind(new Skeleton([bone]));
  scene.add(actor);
  const track = new QuaternionKeyframeTrack("Pelvis.quaternion", [0, 1], [0, 0, 0, 1, 0, 0, 0, 1]);
  return { scene, animations: [new AnimationClip("EgyptianIdle", 1, [track]), new AnimationClip("EgyptianWalk", 1, [track])] };
}

describe("private Egyptian pedestrian visual preview", () => {
  const local = { hostname: "localhost", pathname: "/saigon", search: "?egyptianNpc=1" };
  it("requires the exact opt-in route on a loopback development server", () => {
    expect(allowEgyptianPreview(true, local)).toBe(true);
    expect(allowEgyptianPreview(false, local)).toBe(false);
    expect(allowEgyptianPreview(true, { ...local, pathname: "/chapter1" })).toBe(false);
    expect(allowEgyptianPreview(true, { ...local, hostname: "scammaze.example" })).toBe(false);
    expect(allowEgyptianPreview(true, { ...local, search: "?egyptianNpc=0" })).toBe(false);
    expect(allowEgyptianPreview(true, { ...local, search: "" })).toBe(false);
  });

  it("picks one existing walker rather than taking a static Humano slot", () => {
    expect(egyptianWalkingSlot([{ id: "vendor", activity: "vendor" }])).toBeUndefined();
    expect(egyptianWalkingSlot([{ id: "vendor", activity: "vendor" },
      { id: "first", activity: "walking" }, { id: "second", activity: "walking" }])).toBe("first");
  });

  it("does not use a static or partially animated model for locomotion", () => {
    const { scene, animations } = sampleTemplate();
    expect(egyptianTemplate(new Group(), animations)).toBeNull();
    expect(egyptianTemplate(scene, [animations[0]])).toBeNull();
    expect(egyptianTemplate(scene, animations)?.walk.name).toBe("EgyptianWalk");
  });

  it("leaves the normal resident visible until ready and assigns no other walker", async () => {
    const sample = sampleTemplate();
    const loadAsync = vi.fn().mockResolvedValue(sample);
    const cancel = vi.fn();
    let run: (() => void) | undefined;
    vi.spyOn(browserFrameWork, "enqueue").mockImplementation((_lane, task) => {
      run = task;
      return cancel;
    });
    const preview = new CityEgyptianPreview({ loadAsync } as unknown as GLTFLoader);
    try {
      preview.assign([{ id: "one", activity: "walking" }]);
      preview.assign([{ id: "two", activity: "walking" }]);
      expect(preview.forResident("one")).toBeUndefined();
      run?.();
      await Promise.resolve();
      expect(preview.forResident("one")?.scene).toBe(sample.scene);
      expect(preview.forResident("two")).toBeUndefined();
      expect(loadAsync).toHaveBeenCalledTimes(1);
    } finally {
      preview.dispose();
      vi.restoreAllMocks();
    }
  });

  it("cancels queued loading when the city is disposed", () => {
    const cancel = vi.fn();
    vi.spyOn(browserFrameWork, "enqueue").mockReturnValue(cancel);
    const loadAsync = vi.fn();
    const preview = new CityEgyptianPreview({ loadAsync } as unknown as GLTFLoader);
    try {
      preview.assign([{ id: "one", activity: "walking" }]);
      preview.dispose();
      expect(cancel).toHaveBeenCalledOnce();
      expect(loadAsync).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
    }
  });
});
