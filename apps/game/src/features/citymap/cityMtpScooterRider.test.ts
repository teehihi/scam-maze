// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { isCityMtpScooterSlot, mountCityMtpScooterRider, MTP_SCOOTER_RIDER } from "./cityMtpScooterRider";
import { cityScooterSeat, cloneCityScooter, selectCityScooter, type CityScooterTemplate } from "./cityScooters";

const model = readFileSync(resolve(__dirname, "../../../public/assets/saigon/scooters/mtp-rider.glb"));
const gltf = JSON.parse(model.toString("utf8", 20, 20 + model.readUInt32LE(12)));

function fixture() {
  const source = new THREE.Group();
  const make = (name: string, parent: THREE.Object3D, offset: [number, number, number]) => {
    const node = new THREE.Bone();
    node.name = name;
    node.position.set(...offset);
    parent.add(node);
    return node;
  };
  // Rebuild the bind transforms from the shipped GLB. The placeholder empty mesh
  // merely marks it as skinned; the pose assertions use the real joint hierarchy.
  const bones = new Map<number, THREE.Bone>();
  const add = (i: number, parent: THREE.Object3D) => {
    const n = gltf.nodes[i];
    const bone = make(n.name, parent, n.translation ?? [0, 0, 0]);
    bones.set(i, bone);
    (n.children ?? []).forEach((child: number) => add(child, bone));
  };
  add(gltf.skins[0].skeleton, source);
  source.updateMatrixWorld(true);
  const skin = new THREE.SkinnedMesh();
  skin.bind(new THREE.Skeleton(gltf.skins[0].joints.map((j: number) => bones.get(j)!)));
  source.add(skin);
  return source;
}

describe("Saigon MTP scooter rider", () => {
  it("ships a lightweight rig, not the unskinned T-pose scan", () => {
    expect(model.toString("ascii", 0, 4)).toBe("glTF");
    expect(model.length).toBeLessThan(665_000);
    expect(gltf.skins).toHaveLength(1);
    expect(gltf.skins[0].joints).toHaveLength(23);
    expect(gltf.images).toHaveLength(3);
    expect(gltf.nodes.some((n: { name?: string }) => /integrated.helmet/i.test(n.name ?? ""))).toBe(true);
  });

  it.each(["vario", "vision"] as const)("fits the actual MTP hip, hands and ankles to %s anchors", (name) => {
    const host = new THREE.Group(), seat = cityScooterSeat(name);
    const rider = mountCityMtpScooterRider(host, fixture(), seat);
    expect(rider?.name).toBe(MTP_SCOOTER_RIDER);
    const out = (n: string) => rider!.getObjectByName(n)!.getWorldPosition(new THREE.Vector3());
    expect(out("pelvis").distanceTo(seat.pelvis)).toBeLessThan(.05);
    for (const [side, grip, board] of [["l", seat.handL, seat.footL], ["r", seat.handR, seat.footR]] as const) {
      expect(out("hand_" + side).distanceTo(grip.clone().add(new THREE.Vector3(0, .028, -.055)))).toBeLessThan(.018);
      expect(out("foot_" + side).distanceTo(board.clone().add(new THREE.Vector3(0, .085, -.035)))).toBeLessThan(.018);
    }
    expect(mountCityMtpScooterRider(new THREE.Group(), new THREE.Group(), seat)).toBeNull();
  });

  it("uses named riders sparsely in the two intended scooter families and keeps regular fallbacks", () => {
    const types = ["vario", "vision"] as const;
    const templates: CityScooterTemplate[] = types.map(name => ({
      name, chassis: new THREE.Group(), mtpChassis: new THREE.Group(),
    }));
    templates.forEach(t => {
      const person = new THREE.Group();
      person.name = MTP_SCOOTER_RIDER;
      t.mtpChassis!.add(person);
    });
    for (const budget of [19, 118, 190]) {
      const mounts = Array.from({ length: budget }, (_, i) => isCityMtpScooterSlot(i, budget) ? selectCityScooter(templates, i)?.name : undefined);
      for (const type of types) {
        const count = mounts.filter(n => n === type).length;
        expect(count).toBeGreaterThanOrEqual(1);
        expect(count).toBeLessThanOrEqual(2);
      }
    }
    expect(cloneCityScooter(templates[0]).chassis.getObjectByName(MTP_SCOOTER_RIDER)).toBeUndefined();
    expect(cloneCityScooter(templates[0], true).chassis.getObjectByName(MTP_SCOOTER_RIDER)).toBeDefined();
    expect(cloneCityScooter({ name: "vision", chassis: new THREE.Group() }, true).chassis.getObjectByName(MTP_SCOOTER_RIDER)).toBeUndefined();
  });
});
