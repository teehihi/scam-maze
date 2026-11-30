import * as T from "three";
import { describe, expect, it } from "vitest";
import { addResidenceFacade } from "./cityResidenceFacade";
import { RESIDENCE_LEVELS } from "./cityResidencePlan";

describe("Sông Xanh visitable floors", () => {
  it("keeps the outside podium panes renderable without mounting any interior floor", () => {
    const mat = new T.MeshStandardMaterial();
    const glass = new T.MeshPhysicalMaterial();
    const tower = new T.Group();
    addResidenceFacade(tower, {facade:mat,mortar:mat,glass,clear:glass,bronze:mat,dark:mat,porcelain:mat}, true);
    tower.updateMatrixWorld(true);
    const fronts = [
      { origin: new T.Vector3(-13.685,1.87,-142), direction: new T.Vector3(0,0,1) },
      { origin: new T.Vector3(135,1.87,-15.415), direction: new T.Vector3(-1,0,0) },
      { origin: new T.Vector3(-135,4.89,-15.415), direction: new T.Vector3(1,0,0) },
    ];
    for(const { origin,direction } of fronts) {
      const hit=new T.Raycaster(origin,direction).intersectObject(tower,true)[0];
      expect(hit).toBeDefined();
      expect(hit.object).toBeInstanceOf(T.InstancedMesh);
      const pane=(hit.object as T.InstancedMesh).material as T.MeshStandardMaterial;
      expect(pane.roughness).toBe(.22);
      expect(pane.metalness).toBe(.29);
    }
  });

  it("keeps the side façade behind the apartment paint and floor lamp on both wings", () => {
    const mat = new T.MeshStandardMaterial();
    const glass = new T.MeshPhysicalMaterial({ transparent: true });
    const tower = new T.Group();
    addResidenceFacade(tower, {
      facade: mat, mortar: mat, glass: mat, clear: glass,
      bronze: mat, dark: mat, porcelain: mat,
    }, false);
    tower.updateMatrixWorld(true);

    const ray = new T.Raycaster();
    for (const { id, y } of RESIDENCE_LEVELS) {
      if (id !== 12 && id !== 24) continue;
      for (const wing of [-1, 1]) {
        for (const bank of [-1, 1]) {
          ray.set(new T.Vector3(wing * 11, y + 1.62, bank * 13.85), new T.Vector3(wing, 0, 0));
          const nearest = ray.intersectObject(tower, true).find(hit => hit.object instanceof T.Mesh && !hit.object.material.transparent);
          expect(nearest).toBeDefined();
          expect(Math.abs(nearest!.point.x)).toBeGreaterThan(15.36);
        }
      }
    }
  });
});
