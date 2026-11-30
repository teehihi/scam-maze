import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { mountPlazaBenches, plazaBenchPoint, plazaBenchSolids, residencePlazaSeatAt, RESIDENCE_PLAZA_BENCHES } from "./cityResidencePlazaBenches";
import { RESIDENCE_PLAZA_BRANCHES, RESIDENCE_PLAZA_TREES, residencePlazaTriangles, type PlazaPoint } from "./cityResidencePlazaPlan";

const pavement = residencePlazaTriangles().map(points => new THREE.Triangle(...points.map(([x, z]) => new THREE.Vector3(x, 0, z)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3]));
const paved = ([x, z]: PlazaPoint) => pavement.some(t => t.containsPoint(new THREE.Vector3(x, 0, z)));
const distance = (x: number, z: number, r: ReturnType<typeof plazaBenchSolids>[number]) =>
  Math.hypot(Math.max(r.x0 - x, x - r.x1, 0), Math.max(r.z0 - z, z - r.z1, 0));

describe("Sông Xanh central plaza seating", () => {
  it("uses two bench types and leaves a paved approach facing away from each flowerbed", () => {
    expect(new Set(RESIDENCE_PLAZA_BENCHES.map(s => s.style)).size).toBe(2);
    expect(RESIDENCE_PLAZA_BENCHES).toHaveLength(4);
    for (const seat of RESIDENCE_PLAZA_BENCHES) {
      const tree = RESIDENCE_PLAZA_TREES[seat.index];
      for (const u of [-seat.width / 2, 0, seat.width / 2]) {
        for (const v of [-seat.depth / 2, seat.depth / 2, seat.depth / 2 + 1.15]) {
          const p = plazaBenchPoint(seat, u, v);
          expect(paved(p), `bench at tree ${seat.index} (u=${u}, v=${v})`).toBe(true);
          expect(Math.hypot(p[0] - tree.x, p[1] - tree.z)).toBeGreaterThan(tree.baseRadius + .25);
        }
      }
    }
  });

  it("leaves all five feeder lanes and both main central crossings clear of seat collision bounds", () => {
    const routes: readonly (readonly PlazaPoint[])[] = [
      ...RESIDENCE_PLAZA_BRANCHES,
      [[197.2,63.2],[199,73.4],[202.9,79.6],[203.3,87.7],[197.25,91.3],[197.2,97.8],[200.6,103.7],[204.7,109.2]],
      [[184.6,88.0],[191,87.5],[196.5,87.7],[202.6,89.1],[212,90.3],[216.3,86.55]],
    ];
    const solids = plazaBenchSolids();
    for (const [i, route] of routes.entries()) {
      const curve = new THREE.CatmullRomCurve3(route.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, "centripetal");
      for (const { x, z } of curve.getSpacedPoints(100)) {
        expect(Math.min(...solids.map(r => distance(x, z, r))), `route ${i} at ${x},${z}`).toBeGreaterThan(1.55);
      }
    }
    for (const seat of RESIDENCE_PLAZA_BENCHES) {
      expect(Math.min(...solids.map(r => distance(seat.x, seat.z, r)))).toBe(0);
    }
  });

  it("sits at the actual board height from either side of the open front and stands on clear pavement", () => {
    const root = new THREE.Group(), mat = new THREE.MeshStandardMaterial();
    mountPlazaBenches(root, { wood: mat, steel: mat, stone: mat }, true);
    root.updateMatrixWorld(true);
    const cameraFeetY = .16, ray = new THREE.Raycaster();
    const solids = plazaBenchSolids();
    const ids = new Set<string>();
    for (const bench of RESIDENCE_PLAZA_BENCHES) {
      for (const u of [-.45, .45]) {
        const [x,z] = plazaBenchPoint(bench,u,.93);
        const pose = residencePlazaSeatAt(x,cameraFeetY,z)!;
        expect(pose).toBeTruthy();
        ids.add(pose.id);
        const { yaw, standX, standZ } = pose.pose!;
        const [frontX,frontZ] = plazaBenchPoint(bench,0,1);
        expect(-Math.sin(yaw)).toBeCloseTo(frontX-bench.x,6);
        expect(-Math.cos(yaw)).toBeCloseTo(frontZ-bench.z,6);
        ray.set(new THREE.Vector3(pose.x,pose.top+.018,pose.z),new THREE.Vector3(0,-1,0));
        const hit = ray.intersectObject(root,true)[0];
        expect(hit?.point.y).toBeCloseTo(pose.top, 2);
        expect(paved([standX,standZ])).toBe(true);
        expect(Math.min(...solids.map(r=>distance(standX,standZ,r)))).toBeGreaterThan(.26);
        expect(residencePlazaSeatAt(x,3.1,z)).toBeNull();
      }
      const [backX,backZ] = plazaBenchPoint(bench,0,-.8);
      const [farX,farZ] = plazaBenchPoint(bench,0,2);
      expect(residencePlazaSeatAt(backX,cameraFeetY,backZ)).toBeNull();
      expect(residencePlazaSeatAt(farX,cameraFeetY,farZ)).toBeNull();
    }
    expect(ids.size).toBe(8);
  });

  it("renders both seat models in five shared material batches", () => {
    const root = new THREE.Group(), mat = new THREE.MeshStandardMaterial();
    mountPlazaBenches(root, { wood: mat, steel: mat, stone: mat }, false);
    expect(root.children).toHaveLength(5);
    for (const child of root.children) {
      expect(child).toBeInstanceOf(THREE.InstancedMesh);
      const mesh = child as THREE.InstancedMesh;
      expect(mesh.count).toBe(2);
      expect(mesh.geometry.getAttribute("position").count).toBeGreaterThan(100);
      expect(mesh.castShadow).toBe(true);
    }
  });
});
