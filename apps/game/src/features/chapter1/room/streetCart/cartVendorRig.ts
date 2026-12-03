import * as T from "three";

// Lightweight, asset-specific rig for the already posed vendor scan. Bone locations are in the
// normalized 1.65 m model, facing -Z. The original materials and geometry stay unmodified.
export function rigCartVendor(source: T.Group) {
  const rig = new T.Group();
  const root = new T.Bone();
  const rightLeg = new T.Bone(), leftLeg = new T.Bone(), rightForearm = new T.Bone();
  const head = new T.Bone();
  head.position.set(0, 1.39, -.021);
  rightLeg.position.set(-.08, .73, 0);
  leftLeg.position.set(.08, .73, 0);
  rightForearm.position.set(-.218, 1.085, .011);
  const palm = new T.Object3D();
  palm.position.set(.062, -.122, -.149);
  rightForearm.add(palm);
  root.add(rightLeg, leftLeg, rightForearm, head);
  rig.add(root);
  rig.updateMatrixWorld(true);
  const skeleton = new T.Skeleton([root, rightLeg, leftLeg, rightForearm, head]);
  const geometries: T.BufferGeometry[] = [];
  const gripSamples: { mesh: T.SkinnedMesh; vertices: number[]; rest: Float32Array }[] = [];
  const fingerSample = new T.Vector3();
  const gripVector = new T.Vector3();
  const inverseHand = new T.Quaternion();
  let conformed = false;
  function resetFingers() {
    if (!conformed) return;
    conformed = false;
    for (const { mesh, vertices, rest } of gripSamples) {
      const positions = mesh.geometry.getAttribute("position");
      for (let i = 0; i < vertices.length; i++) {
        const at = i * 3;
        positions.setXYZ(vertices[i], rest[at], rest[at + 1], rest[at + 2]);
      }
      if (positions instanceof T.BufferAttribute) positions.addUpdateRange(vertices[0] * 3, (vertices[vertices.length - 1] - vertices[0] + 1) * 3);
      positions.needsUpdate = true;
    }
  }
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
    const gripVertices: number[] = [];
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(transform).toArray(pos, i * 3);
      if (p.y >= .926 && p.y <= .981 && p.x < -.123 && p.x > -.200 && p.z < -.108) gripVertices.push(i);
      const leg = 1 - T.MathUtils.smoothstep(p.y, .50, .67);
      const forearm = (1 - T.MathUtils.smoothstep(p.y, 1.06, 1.20)) *
        (1 - T.MathUtils.smoothstep(p.x, -.17, -.125)) * T.MathUtils.smoothstep(p.y, .85, .92);
      // The fingers already curl in the scan. Give the exposed hand the same
      // full wrist motion as its cup socket, rather than leaving it half-bound to the torso.
      const hand = T.MathUtils.smoothstep(p.y, .87, .93) * (1 - T.MathUtils.smoothstep(p.y, .996, 1.08)) *
        (1 - T.MathUtils.smoothstep(p.x, -.119, -.088)) * (1 - T.MathUtils.smoothstep(p.z, -.098, -.065));
      const pitch = T.MathUtils.smoothstep(p.y, 1.35, 1.46);
      const moved = Math.max(forearm, hand, pitch);
      const side = T.MathUtils.smoothstep(p.x, -.029, .033);
      indices.set([0, 1, 2, pitch > 0 ? 4 : 3], i * 4);
      weights.set([1 - leg - moved, leg * (1 - side), leg * side, moved], i * 4);
      if (normal && normals) p.fromBufferAttribute(normal, i).applyNormalMatrix(normalTransform).toArray(normals, i * 3);
    }
    geo.setAttribute("position", new T.BufferAttribute(pos, 3).setUsage(gripVertices.length ? T.DynamicDrawUsage : T.StaticDrawUsage));
    if (normals) geo.setAttribute("normal", new T.BufferAttribute(normals, 3));
    geo.setAttribute("skinIndex", new T.BufferAttribute(indices, 4));
    geo.setAttribute("skinWeight", new T.BufferAttribute(weights, 4));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    const model = new T.SkinnedMesh(geo, node.material);
    model.bind(skeleton, new T.Matrix4());
    model.frustumCulled = false;
    rig.add(model);
    if (gripVertices.length) {
      const rest = new Float32Array(gripVertices.length * 3);
      gripVertices.forEach((index, i) => rest.set(pos.subarray(index * 3, index * 3 + 3), i * 3));
      gripSamples.push({ mesh: model, vertices: gripVertices, rest });
    }
    geometries.push(geo);
  });
  return {
    rig, palm,
    pose(gait: number, reach: number, bob: number, lookDown = 0) {
      resetFingers();
      rightLeg.rotation.x = gait * .32;
      leftLeg.rotation.x = -gait * .32;
      rightForearm.rotation.x = reach * .81 - gait * .08;
      rightForearm.rotation.y = reach * .25;
      head.rotation.x = -.50 * lookDown;
      root.position.y = bob;
    },
    keepCupOutsideFingers(center: T.Vector3, wallProfile: readonly number[], height: number, gripAngle = 0) {
      // Slide the cup axis along the inside edge of the palm until the wall is
      // tangent to the posed finger geometry, not buried inside the mesh.
      rig.parent?.updateWorldMatrix(true, false);
      rig.updateMatrixWorld(true);
      // The idle scan grips diagonally across the finger pad, not directly
      // toward the torso. Keep the clearance correction in that horizontal plane.
      const angle = rig.rotation.y + gripAngle;
      const inwardX = Math.cos(angle), inwardZ = -Math.sin(angle);
      let offset = 0;
      for (const { mesh, vertices } of gripSamples) {
        for (const i of vertices) {
          mesh.getVertexPosition(i, fingerSample).applyMatrix4(mesh.matrixWorld);
          const level = (fingerSample.y - center.y) / height;
          if (level < 0 || level > 1) continue;
          const slice = level * (wallProfile.length - 1);
          const clearanceRadius = T.MathUtils.lerp(wallProfile[Math.floor(slice)], wallProfile[Math.ceil(slice)], slice % 1);
          const dx = fingerSample.x - center.x, dz = fingerSample.z - center.z;
          const sideways = dx * inwardZ - dz * inwardX;
          const reachSq = clearanceRadius ** 2 - sideways ** 2;
          if (reachSq <= 0) continue;
          const along = dx * inwardX + dz * inwardZ;
          offset = Math.max(offset, along + Math.sqrt(reachSq));
        }
      }
      center.x += inwardX * offset;
      center.z += inwardZ * offset;
    },
    closeFingersAroundCup(center: T.Vector3, wallProfile: readonly number[], height: number) {
      // A scan has no finger joints. Allow a small local fingertip adjustment
      // while the cup is being held, so it can sit against the palm rather than float.
      rightForearm.getWorldQuaternion(inverseHand).invert();
      for (const { mesh, vertices, rest } of gripSamples) {
        const positions = mesh.geometry.getAttribute("position");
        let changed = false;
        for (let i = 0; i < vertices.length; i++) {
          const index = vertices[i];
          mesh.getVertexPosition(index, fingerSample).applyMatrix4(mesh.matrixWorld);
          const h = (fingerSample.y - center.y) / height;
          if (h < 0 || h > 1) continue;
          const slice = h * (wallProfile.length - 1);
          const radius = T.MathUtils.lerp(wallProfile[Math.floor(slice)], wallProfile[Math.ceil(slice)], slice % 1);
          const dx = fingerSample.x - center.x, dz = fingerSample.z - center.z;
          const distance = Math.hypot(dx, dz);
          if (distance >= radius || distance < 1e-4) continue;
          const push = Math.min(.018, radius - distance + .0005);
          gripVector.set(dx / distance * push, 0, dz / distance * push).applyQuaternion(inverseHand);
          const at = i * 3;
          positions.setXYZ(index, rest[at] + gripVector.x, rest[at + 1] + gripVector.y, rest[at + 2] + gripVector.z);
          changed = true;
        }
        if (changed) {
          if (positions instanceof T.BufferAttribute) positions.addUpdateRange(vertices[0] * 3, (vertices[vertices.length - 1] - vertices[0] + 1) * 3);
          positions.needsUpdate = true;
          conformed = true;
        }
      }
    },
    release() {
      skeleton.dispose();
      for (const geometry of geometries) geometry.dispose();
    },
  };
}
