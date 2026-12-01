import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/**
 * Bake compatible opaque static siblings/nested leaves into their local retail model.
 * Keep material identity, texture settings, normal/UV data, winding and shadow state.
 * Never combine models placed on different street lots: those stay separately culled.
 */
export function batchRetailOpaqueParts(root: T.Object3D): number {
  type Entry = { mesh: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>; transform: T.Matrix4 };
  const buckets = new Map<string, Entry[]>();
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert();
  root.traverseVisible((node) => {
    if (node === root || !(node instanceof T.Mesh) || node.children.length ||
      node instanceof T.InstancedMesh || node instanceof T.SkinnedMesh || node instanceof T.BatchedMesh ||
      node.onBeforeRender !== T.Object3D.prototype.onBeforeRender ||
      node.onAfterRender !== T.Object3D.prototype.onAfterRender ||
      node.onBeforeShadow !== T.Object3D.prototype.onBeforeShadow ||
      node.onAfterShadow !== T.Object3D.prototype.onAfterShadow ||
      node.customDepthMaterial || node.customDistanceMaterial || node.morphTargetInfluences?.length) return;
    const material = node.material;
    if (!(material instanceof T.MeshStandardMaterial) || material.transparent || material.alphaTest > 0 ||
      material.alphaHash || !material.depthWrite || !material.depthTest || material.wireframe ||
      material.onBeforeCompile !== T.Material.prototype.onBeforeCompile || material.displacementMap ||
      (material instanceof T.MeshPhysicalMaterial && material.transmission > 0)) return;
    const geometry: T.BufferGeometry = node.geometry;
    if (Object.values(geometry.morphAttributes).some((list) => list.length)) return;
    const attrs = Object.keys(geometry.attributes).sort();
    // Only the authored static cart layout: no extra shader-specific attributes or joint data.
    if (!attrs.includes("position") || !attrs.includes("normal") || attrs.some((key) => !/^(position|normal|uv[1-3]?|color)$/.test(key))) return;
    const count=geometry.index?.count ?? geometry.attributes.position.count;
    if (geometry.drawRange.start !== 0 || geometry.drawRange.count < count || count % 3 !== 0) return;
    const transform = inverse.clone().multiply(node.matrixWorld);
    // A reflected matrix would reverse triangle winding and needs special tangent-handedness handling.
    if (!(transform.determinant() > 0)) return;
    // Group render order is inherited per subtree, not represented on a leaf Mesh.
    for (let parent=node.parent; parent && parent!==root; parent=parent.parent) {
      if (parent.renderOrder !== 0) return;
    }
    const flags=[material.id, node.castShadow, node.receiveShadow,node.frustumCulled,node.layers.mask,node.renderOrder,Boolean(geometry.index)];
    const key=[...flags,...attrs.map((attr)=>attr + ":" + geometry.getAttribute(attr).itemSize)].join("|");
    const bucket=buckets.get(key) ?? [];
    bucket.push({mesh: node as Entry["mesh"],transform});
    buckets.set(key,bucket);
  });

  let removedDraws=0;
  for (const bucket of buckets.values()) {
    if (bucket.length < 2) continue;
    const pieces=bucket.map(({mesh,transform})=>{
      // KHR_mesh_quantization positions and normals are normalized integers.
      // Decode before transforming so translated positions cannot get clamped.
      const geometry=new T.BufferGeometry();
      geometry.setIndex(mesh.geometry.index);
      for (const [name, attr] of Object.entries(mesh.geometry.attributes)) {
        if (name !== "position" && name !== "normal" && attr.array instanceof Float32Array && !attr.normalized) {
          geometry.setAttribute(name,attr);
          continue;
        }
        const values=new Float32Array(attr.count*attr.itemSize);
        for (let i=0;i<attr.count;i++) for (let k=0;k<attr.itemSize;k++) values[i*attr.itemSize+k]=attr.getComponent(i,k);
        geometry.setAttribute(name,new T.BufferAttribute(values,attr.itemSize));
      }
      return geometry.applyMatrix4(transform);
    });
    const merged=mergeGeometries(pieces);
    if (!merged) continue;
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    const source=bucket[0].mesh;
    const batch=new T.Mesh(merged,source.material);
    batch.name = "retail-opaque-" + (source.material.name || root.name);
    batch.castShadow=source.castShadow;
    batch.receiveShadow=source.receiveShadow;
    batch.frustumCulled=source.frustumCulled;
    batch.layers.mask=source.layers.mask;
    batch.renderOrder=source.renderOrder;
    batch.matrixAutoUpdate=false;
    // Originals were not uploaded: do not dispose their geometry here, because
    // another scene node can still reference an unmodified shared GLTF primitive.
    for (const {mesh} of bucket) mesh.removeFromParent();
    root.add(batch);
    removedDraws+=bucket.length-1;
  }
  return removedDraws;
}
