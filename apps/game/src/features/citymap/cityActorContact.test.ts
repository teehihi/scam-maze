import * as T from "three";
import { describe, expect, it } from "vitest";
import { cityActorContactShadows } from "./cityActorContact";
import { fuelBayRect, PECHONIMEX_CUSTOMERS, PECHONIMEX_FUEL_BAYS } from "./cityPechonimexFuel";

describe("Saigon actors' ground contacts", () => {
  it("moves and rotates the dog's contact with its live pose without entering the cached sun depth map", () => {
    const pool = cityActorContactShadows();
    const dog = new T.Group();
    const mesh = new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial());
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    dog.add(mesh);
    const patch = pool.attach(dog, .7, 1.3, -.035);
    expect(mesh.castShadow).toBe(false);
    expect(mesh.receiveShadow).toBe(true);
    expect(patch.castShadow).toBe(false);
    expect(patch.material.depthWrite).toBe(false);
    dog.position.set(192, .177, -87);
    dog.rotation.y = Math.PI / 2;
    expect(patch.getWorldPosition(new T.Vector3()).distanceTo(new T.Vector3(191.965, .171, -87))).toBeLessThan(1e-8);
    dog.position.set(193.5, .012, -86);
    dog.rotation.y = 0;
    expect(patch.getWorldPosition(new T.Vector3()).distanceTo(new T.Vector3(193.5, .006, -86.035))).toBeLessThan(1e-8);
    pool.dispose();
    mesh.geometry.dispose();
    mesh.material.dispose();
  });
});

describe("Pechonimex customers waiting beside parked vehicles", () => {
  it("keeps both standing spots and their shoulder clearance out of either bay or pump island", () => {
    const bayRects = Object.values(PECHONIMEX_FUEL_BAYS).map(fuelBayRect);
    const islandRects = [-3.72, 3.72].map(x => ({ x0:x-1.04,x1:x+1.04,z0:-3.44,z1:1.14 }));
    for (const customer of Object.values(PECHONIMEX_CUSTOMERS)) {
      for (const rect of [...bayRects, ...islandRects]) {
        expect(customer.x+.26 <= rect.x0 || customer.x-.26 >= rect.x1 ||
          customer.z+.26 <= rect.z0 || customer.z-.26 >= rect.z1).toBe(true);
      }
      expect(Math.hypot(customer.targetX-customer.x, customer.targetZ-customer.z)).toBeGreaterThan(.5);
    }
  });
});
