import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { addCityLayer } from "../../src/features/citymap/cityLayer";
import { buildSaigonLayout } from "../../src/features/citymap/cityLayoutData";
import type { CityBuilding } from "../../src/features/citymap/cityGen";
import { AUTHORED_LOT_RESERVATIONS, Q10_POCKET_PARK } from "../../src/features/citymap/cityAuthoredSiteBounds";

// This Vite-only review entry does not mount /saigon gameplay, mutate map data,
// register a route or bypass the production worker.
const streetChoices = ["Bùi Thị Xuân", "Lê Lợi", "Hải Thượng Lãn Ông"] as const;
type Site = {
  asset: "saigon-loggia" | "saigon-limestone-office" | "modern-villa";
  street: typeof streetChoices[number]; x: number; z: number;
  facing: CityBuilding["facing"]; kind: CityBuilding["kind"];
};
const sites: readonly Site[] = [
  { asset: "saigon-loggia", street: "Bùi Thị Xuân", x: 105.106, z: 5.993, facing: "e", kind: "kho" },
  { asset: "saigon-limestone-office", street: "Lê Lợi", x: 278.919, z: -7.716, facing: "w", kind: "kho" },
  { asset: "saigon-limestone-office", street: "Lê Lợi", x: 278.908, z: -.214, facing: "w", kind: "room" },
  { asset: "modern-villa", street: "Hải Thượng Lãn Ông", x: 33.435, z: -455.203, facing: "n", kind: "house" },
];
const yaws = { e: Math.PI / 2, w: -Math.PI / 2, n: Math.PI, s: 0 };
const args = new URLSearchParams(location.search);
const street = streetChoices[Math.max(0, Math.min(2, Number(args.get("street")) || 0))] ?? streetChoices[0];
const views = ["Mặt tiền", "Góc đường", "Tầm chơi", "LOD xa"] as const;
const view = Math.max(0, Math.min(3, Number(args.get("view")) || 0));
const before = args.get("before") === "1";
function nav(id: string, items: readonly string[], key: string, active: number) {
  const target = document.querySelector<HTMLElement>(`#${id}`)!;
  items.forEach((label, index) => {
    const url = new URLSearchParams(args);
    url.set(key, String(index));
    if (index > 0) target.append(" · ");
    const link = document.createElement("a");
    link.href = `?${url}`;
    link.textContent = label;
    if (index === active) link.setAttribute("aria-current", "page");
    target.append(link);
  });
}
nav("streets", streetChoices, "street", streetChoices.indexOf(street));
nav("views", views, "view", view);
nav("versions", ["Nhà mới", "Nhà cũ"], "before", Number(before));

