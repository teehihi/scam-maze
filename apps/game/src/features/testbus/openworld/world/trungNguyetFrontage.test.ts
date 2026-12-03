import * as T from "three";
import { describe, expect, it } from "vitest";
import { createTrungNguyetFrontage, TRUNG_NGUYET_FASCIA_ASPECT, TRUNG_NGUYET_GROUND_TOP, type RetailFront } from "./trungNguyetFrontage";

describe("Trung Nguyệt retail ground floor", () => {
  it.each<RetailFront>(["+x", "-x", "+z", "-z"])("fits the tower footprint and recesses the %s entrance", (side) => {
    const art = new T.MeshBasicMaterial(), masonry = new T.MeshBasicMaterial();
    const parent = new T.Group();
    const root = createTrungNguyetFrontage(art).mount(parent, 20, -200, 11, 13, side, masonry);
    parent.updateMatrixWorld(true);
    const bounds = new T.Box3().setFromObject(root);
    expect(bounds.min.x).toBeGreaterThan(14.48);
    expect(bounds.max.x).toBeLessThan(25.52);
    expect(bounds.min.z).toBeGreaterThan(-206.52);
    expect(bounds.max.z).toBeLessThan(-193.48);
    expect(bounds.max.y).toBeCloseTo(TRUNG_NGUYET_GROUND_TOP);

    const sign = root.children.filter((o): o is T.Mesh => o instanceof T.Mesh && o.material === art);
    expect(sign).toHaveLength(1);
    expect(sign[0].scale.x / sign[0].scale.y).toBeCloseTo(TRUNG_NGUYET_FASCIA_ASPECT);
    const eye = root.localToWorld(new T.Vector3(.4, 1.75, 2));
    const aim = root.localToWorld(new T.Vector3(.4, 1.75, -4)).sub(eye).normalize();
    const hits = new T.Raycaster(eye, aim).intersectObject(root, true);
    // First pane is translucent; the first opaque surface is not a fake facade
    // blocking the storefront, but the back wall of its visible interior.
    expect(hits.find(hit => hit.object instanceof T.Mesh && hit.object.material.transparent)?.distance).toBeCloseTo(2.29, 1);
    expect(hits.find(hit => hit.object instanceof T.Mesh && !hit.object.material.transparent)?.distance ?? 0).toBeGreaterThan(4.9);
  });
});
