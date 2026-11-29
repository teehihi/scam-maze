// @vitest-environment node

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as THREE from "three";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { describe, expect, it } from "vitest";
import { cityScooterSeat, cityScooterWheels, cloneCityScooter, selectCityScooter, type CityScooterTemplate } from "./cityScooters";

function makeTemplate(name: CityScooterTemplate["name"]): CityScooterTemplate {
  const chassis = new THREE.Group();
  for (const [id, z] of [["Wheel_Front", 0.7], ["Wheel_Rear", -0.6]] as const) {
    const wheel = new THREE.Group();
    wheel.name = id;
    wheel.position.set(0, 0.25, z);
    const draw = new THREE.Object3D();
    draw.name = id + "_draw";
    wheel.add(draw);
    chassis.add(wheel);
  }
  return { name, chassis };
}

describe("Saigon scooter traffic models", () => {
  it("replaces a capped share of existing motorcycles and alternates models", () => {
    const templates = [makeTemplate("vario"), makeTemplate("vision")];
    const selected = Array.from({ length: 20 }, (_, i) => selectCityScooter(templates, i)?.name ?? null);
    expect(selected.filter(Boolean)).toEqual(["vario", "vision", "vario", "vision", "vario"]);
    expect(selected.map((name, i) => name ? i : null).filter(i => i !== null)).toEqual([0, 4, 8, 12, 16]);
    expect(selectCityScooter(templates.slice(1), 4)?.name).toBe("vision");
    expect(selectCityScooter([], 0)).toBeUndefined();
  });

  it("separates each instance's mutable front and rear axles from the shared source", () => {
    const template = makeTemplate("vario");
    const a = cloneCityScooter(template);
    const b = cloneCityScooter(template);
    expect(a.wheels.map(w => w.name)).toEqual(["Wheel_Front", "Wheel_Rear"]);
    a.wheels[0].rotation.set(2.8, 0.4, 0, "YXZ");
    expect(a.wheels[0].rotation.order).toBe("YXZ");
    expect(a.wheels[0].position.z).toBeGreaterThan(a.wheels[1].position.z);
    expect(b.wheels[0].rotation.x).toBeCloseTo(0);
    expect(cityScooterWheels(template.chassis)[0].rotation.y).toBe(0);
    template.chassis.getObjectByName("Wheel_Rear")!.removeFromParent();
    expect(cityScooterWheels(template.chassis)).toEqual([]);
  });

  it("keeps the Vision's baked front forks off the rolling wheel", async () => {
    const file = resolve(__dirname, "../../../public/assets/saigon/scooters/vision.glb");
    await MeshoptDecoder.ready;
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
    const doc = await io.read(file);
    const root = doc.getRoot();
    const front = root.listNodes().find(node => node.getName() === "Wheel_Front")!;
    const draw = front.listChildren()[0];
    const pos = draw.getMesh()!.listPrimitives()[0].getAttribute("POSITION")!;
    const matrix = new THREE.Matrix4().fromArray(draw.getMatrix());
    const vertex = new THREE.Vector3();
    let maxRadius = 0;
    for (let i = 0; i < pos.getCount(); i++) {
      vertex.set(...pos.getElement(i, [0, 0, 0]) as [number, number, number]).applyMatrix4(matrix);
      maxRadius = Math.max(maxRadius, Math.hypot(vertex.y, vertex.z));
    }
    expect(maxRadius).toBeGreaterThan(0.225);
    expect(maxRadius).toBeLessThan(0.258);
  });

  it.each(["vario", "vision"] as const)("keeps the %s authored parts and contact landmarks in scale", (name) => {
    const file = readFileSync(resolve(__dirname, "../../../public/assets/saigon/scooters", name + ".glb"));
    expect(file.toString("ascii", 0, 4)).toBe("glTF");
    expect(file.readUInt32LE(8)).toBe(file.length);
    expect(file.length).toBeLessThan(350_000);
    const model = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString("utf8"));
    expect(model.extensionsRequired).toEqual(expect.arrayContaining(["EXT_meshopt_compression", "EXT_texture_webp"]));
    const d = (nodeName: string): number[] => model.nodes.find((node: { name: string }) => node.name === nodeName).translation;
    const front = d("Wheel_Front");
    const rear = d("Wheel_Rear");
    expect(front[2] - rear[2]).toBeGreaterThan(1.2);
    expect(front[1]).toBeGreaterThan(0.20);
    expect(rear[1]).toBeGreaterThan(0.20);
    expect(model.meshes).toHaveLength(3);
    expect(model.images).toHaveLength(3);
    expect(model.materials).toHaveLength(1);
    const seat = cityScooterSeat(name);
    expect(rear[2]).toBeLessThan(seat.seatSurface.z);
    expect(seat.handL.z).toBeGreaterThan(seat.seatSurface.z);
    expect(seat.handL.z).toBeLessThan(front[2]);
    expect(seat.handL.x).toBeCloseTo(-seat.handR.x);
    expect(seat.footR.y).toBeLessThan(seat.seatSurface.y);
  });
});
