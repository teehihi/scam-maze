import * as T from "three";

// Lightweight, asset-specific rig for the already posed vendor scan. Bone locations are in the
// normalized 1.65 m model, facing -Z. The original materials and geometry stay unmodified.
export function rigCartVendor(source: T.Group) {
  const rig = new T.Group();
  const root = new T.Bone();
  const rightLeg = new T.Bone(), leftLeg = new T.Bone(), rightForearm = new T.Bone();
  rightLeg.position.set(-.08, .73, 0);
  leftLeg.position.set(.08, .73, 0);
  rightForearm.position.set(-.218, 1.085, .011);
  const palm = new T.Object3D();
  palm.position.set(.067, -.11, -.145);
  rightForearm.add(palm);
  root.add(rightLeg, leftLeg, rightForearm);
  rig.add(root);
  rig.updateMatrixWorld(true);
  const skeleton = new T.Skeleton([root, rightLeg, leftLeg, rightForearm]);
  const geometries: T.BufferGeometry[] = [];
  source.updateMatrixWorld(true);
  const p = new T.Vector3();
  source.traverse((node) => {
    if (!(node instanceof T.Mesh)) return;
    const geo = node.geometry.clone();
    const position = geo.getAttribute("position"), normal = geo.getAttribute("normal");
    // Avoid writing baked world positions back into quantized Int16 attributes.
    const pos = new Float32Array(position.count * 3);
    const normals = normal ? new Float32Array(normal.count * 3) : null;
    const transform = node.matrixWorld;
    const normalTransform = new T.Matrix3().getNormalMatrix(transform);
    const indices = new Uint16Array(position.count * 4);
    const weights = new Float32Array(position.count * 4);
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(transform).toArray(pos, i * 3);
      const leg = 1 - T.MathUtils.smoothstep(p.y, .50, .67);
      const arm = p.y > .87
        ? (1 - T.MathUtils.smoothstep(p.y, 1.06, 1.20)) * (1 - T.MathUtils.smoothstep(p.x, -.17, -.125))
        : 0;
      const side = T.MathUtils.smoothstep(p.x, -.029, .033);
      indices.set([0, 1, 2, 3], i * 4);
      weights.set([1 - leg - arm, leg * (1 - side), leg * side, arm], i * 4);
      if (normal && normals) p.fromBufferAttribute(normal, i).applyNormalMatrix(normalTransform).toArray(normals, i * 3);
    }
    geo.setAttribute("position", new T.BufferAttribute(pos, 3));
    if (normals) geo.setAttribute("normal", new T.BufferAttribute(normals, 3));
    geo.setAttribute("skinIndex", new T.BufferAttribute(indices, 4));
    geo.setAttribute("skinWeight", new T.BufferAttribute(weights, 4));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    const model = new T.SkinnedMesh(geo, node.material);
    model.bind(skeleton, new T.Matrix4());
    model.frustumCulled = false;
    rig.add(model);
    geometries.push(geo);
  });
  return {
    rig, palm,
    pose(gait: number, reach: number, bob: number) {
      rightLeg.rotation.x = gait * .32;
      leftLeg.rotation.x = -gait * .32;
      rightForearm.rotation.x = reach * 1.02 - gait * .1;
      rightForearm.rotation.y = reach * .25;
      root.position.y = bob;
    },
    release() {
      skeleton.dispose();
      for (const geometry of geometries) geometry.dispose();
    },
  };
}
