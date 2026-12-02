import { afterEach, describe, expect, it, vi } from "vitest";
import { AnimationClip, Bone, BoxGeometry, Group, MeshBasicMaterial, QuaternionKeyframeTrack, Skeleton, SkinnedMesh } from "three";
import type { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { browserFrameWork } from "../../game/world/streaming/frameWorkQueue";
import { EGYPTIAN_GAMEPLAY_FILES as files } from "./cityEgyptianAssets";
import { CityEgyptianGameplay, configuredEgyptianGameplayFiles, makeEgyptianGameplaySlots } from "./cityEgyptianGameplay";

function gltf() {
  const scene = new Group();
  const joint = new Bone();
  joint.name = "Pelvis";
  const skin = new SkinnedMesh(new BoxGeometry(), new MeshBasicMaterial());
  skin.add(joint);
  skin.bind(new Skeleton([joint]));
  scene.add(skin);
  const track = new QuaternionKeyframeTrack("Pelvis.quaternion", [0, 1], [0, 0, 0, 1, 0, 0, 0, 1]);
  return { scene, animations: [new AnimationClip("EgyptianIdle", 1, [track]), new AnimationClip("EgyptianWalk", 1, [track])] };
}

function useFrameQueue() {
  const tasks: Array<() => void> = [];
  vi.spyOn(browserFrameWork, "enqueue").mockImplementation((lane, run) => {
    expect(lane).toBe("ambient");
    tasks.push(run);
    return () => {
      const index = tasks.indexOf(run);
      if (index >= 0) tasks.splice(index, 1);
    };
  });
  return tasks;
}

const settle = async () => { await Promise.resolve(); await Promise.resolve(); };

afterEach(() => vi.restoreAllMocks());

describe("Egyptian residents in normal gameplay", () => {
  it("uses only packaged variants, never exposes private dev assets on network hosts", () => {
    expect(configuredEgyptianGameplayFiles(false, "scammaze.example", [])).toEqual([]);
    expect(configuredEgyptianGameplayFiles(false, "scammaze.example", files)).toEqual(files);
    expect(configuredEgyptianGameplayFiles(true, "127.0.0.1", files)).toEqual(files);
    expect(configuredEgyptianGameplayFiles(true, "scammaze.example", files)).toEqual([]);
  });

  it("assigns all three styles to distinct existing walkers, without consuming story/vendor slots", () => {
    const walkers = Array.from({ length: 24 }, (_, i) => ({ id: `w-${i}`, activity: "walking", seed: i }));
    const spawns = [{ id: "vendor", activity: "vendor", seed: 0 }, ...walkers];
    const assignment = makeEgyptianGameplaySlots(spawns, files);
    expect([...assignment.entries()]).toEqual([["w-0", files[0]], ["w-8", files[1]], ["w-16", files[2]]]);
    expect(makeEgyptianGameplaySlots(spawns, [])).toEqual(new Map());
    expect(spawns).toHaveLength(25);
  });

  it("loads near variants only, one at a time; shares a template and falls back on failure", async () => {
    const tasks = useFrameQueue();
    const first = gltf();
    const load = vi.fn().mockResolvedValueOnce(first).mockRejectedValueOnce(new Error("missing"));
    const crowd = new CityEgyptianGameplay({ loadAsync: load } as unknown as GLTFLoader, new Map([
      ["A", files[0]], ["B", files[1]], ["C", files[0]], ["D", files[2]],
    ]));
    expect(load).not.toHaveBeenCalled();
    expect(crowd.forResident("stock")).toBeUndefined();
    expect(tasks).toHaveLength(0);
    expect(crowd.forResident("A")).toBeUndefined();
    expect(crowd.forResident("B")).toBeUndefined();
    expect(tasks).toHaveLength(1);
    tasks.shift()!();
    expect(load).toHaveBeenCalledTimes(1);
    await settle();
    expect(crowd.forResident("A")?.scene).toBe(first.scene);
    expect(crowd.forResident("C")).toBe(crowd.forResident("A"));
    tasks.shift()!();
    await settle();
    expect(crowd.forResident("B")).toBeUndefined();
    expect(tasks).toHaveLength(0);
    expect(load).toHaveBeenCalledTimes(2);
    crowd.dispose();
    expect(crowd.forResident("D")).toBeUndefined();
  });

  it("disposes an in-flight result after leaving the district", async () => {
    const tasks = useFrameQueue();
    const sample = gltf();
    const geometryDisposal = vi.spyOn((sample.scene.children[0] as SkinnedMesh).geometry, "dispose");
    const load = vi.fn().mockResolvedValue(sample);
    const crowd = new CityEgyptianGameplay({ loadAsync: load } as unknown as GLTFLoader, new Map([["A", files[0]]]));
    crowd.forResident("A");
    tasks.shift()!();
    crowd.dispose();
    await settle();
    expect(geometryDisposal).toHaveBeenCalledOnce();
    expect(crowd.forResident("A")).toBeUndefined();
  });
});
