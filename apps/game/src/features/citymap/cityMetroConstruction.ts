import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { CityBuilding } from "./cityGen";
import { metroConstructionParts, type SitePart } from "./cityMetroConstructionPlan";

type SiteMaterial = SitePart["material"];

function bake(parts: SitePart[]): THREE.BufferGeometry {
  const geometries = parts.map(p => {
    const largeConcrete = p.material === "concrete";
    const g = new THREE.BoxGeometry(p.w, p.h, p.d,
      largeConcrete ? Math.min(12, Math.ceil(p.w / 1.18)) : 1,
      largeConcrete ? Math.min(5, Math.ceil(p.h / .56)) : 1,
      largeConcrete ? Math.min(10, Math.ceil(p.d / 1.18)) : 1);
    const pos = g.getAttribute("position"), uv = g.getAttribute("uv"), normal = g.getAttribute("normal");
    const color = new THREE.Color(p.color);
    const rgb = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const nx = Math.abs(normal.getX(i)), ny = Math.abs(normal.getY(i));
      const wx = pos.getX(i) + p.x, wy = pos.getY(i)+p.y+p.h/2, wz = pos.getZ(i)+p.z;
      const along = nx > .5 ? wz : wx;
      const v = ny > .5 ? wz : wy;
      uv.setXY(i, p.material === "fence" ? along / .18 : along / 1.75,
        p.material === "fence" ? (pos.getY(i) / p.h + .5) * .98 + .01 : v / 1.75);
      let gain = 1;
      if (largeConcrete) {
        const stains = .5 + .5 * Math.sin(along * 2.41 + 2 * Math.sin(along * .67));
        const mottling = .5 + .5 * Math.sin(wx * 1.49 + wz * 1.09 + wy * .91);
        const baseDamp = 1 - THREE.MathUtils.smoothstep(wy, .2, 1.2);
        gain = 1.1 - .24 * mottling - .25 * baseDamp * stains;
      }
      rgb.set([color.r * gain,color.g * gain,color.b * gain], i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
    g.translate(p.x, p.y + p.h / 2, p.z);
    return g;
  });
  const combined = mergeGeometries(geometries);
  for (const g of geometries) g.dispose();
  return combined;
}

function maps(software: boolean) {
  const folder = import.meta.env.BASE_URL + "assets/testbus/ow/images/q1/";
  const loader = new THREE.TextureLoader();
  const read = (suffix: string, srgb = false) => {
    const tex = loader.load(folder + "concrete_wall_007-" + suffix + ".webp");
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = software ? 2 : 8;
    return tex;
  };
  return {map:read("map",true), normalMap:read("normal"), roughnessMap:software ? null : read("rough")};
}

/** A small tile with directional rolled-sheet normals, darker lower edges and silver chips. */
function fenceMaps(software: boolean): {map: THREE.DataTexture; normalMap: THREE.DataTexture | null} {
  const size = 128, rgb = new Uint8Array(size * size * 4), normals = new Uint8Array(rgb.length);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4, u = x / size;
    const ridge = Math.cos(u * Math.PI * 2), nx = .57 * Math.sin(u * Math.PI * 2);
    const baseDirt = 1 - THREE.MathUtils.smoothstep(y / size, .02, .39);
    const salt = ((x * 2137 ^ y * 6337) & 255) / 255;
    const chip = salt > .989 && (y < 17 || y > 115);
    const shade = Math.round(217 + 23 * ridge - 42 * baseDirt - 10 * salt);
    rgb.set(chip ? [207,198,171,255] : [shade,shade,shade,255], i);
    normals.set([Math.round(127 + nx * 127),127,Math.round(127 + 127 * Math.sqrt(1 - nx * nx)),255],i);
  }
  const tex = (data: Uint8Array, srgb: boolean) => {
    const t = new THREE.DataTexture(data, size, size);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.generateMipmaps = true;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = software ? 2 : 4;
    t.needsUpdate = true;
    return t;
  };
  return {map:tex(rgb,true),normalMap:software ? null : tex(normals,false)};
}

/** Local batches only; no extra lights, reflection pass, or render targets in the live world. */
export function mountCityMetroConstruction(root: THREE.Object3D, buildings: readonly CityBuilding[], software: boolean) {
  const parts = buildings.flatMap(metroConstructionParts);
  if (!parts.length) return;
  const concrete = maps(software), fence = fenceMaps(software);
  const finishes: Record<SiteMaterial, THREE.MeshStandardMaterialParameters> = {
    concrete: {...concrete, roughness: .94, normalScale: new THREE.Vector2(.82,.82)},
    ground: {map: concrete.map, normalMap: concrete.normalMap, roughness: .98, normalScale: new THREE.Vector2(.40,.40)},
    fence: {...fence, roughness: .68, metalness: .15},
    yard: {roughness: .98},
  };
  const replaced: THREE.Mesh[] = [];
  for (const id of ["concrete", "ground", "fence", "yard"] as const) {
    const geo = bake(parts.filter(p => p.material === id));
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({vertexColors: true,...finishes[id]}));
    mesh.name = "metro-hoa-hung-construction-" + id;
    mesh.castShadow = !software && (id === "concrete" || id === "fence");
    mesh.receiveShadow = !software;
    root.add(mesh);
    if (id === "concrete" || id === "ground") replaced.push(mesh);
  }
  return replaced;
}
