import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { disposeScene } from "../testbus/openworld/simulation/scene-kit";
import { constructionFenceURL, instanceClosedRoadFence, mountConstructionNotices } from "./cityDeadEndHoarding";
import { CONSTRUCTION_KIND } from "./cityConstructionLots";
import type { StageCityAsset } from "./cityAssetReveal";
import type { CityBuilding } from "./cityGen";
import { constructionOrientation, hasMetroConstructionVisual, metroConstructionParts, type SitePart } from "./cityMetroConstructionPlan";

type SiteMaterial = SitePart["material"];

function bake(parts: SitePart[], detailed = true): THREE.BufferGeometry {
  const geometries = parts.map(p => {
    const largeConcrete = detailed && p.material === "concrete";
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

export type ConstructionFallback = ReadonlyMap<string, readonly THREE.Object3D[]>;

/** Share materials, keep geometry and visibility independent by parcel. */
export function mountCityMetroConstruction(
  root: THREE.Object3D, buildings: readonly CityBuilding[], software: boolean, stage?: StageCityAsset,
): ConstructionFallback {
  const sites = buildings.filter(hasMetroConstructionVisual);
  const replaced = new Map<string, THREE.Mesh[]>();
  if (!sites.length) return replaced;
  const concrete = maps(software), fence = fenceMaps(software);
  const finishes: Record<SiteMaterial, THREE.MeshStandardMaterialParameters> = {
    concrete: {...concrete, roughness: .94, normalScale: new THREE.Vector2(.82,.82)},
    ground: {map: concrete.map, normalMap: concrete.normalMap, roughness: .98, normalScale: new THREE.Vector2(.40,.40)},
    fence: {...fence, roughness: .68, metalness: .15},
    yard: {roughness: .98},
  };
  const palette = Object.fromEntries(Object.entries(finishes).map(([id, finish]) =>
    [id, new THREE.MeshStandardMaterial({vertexColors: true,...finish})])) as Record<SiteMaterial, THREE.MeshStandardMaterial>;
  const neighborhood = sites.filter(b => b.kind === CONSTRUCTION_KIND);
  for (const site of sites) {
    const parts = metroConstructionParts(site);
    const swap: THREE.Mesh[] = [];
    for (const id of ["concrete", "ground", "fence", "yard"] as const) {
      const geo = bake(parts.filter(p => p.material === id), site.kind !== CONSTRUCTION_KIND);
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, palette[id]);
      mesh.name = site.id + "-construction-" + id;
      mesh.castShadow = !software && (id === "concrete" || id === "fence");
      mesh.receiveShadow = !software;
      root.add(mesh);
      if (id === "concrete" || id === "ground") swap.push(mesh);
    }
    replaced.set(site.id, swap);
  }
  if (neighborhood.length && typeof document !== "undefined") {
    const frontage = new THREE.Group();
    frontage.name = "neighborhood-construction-frontage";
    root.add(frontage);
    const notices = new THREE.Group();
    mountConstructionNotices(notices, [0], 0, 2.35, 1.75);
    const barrierHeight = .88;
    const plots = neighborhood.map(site => {
      const orientation = constructionOrientation(site);
      const {yaw,cx,cz,w,d} = orientation;
      const compact = Math.min(w,d) < 12;
      const parent = new THREE.Group();
      parent.name = site.id + "-frontage";
      frontage.add(parent);
      parent.position.set(cx, 0, cz);
      parent.rotation.y = yaw;
      const notice = notices.clone();
      // The sign plane sits in front of the metal sheet, not inside it.
      notice.position.set(w * -.19, compact ? -.18 : 0, -d * .5 + .719 * Math.min(1,d/12) - .026);
      notice.name = site.id + "-construction-notice";
      parent.add(notice);
      const z = -d / 2 + .22;
      const bounds = {x0:-w / 2 + .27,x1:w / 2 - .27,z0:z - .11,z1:z + .11};
      const centers = Array.from({length:Math.ceil(w / 2.8)}, (_,i) => i);
      const span = (bounds.x1-bounds.x0) / centers.length;
      const bars: SitePart[] = [];
      for (const i of centers) {
        const x = bounds.x0 + span * (i + .5);
        for (const y of [.25,.67]) bars.push({x,y,z,w:span-.04,h:.10,d:.06,material:"yard",color:"#a9382e"});
        bars.push({x:x-span/2+.065,y:.04,z,w:.09,h:.83,d:.085,material:"yard",color:"#a33a30"});
        bars.push({x:x-span/2+.065,y:0,z,w:.28,h:.075,d:.28,material:"yard",color:"#76675b"});
      }
      const fallback = new THREE.Mesh(bake(bars,false),palette.yard);
      fallback.name = site.id + "-red-barrier-fallback";
      parent.add(fallback);
      return {parent,fallback,bounds};
    });
    // One GLB, one set of materials and textures. Each lot is independently frustum culled.
    if (stage) void new GLTFLoader().loadAsync(constructionFenceURL).then(({scene}) => {
      if (!root.parent) { disposeScene(scene); return; }
      const instances = new THREE.Group();
      const fences = plots.map(({parent,bounds}) => {
        const fenceMesh = instanceClosedRoadFence(scene,bounds,software,barrierHeight);
        if (fenceMesh) {
          fenceMesh.name = parent.name + "-red-fence";
          fenceMesh.position.copy(parent.position);
          fenceMesh.rotation.copy(parent.rotation);
          instances.add(fenceMesh);
        }
        return fenceMesh;
      });
      const discard = () => {
        for (const fenceMesh of fences) fenceMesh?.dispose();
        disposeScene(scene);
      };
      if (!instances.children.length) { discard(); return; }
      try {
        stage(instances, () => {
          if (!root.parent) { discard(); return; }
          frontage.add(instances);
          plots.forEach(({fallback},i) => { if (fences[i]) fallback.visible = false; });
        }, discard);
      } catch (error) {
        discard();
        throw error;
      }
    }).catch(error => console.warn("[saigon] Construction fences unavailable; retaining fallback", error));
  }
  return replaced;
}