async function start() {
  const city = buildSaigonLayout([]);
  const planned = sites.filter(site => site.street === street);
  const reference = planned.reduce((p, q) => ({ x: p.x + q.x / planned.length, z: p.z + q.z / planned.length }), { x: 0, z: 0 });
  const protectedAreas = [...AUTHORED_LOT_RESERVATIONS, Q10_POCKET_PARK, ...(city.apartmentClearance ? [city.apartmentClearance.parcel] : [])];
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#9dc1d9");
  scene.fog = new THREE.Fog("#9dc1d9", 135, 310);
  const camera = new THREE.PerspectiveCamera(57, innerWidth / innerHeight, .15, 330);
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(1.5, devicePixelRatio));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.body.append(renderer.domElement);
  scene.add(new THREE.HemisphereLight(0xdfedff, 0x9a7e66, 1.55));
  const sun = new THREE.DirectionalLight(0xffeac6, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  Object.assign(sun.shadow.camera, { left: -55, right: 55, bottom: -55, top: 55, far: 200, near: 1 });
  sun.shadow.bias = -.00035;
  sun.shadow.normalBias = .05;
  const heading = yaws[planned[0].facing];
  // Fixed, street-relative morning sun for both sides of each A/B, with
  // an oblique rake so the depth of recessed façades remains visible.
  const key = new THREE.Vector3(-32, 82, 58).applyAxisAngle(new THREE.Vector3(0, 1, 0), heading);
  sun.position.set(reference.x + key.x, key.y, reference.z + key.z);
  sun.target.position.set(reference.x, 1, reference.z);
  scene.add(sun, sun.target);
  const offset = (street === "Lê Lợi" ? [[7, 28], [10, 26], [4, 24], [18, 90]]
    : street === "Hải Thượng Lãn Ông" ? [[0, 25], [14, 23], [8, 29], [20, 88]]
      : [[-6, 31], [-13, 27], [-8, 33], [20, 88]])[view];
  const fitOffset = new THREE.Vector3(offset[0], view === 3 ? 7 : 1.76, offset[1]).applyAxisAngle(new THREE.Vector3(0, 1, 0), heading);
  camera.position.set(reference.x + fitOffset.x, fitOffset.y, reference.z + fitOffset.z);
  camera.lookAt(reference.x, street === "Lê Lợi" ? 10.5 : street === "Bùi Thị Xuân" ? 7.5 : 6.1, reference.z);
  const loader = new GLTFLoader();
  const templates = new Map<string, Promise<THREE.Object3D>>();
  const mounted = new Set<string>();
  const failures: string[] = [];
  if (!before) await Promise.all(planned.map(async site => {
    const matches = city.buildings.filter(b =>
      b.street === site.street && b.facing === site.facing && b.kind === site.kind &&
      !b.anchor && !b.walkable && !b.poi && !b.shuttered && b.on !== "court" && b.on !== "anchor" &&
      Math.abs((b.x0 + b.x1) * .5 - site.x) < .08 && Math.abs((b.z0 + b.z1) * .5 - site.z) < .08 &&
      !protectedAreas.some(r => b.x0 < r.x1 && b.x1 > r.x0 && b.z0 < r.z1 && b.z1 > r.z0));
    if (matches.length !== 1) { failures.push(site.asset); return; }
    const b = matches[0];
    const filename = `${site.asset}${view === 3 ? "-lod" : ""}.glb`;
    let template = templates.get(filename);
    if (!template) {
      template = loader.loadAsync(`${import.meta.env.BASE_URL}assets/saigon/buildings/${filename}`).then(gltf => gltf.scene);
      templates.set(filename, template);
    }
    try {
      const model = (await template).clone(true);
      const bounds = new THREE.Box3().setFromObject(model, true);
      const size = bounds.getSize(new THREE.Vector3());
      const center = bounds.getCenter(new THREE.Vector3());
      const alongX = b.facing === "n" || b.facing === "s";
      const x = b.x1 - b.x0, z = b.z1 - b.z0;
      const scale = [(alongX ? x : z) / size.x, b.heightM / size.y, (alongX ? z : x) / size.z];
      const min = Math.min(...scale), max = Math.max(...scale);
      if (!Number.isFinite(max) || min < .63 || max > 1.35 || min / max < .63) {
        failures.push(site.asset); return;
      }
      const placed = new THREE.Group();
      placed.position.set((b.x0 + b.x1) / 2, -.018, (b.z0 + b.z1) / 2);
      placed.rotation.y = yaws[b.facing];
      placed.scale.set(scale[0] * .998, scale[1], scale[2] * .998);
      model.position.sub(center.setY(bounds.min.y));
      model.traverse(child => {
        if (child instanceof THREE.Mesh) {
          child.receiveShadow = true;
          child.castShadow = view !== 3;
        }
      });
      placed.add(model);
      scene.add(placed);
      mounted.add(b.id);
    } catch { failures.push(site.asset); }
  }));
  const inScope = (x: number, z: number) => Math.abs(x - reference.x) < 132 && Math.abs(z - reference.z) < 132;
  const layer = addCityLayer(scene, {
    ...city,
    buildings: city.buildings.filter(b => !mounted.has(b.id) && inScope((b.x0 + b.x1) * .5, (b.z0 + b.z1) * .5)),
    props: city.props.filter(p => inScope(p.x, p.z)),
  }, { software: true, chunkMeters: 100, coreAttached: true, reserveVinfastShowroom: true });
  function render() {
    layer.update(camera.position.x, camera.position.z);
    renderer.render(scene, camera);
  }
  function sizing() {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    render();
  }
  addEventListener("resize", sizing);
  sizing();
  // Let asynchronous neighbouring street furniture finish independently.
  for (const ms of [350, 1000, 2500]) setTimeout(render, ms);
  const status = document.querySelector<HTMLOutputElement>("#status")!;
  status.dataset.ready = "true";
  status.dataset.mounted = [...mounted].join(",");
  status.textContent = `${street} · ${views[view]} · ${before ? "Đối chiếu nhà cũ" : `${mounted.size}/${planned.length} nhà mới`}${failures.length ? " · Giữ nguyên lô chưa khớp" : ""}`;
}

start().catch(error => {
  console.error(error);
  document.querySelector<HTMLOutputElement>("#status")!.textContent = "Không mở được cảnh xem thử.";
});
