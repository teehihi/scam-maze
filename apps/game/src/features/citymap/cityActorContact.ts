import * as T from "three";

/**
 * Saigon's outdoor sun depth map is intentionally cached between player cells.
 * A moving caster must not enter that map: its old pose would remain on the
 * street while the live model walks off. Draw a shared, inexpensive contact
 * occlusion patch with the model instead; static buildings keep their sun shade.
 */
export function cityActorContactShadows() {
  const side = 32;
  const pixels = new Uint8Array(side * side * 4);
  for (let z = 0; z < side; z++) for (let x = 0; x < side; x++) {
    const radius = Math.hypot((x + .5) * 2 / side - 1, (z + .5) * 2 / side - 1);
    const coverage = 1 - T.MathUtils.smoothstep(radius, .10, .98);
    pixels[(z * side + x) * 4 + 3] = Math.round(255 * coverage * coverage);
  }
  const map = new T.DataTexture(pixels, side, side);
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearFilter;
  map.needsUpdate = true;
  const geo = new T.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const material = new T.MeshBasicMaterial({
    map, transparent: true, depthWrite: false, opacity: .46,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  // Each patch is centered on the tracked feet, not a stale cached world-space
  // transform. Keep it just beneath the feet to avoid floating on curbs.
  return {
    attach(actor: T.Object3D, width: number, length: number, z = 0) {
      actor.traverse(node => { if (node instanceof T.Mesh) node.castShadow = false; });
      const patch = new T.Mesh(geo, material);
      patch.name = "saigon-actor-ground-contact";
      patch.position.set(0, -.006, z);
      patch.scale.set(width, 1, length);
      patch.renderOrder = 1;
      actor.add(patch);
      return patch;
    },
    dispose() {
      geo.dispose();
      material.dispose();
      map.dispose();
    },
  };
}
