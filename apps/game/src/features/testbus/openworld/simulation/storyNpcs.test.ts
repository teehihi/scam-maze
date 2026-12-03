import * as T from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OPEN_WORLD_STORY_NPCS, STORY_NPC_MAP } from "../../../../game/narrative/chapter1/storyCast";
import { createStoryNpcDirector } from "./storyNpcs";

vi.mock("./streetClips", () => ({
  streetClips: async (_key: string, _rest: T.Object3D, own: T.AnimationClip[]) => ({ idle: own[0] }),
}));
vi.mock("./scene-kit", async (importOriginal) => ({
  ...await importOriginal<typeof import("./scene-kit")>(),
  contactMaterial: () => new T.MeshBasicMaterial(),
}));

afterEach(() => vi.restoreAllMocks());

describe("story NPC proximity greetings and opening", () => {
  it("greets once per on-foot visit, never repeats through an explicit conversation", async () => {
    vi.spyOn(GLTFLoader.prototype, "loadAsync").mockImplementation(async () => {
      const scene = new T.Group();
      scene.add(new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial()));
      return { scene, animations: [] } as unknown as GLTF;
    });
    const loaded = vi.fn();
    const director = createStoryNpcDirector(loaded);
    try {
      await waitFor(() => expect(loaded).toHaveBeenCalledTimes(OPEN_WORLD_STORY_NPCS.length));
      director.setContext({ flags: { interviewStarted: true } });
      const anchor = STORY_NPC_MAP.interviewee_q5.worldAnchor!;
      const nearby = new T.Vector3(anchor.x + 1, anchor.y, anchor.z);
      const away = new T.Vector3(anchor.x, anchor.y, anchor.z - 30);
      director.setPlayerOnFoot(false);
      director.update(.1, 10, nearby, 0);
      expect(director.getAmbientBark()).toBeNull();
      director.setPlayerOnFoot(true);
      director.update(.1, 11, nearby, 0);
      expect(director.getAmbientBark()?.npcId).toBe("interviewee_q5");
      const opening = director.beginDialogue("interviewee_q5");
      expect(opening.currentText).toEqual(opening.turn.lines[0]);
      expect(opening.currentVoiceId).toBe("m02.coba.interview.opening");
      expect(director.getAmbientBark()).toBeNull();
      director.closeDialogue();
      director.update(.1, 41, nearby, 0);
      expect(director.getAmbientBark()).toBeNull();
      director.update(.1, 42, away, 0);
      director.update(.1, 43, nearby, 0);
      expect(director.getAmbientBark()?.npcId).toBe("interviewee_q5");
    } finally {
      director.dispose();
    }
  });

  it("holds Cô Ba's current pose and dialogue throughout a settings pause", async () => {
    vi.spyOn(GLTFLoader.prototype, "loadAsync").mockImplementation(async () => {
      const scene = new T.Group();
      const spine = new T.Bone();
      spine.name = "spine_03";
      scene.add(spine, new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial()));
      const track = new T.QuaternionKeyframeTrack("spine_03.quaternion", [0, 1], [0, 0, 0, 1, 0, 0, 0, 1]);
      return { scene, animations: [new T.AnimationClip("idle", 1, [track])] } as unknown as GLTF;
    });
    const loaded = vi.fn();
    const director = createStoryNpcDirector(loaded);
    try {
      await waitFor(() => expect(loaded).toHaveBeenCalledTimes(OPEN_WORLD_STORY_NPCS.length));
      director.setContext({ flags: { interviewStarted: true } });
      const root = director.group.getObjectByName("StoryNPC_interviewee_q5")!;
      expect(root.getObjectByName("Prop_clipboard")).toBeUndefined();
      const spine = root.getObjectByName("spine_03")!;
      const point = root.position.clone().add(new T.Vector3(1, 1.62, .4));
      director.update(.016, 20, point, 0);
      const line = director.beginDialogue("interviewee_q5");
      director.update(.016, 20.016, point, 0);
      const frozen = spine.quaternion.toArray();

      for (let frame = 0; frame < 120; frame++) director.update(0, 20.016, point, 0);
      expect(spine.quaternion.toArray()).toEqual(frozen);
      expect(director.getActiveDialogue()?.lineKey).toBe(line.lineKey);
      director.update(.016, 20.032, point, 0);
      expect(spine.quaternion.toArray()).not.toEqual(frozen);
    } finally {
      director.dispose();
    }
  });
});
