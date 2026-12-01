import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import type { City, CityRect } from "./cityGen";
import { parkTurfGeometry } from "./cityParkTurf";
import { mountCityCornerGreens } from "./cityCornerGreens";
import { mountParkModels } from "./cityParkModels";
import { Q10_POCKET_PARK, type ParkModel } from "./cityPocketPark";
import type { CitySurface, SurfacePoint } from "./citySurface";
import { rectHitsRealWorld, REAL_WORLD_BUILD_MARGIN_M } from "./realWorldFootprint";

export const SAIGON_GROVE_PLAZA = { x0: 272, x1: 295, z0: -82, z1: -69 } as const;
export const WORKSITE_FENCE_HEIGHT = 3.25;
// Keep both the west corner clearance and the rear setback from the Hẻm 109 warehouse.
export const SAIGON_WORK_SITE = { x0: 354.25, x1: 374.25, z0: -52, z1: -38.25 } as const;

const overlap = (a: CityRect, b: CityRect) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
const around = (x: number, z: number, dx: number, dz = dx): CityRect =>
  ({ x0: x - dx, x1: x + dx, z0: z - dz, z1: z + dz });
const rectangle = (r: CityRect): SurfacePoint[] => [[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]];
const oval = (x: number, z: number, rx: number, rz: number): SurfacePoint[] =>
  Array.from({ length: 40 }, (_, i) => [x + rx * Math.cos(i * Math.PI / 20), z + rz * Math.sin(i * Math.PI / 20)]);
const areaOf = (p: SurfacePoint[]) => Math.abs(p.reduce((sum, [x,z], i) => {
  const [u, v] = p[(i + 1) % p.length];
  return sum + x*v - z*u;
}, 0)) * .5;

export function canPlaceCityExtraLot(
  bounds: CityRect,
  city: Pick<City, "buildings" | "water" | "core">,
  surface: Pick<CitySurface, "clipGroundOverlay" | "intersectsReservation">,
  publicGreen: boolean,
) {
  return !rectHitsRealWorld(bounds, REAL_WORLD_BUILD_MARGIN_M) &&
    !overlap(bounds, Q10_POCKET_PARK) && !overlap(bounds, city.core) &&
    !city.buildings.some(p => overlap(bounds, p) && (!publicGreen || !p.walkable || p.kind !== "park")) &&
    !city.water.some(p => overlap(bounds, p)) && !surface.intersectsReservation(bounds) &&
    surface.clipGroundOverlay(bounds).reduce((sum, p) => sum + areaOf(p), 0) >=
      (bounds.x1 - bounds.x0) * (bounds.z1 - bounds.z0) - .015;
}

type RegisterSolid = (solid: CityRect) => void;
const url = (path: string) => `${import.meta.env.BASE_URL}assets/${path}`;

function texture(path: string, software: boolean) {
  const tex = new THREE.TextureLoader().load(url(path));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = software ? 2 : 8;
  return tex;
}

function ground(parent: THREE.Object3D, outlines: SurfacePoint[][], y: number, pitch: number,
  material: THREE.Material, software: boolean) {
  const verts: number[] = [], uv: number[] = [];
  for (const p of outlines) for (let i = 1; i + 1 < p.length; i++) {
    for (const [x,z] of [p[0], p[i+1], p[i]]) { verts.push(x,y,z); uv.push(x/pitch,z/pitch); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  const part = new THREE.Mesh(geo, material);
  part.receiveShadow = !software;
  parent.add(part);
}

function mountGrove(parent: THREE.Object3D, software: boolean, register?: RegisterSolid) {
  const g = new THREE.Group();
  g.name = "saigon-grove-plaza";
  parent.add(g);
  const stone = texture("testbus/ow/images/drive-look/slab-map.webp", software);
  const pavers = new THREE.MeshStandardMaterial({ map: stone, color: "#b0a695", roughness: .87 });
  const lightStone = new THREE.MeshStandardMaterial({ map: stone, color: "#b6b39d", roughness: .92 });
  const clayStone = new THREE.MeshStandardMaterial({ map: stone, color: "#ab705b", roughness: .94 });
  const lawn = new THREE.MeshStandardMaterial({
    map: texture("saigon/park/lawn-color.webp", software), color: "#8e8d62", roughness: .99,
  });
  const soil = new THREE.MeshStandardMaterial({ map: stone, color: "#584331", roughness: 1 });
  ground(g, [rectangle(SAIGON_GROVE_PLAZA)], .052, 1.42, pavers, software);
  ground(g, [rectangle({ x0: 272, x1: 291, z0: -76.69, z1: -74.31 }), oval(288.6,-75.5,4.75,2.25)], .056, 1.11, clayStone, software);
  ground(g, [rectangle({ x0: 272, x1: 290.6, z0: -76.37, z1: -74.63 }), oval(288.6,-75.5,4.45,1.97)], .059, .87, lightStone, software);
  const islands = [[280.5,-79.31,6.1,1.79],[281.2,-71.91,6.8,1.86],[291.5,-79.43,2.66,1.84],[291.75,-71.69,2.43,1.83]];
  ground(g, islands.map(([x,z,w,d]) => oval(x,z,w+.11,d+.11)), .064, 1.15, lightStone, software);
  ground(g, islands.map(([x,z,w,d]) => oval(x,z,w,d)), .068, 1.05, lawn, software);
  ground(g, [[280.3,-79.31,3.5,.79],[281.1,-71.88,4.05,.96],[291.46,-79.43,1.8,.86],[291.74,-71.69,1.65,.86]]
    .map(([x,z,w,d]) => oval(x,z,w,d)), .071, .81, soil, software);
  const plants: ParkModel[] = [];
  function prop(kind: ParkModel["kind"], x: number, z: number, yaw: number, scale: number, y = .073) {
    const collider = kind === "park-bench" ? around(x,z,.94,.43)
      : kind === "tree-fern" ? around(x,z,.28)
      : kind === "bamboo-clump" || kind === "tee-bamboo" || kind === "tee-banana" ? around(x,z,.36)
      : kind === "concrete-planter" ? around(x,z,.73,.4) : undefined;
    plants.push({ kind, x, y, z, yaw, scale, ...(collider ? { collider } : {}) });
  }
  for (const [x,z,yaw] of [[278.4,-77.02,0],[283.2,-77.16,0],[280.7,-74,Math.PI],[284.8,-73.74,Math.PI]]) {
    prop("park-bench",x,z,yaw,1,.058);
  }
  for (const [x,z,scale] of [[285.9,-79.5,.87],[277,-71.9,.96],[282.9,-72.12,.88]]) {
    prop("tree-fern",x,z,x*.81,scale);
  }
  for (const [x,z,scale] of [[289.7,-79.78,.86],[290.75,-79.69,1.03]]) {
    prop(x === 290.75 ? "tee-bamboo" : "bamboo-clump",x,z,x*.71,scale);
  }
  prop("tee-banana",291.75,-71.67,1.9,1.4);
  for (const [x,z] of [[274.1,-78.5],[274.1,-72.48]]) prop("concrete-planter",x,z,0,.85,.054);
  for (const [x,z] of [[275.5,-80.7],[275.7,-70.57],[286.4,-78.4],[287.4,-71.07],[293.1,-79.9],[293.5,-71.18]]) {
    prop("heliconia-clump",x,z,x*.91,.85);
  }
  for (const [x,z] of [[280.1,-79.09],[281.1,-79.11],[282.2,-79.1],[279,-72.23],[280,-72.32],[281.2,-72.51],[282.3,-72.4]]) {
    prop("red-rose-bush",x,z,x*.78,.79);
  }
  void mountParkModels(g, plants, software, [], ({ collider }) => { if (collider) register?.(collider); });
  void import("./cityGroveShade").then(({ mountGroveShade }) => mountGroveShade(g, software, register));
}

/** Screen thickness and panel joints are modeled; the scanned maps supply the fine ribs. */
export function hoardingPanelMesh(length: number, height: number) {
  const pos: number[] = [], uv: number[] = [], colors: number[] = [], index: number[] = [];
  const panels = Math.max(1, Math.ceil(length / 1.08));
  const textureSpanM = 2.7;
  for (let i = 0; i < panels; i++) {
    const start = i * length / panels;
    // Overlap the steel laps, so no panel seam exposes the interior.
    const end = (i + 1) * length / panels + (i < panels - 1 ? .026 : 0);
    const depth = i % 2 === 0 ? 0 : -.011;
    const shade = [.97, .91, .94, 1, .96][i % 5];
    const k = pos.length / 3;
    pos.push(start,0,depth, start,height,depth, end,0,depth, end,height,depth);
    const u0 = start / textureSpanM, u1 = end / textureSpanM, v1 = height / textureSpanM;
    uv.push(u0,0, u0,v1, u1,0, u1,v1);
    for (const c of [shade*.87,shade,shade*.87,shade]) colors.push(c,c,c);
    index.push(k,k+1,k+2,k+2,k+1,k+3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos,3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv,2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

export function hoardingMaterial(software: boolean) {
  const map = texture("saigon/worksite/hoarding-color.webp", software);
  const normalMap = texture("saigon/worksite/hoarding-normal.webp", software);
  const roughnessMap = texture("saigon/worksite/hoarding-rough.webp", software);
  normalMap.colorSpace = roughnessMap.colorSpace = THREE.NoColorSpace;
  return new THREE.MeshStandardMaterial({
    map, normalMap, roughnessMap, normalScale: new THREE.Vector2(.78,.78),
    vertexColors: true, roughness: 1, metalness: .08, side: THREE.DoubleSide,
  });
}

/** Tube-like authored infrastructure, with visible concrete rim and open interior. */
function drainSections(parent: THREE.Group, material: THREE.Material, software: boolean) {
  const outer = .43, inner = .356, depth = 1.52;
  const geometry = new THREE.LatheGeometry([
    new THREE.Vector2(inner+.008, 0), new THREE.Vector2(outer-.012, 0), new THREE.Vector2(outer, .025),
    new THREE.Vector2(outer, depth-.025), new THREE.Vector2(outer-.012, depth),
    new THREE.Vector2(inner+.008,depth), new THREE.Vector2(inner,depth-.025),
    new THREE.Vector2(inner,.025), new THREE.Vector2(inner+.008,0),
  ], 22);
  for (const [x,z,y] of [[356.2,-40.7,.49],[357.2,-40.75,.49],[358.2,-40.68,.49],[356.7,-40.72,1.20],
    [357.7,-40.65,1.20],[356.2,-42.55,.49],[357.2,-42.59,.49],[358.2,-42.7,.49]]) {
    const pipe = new THREE.Mesh(geometry, material);
    pipe.name = "worksite-concrete-drain";
    pipe.rotation.x = Math.PI/2;
    pipe.position.set(x,y,z);
    pipe.castShadow = pipe.receiveShadow = !software;
    parent.add(pipe);
  }
}

function fenceLabel(headline: string, subheading: string, warning = false) {
  const canvas = document.createElement("canvas");
  canvas.width = 512; canvas.height = 224;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#eee9dc"; ctx.fillRect(0,0,512,224);
  ctx.fillStyle = warning ? "#dfaa42" : "#163f3f"; ctx.fillRect(0,0,512,28);
  ctx.fillStyle = warning ? "#5d3f1a" : "#163f3f"; ctx.textAlign = "center";
  ctx.font = "bold 41px sans-serif"; ctx.fillText(headline,256,111,470);
  ctx.font = "600 26px sans-serif"; ctx.fillText(subheading,256,166,470);
  ctx.strokeStyle = "#4c5050"; ctx.lineWidth=3; ctx.strokeRect(3,3,506,218);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: tex, roughness: .95 });
}

function worksiteGateHeader() {
  const c=document.createElement("canvas");c.width=1024;c.height=116;
  const p=c.getContext("2d")!;
  p.fillStyle="#174244";p.fillRect(0,0,c.width,c.height);
  p.strokeStyle="#a5b7ad";p.lineWidth=4;p.strokeRect(6,6,c.width-12,c.height-12);
  p.fillStyle="#f1eee5";p.beginPath();p.arc(61,58,37,0,Math.PI*2);p.fill();
  p.fillStyle="#ad332d";p.beginPath();p.arc(61,58,34,0,Math.PI*2);p.fill();
  p.fillStyle="#f6f3ea";p.fillRect(38,53,46,10);
  p.font="bold 49px Arial, sans-serif";p.textBaseline="middle";
  p.fillText("KHU VỰC THI CÔNG  •  CẤM VÀO",122,61,853);
  const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({map,roughness:.83});
}
function worksiteHazardStripe(width:number) {
  const c=document.createElement("canvas");c.width=96;c.height=48;
  const p=c.getContext("2d")!;
  p.fillStyle="#d8ab37";p.fillRect(0,0,96,48);
  p.fillStyle="#383530";
  for(let i=-2;i<3;i++){
    const x=i*96;p.beginPath();p.moveTo(x,0);p.lineTo(x+43,0);p.lineTo(x+77,48);p.lineTo(x+34,48);p.closePath();p.fill();
  }
  const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;map.wrapS=THREE.RepeatWrapping;
  map.repeat.x=width/.37;
  return new THREE.MeshStandardMaterial({map,roughness:.92});
}

function mountWorkYard(parent: THREE.Object3D, software: boolean, extendCorner: boolean, register?: RegisterSolid) {
  const g = new THREE.Group();
  g.name = "saigon-drainage-works";
  parent.add(g);
  const slab = texture("testbus/ow/images/drive-look/slab-map.webp", software);
  const aggregate = texture("testbus/ow/images/q1/concrete_wall_007-map.webp", software);
  const soil = new THREE.MeshStandardMaterial({ map: aggregate, color: "#786751", roughness: .97 });
  const worn = new THREE.MeshStandardMaterial({ map: slab, color: "#8b7761", roughness: .97 });
  const concrete = new THREE.MeshStandardMaterial({ map: aggregate, color: "#8f8980", roughness: .92, side: THREE.DoubleSide });
  const sheet = hoardingMaterial(software);
  const gateSheet = sheet.clone();
  gateSheet.color.set("#c7e2d1");
  const post = new THREE.MeshStandardMaterial({ color: "#8b9591", roughness: .71, metalness: .25 });
  const trim = new THREE.MeshStandardMaterial({ color: "#a6afaa", roughness: .71, metalness: .23 });
  ground(g, [rectangle(SAIGON_WORK_SITE)], .048, 2.2, soil, software);
  ground(g, [rectangle({x0:360.7,x1:371.1,z0:-52,z1:-38.8})], .052, 1.3, worn, software);
  drainSections(g, concrete, software);

  const fenceY = .047, fenceHeight = WORKSITE_FENCE_HEIGHT;
  const cautionEdge = new THREE.MeshStandardMaterial({ color: "#d8bc48", roughness: .8 });
  const postGeo = new THREE.BoxGeometry(.082,fenceHeight+.08,.091);
  function closedRun(x: number,z: number,length: number,turn: number) {
    const mesh = new THREE.Mesh(hoardingPanelMesh(length,fenceHeight),sheet);
    mesh.name = "worksite-solid-hoarding";
    mesh.position.set(x,fenceY,z); mesh.rotation.y = turn;
    mesh.castShadow = mesh.receiveShadow = !software;
    g.add(mesh);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(length,.038,.055),turn === 0 && z === -51.28 ? cautionEdge : trim);
    cap.position.set(x+Math.cos(turn)*length/2,fenceY+fenceHeight,z-Math.sin(turn)*length/2+.011);
    cap.rotation.y = turn;
    g.add(cap);
    const posts = Math.ceil(length / 2.9);
    for (let i = 0; i <= posts; i++) {
      const support = new THREE.Mesh(postGeo, post);
      const d = length*i/posts;
      support.position.set(x+Math.cos(turn)*d,fenceY+(fenceHeight+.08)/2,z-Math.sin(turn)*d);
      g.add(support);
    }
  }
  if (extendCorner) {
    // Tie into the existing west post. Stop inside the lot, behind both public sidewalks.
    closedRun(343.45,-51.28,11.25,0);
    closedRun(343.45,-47.74,3.54,Math.PI/2);
    register?.(around(349.075,-51.28,5.66,.095));
    register?.(around(343.45,-49.51,.095,1.81));
  }
  closedRun(354.7,-51.28,8.3,0);
  closedRun(370.5,-51.28,2.8,0);
  const frontZ = -51.28;
  const rearZ = SAIGON_WORK_SITE.z1 - .26;
  const sideLength = rearZ - frontZ;
  closedRun(354.7,rearZ,sideLength,Math.PI/2);
  closedRun(373.3,rearZ,sideLength,Math.PI/2);
  closedRun(354.7,rearZ,18.6,0);
  // Same full-height steel on the two closed gate leaves. Slight overlaps eliminate
  // the sightline at the centre seam and between each leaf and the stationary fence.
  const gateX = 362.99, gateZ = -51.273, leafWidth = 3.77;
  for (let i = 0; i < 2; i++) {
    const leafX = gateX+i*(leafWidth-.018);
    const gate = new THREE.Mesh(hoardingPanelMesh(leafWidth,fenceHeight),gateSheet);
    gate.name = "worksite-solid-gate";
    gate.position.set(leafX,fenceY,gateZ);
    gate.castShadow = gate.receiveShadow = !software;
    g.add(gate);
    for (const y of [.12,fenceHeight-.04]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(leafWidth,.045,.052),trim);
      rail.position.set(leafX+leafWidth/2,fenceY+y,gateZ-.012);
      g.add(rail);
    }
  }
  for (const x of [363,366.75,370.5]) {
    const stile = new THREE.Mesh(new THREE.BoxGeometry(.060,fenceHeight,.062),trim);
    stile.position.set(x,fenceY+fenceHeight/2,gateZ-.023);
    g.add(stile);
  }
  const latch = new THREE.Mesh(new THREE.BoxGeometry(.26,.055,.078),post);
  latch.position.set(366.75,1.22,gateZ-.045);
  g.add(latch);
  // Raised sign frame and hazard strip keep the site legible without turning the panels into billboards.
  const header = new THREE.Mesh(new THREE.PlaneGeometry(5.9,.68),worksiteGateHeader());
  header.name="worksite-gate-header";
  header.rotation.y=Math.PI;
  header.position.set(366.75,fenceY+fenceHeight+.43,gateZ-.089);
  g.add(header);
  const crossbar = new THREE.Mesh(new THREE.BoxGeometry(7.56,.074,.075),post);
  crossbar.position.set(366.75,fenceY+fenceHeight+.16,gateZ);
  g.add(crossbar);
  for(const x of [363,370.5]){
    const bracket=new THREE.Mesh(new THREE.BoxGeometry(.094,.83,.094),post);
    bracket.position.set(x,fenceY+fenceHeight+.28,gateZ);
    g.add(bracket);
  }
  const stripe = new THREE.Mesh(new THREE.PlaneGeometry(18.58,.158),worksiteHazardStripe(18.58));
  stripe.position.set(364,fenceY+.094,-51.345);
  stripe.rotation.y=Math.PI;
  stripe.name="worksite-front-hazard-stripe";
  g.add(stripe);
  for (const r of [
    around(364,frontZ,9.32,.095), around(364,rearZ,9.32,.095),
    ...[354.7,373.3].map(x => around(x,(frontZ+rearZ)/2,.095,sideLength/2+.02)),
  ]) register?.(r);

  // Street-facing signage sits on the outer face, with no overlays in the HUD.
  for (const [x,width,mat] of [
    [358.45,3.72,fenceLabel("KHU VỰC THI CÔNG","CẢI TẠO HỆ THỐNG THOÁT NƯỚC")],
    [371.9,1.92,fenceLabel("CẤM VÀO","NGƯỜI KHÔNG PHẬN SỰ",true)],
  ] as const) {
    const board = new THREE.Mesh(new THREE.PlaneGeometry(width,width*.4375), mat);
    board.position.set(x,width > 3 ? 1.52 : 1.63,-51.345);
    board.rotation.y = Math.PI;
    g.add(board);
  }

  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  void loader.loadAsync(url("testbus/ow/models/vehicles/mula_van.glb")).then(({ scene }) => {
    if (!g.parent?.parent) return;
    const bounds = new THREE.Box3().setFromObject(scene), size = bounds.getSize(new THREE.Vector3());
    if (Math.max(size.x,size.z) <= .1) return;
    const scale = 4.86 / Math.max(size.x,size.z), center = bounds.getCenter(new THREE.Vector3());
    const van = new THREE.Group();
    van.name = "worksite-contractor-van";
    scene.position.set(-center.x*scale,-bounds.min.y*scale,-center.z*scale);
    scene.scale.setScalar(scale);
    scene.traverse(o => { if (o instanceof THREE.Mesh) o.receiveShadow = o.castShadow = !software; });
    van.position.set(368.1,.054,-44.05);
    van.rotation.y = size.x > size.z ? Math.PI/2 : .04;
    van.add(scene);
    g.add(van);
  }).catch((error: unknown) => console.warn("[saigon] Worksite van could not be loaded", error));
}

/** Screen the rear wall visible across the road from (337.09,-116.48). */
function mountRearBuildingScreens(parent: THREE.Object3D, city: City, surface: CitySurface, software: boolean, register?: RegisterSolid) {
  const runs = [
    { x0:331.76, z0:-126.85, x1:331.76, z1:-114.03 },
    { x0:321.15, z0:-114.03, x1:331.76, z1:-114.03 },
  ];
  const material = hoardingMaterial(software);
  const steel = new THREE.MeshStandardMaterial({ color:"#8b9591", roughness:.71, metalness:.25 });
  const height = 3.25;
  const postGeo = new THREE.BoxGeometry(.083,height+.04,.09);
  const group = new THREE.Group();
  group.name = "saigon-rear-building-screens";
  parent.add(group);
  for (const {x0,z0,x1,z1} of runs) {
    const bounds = { x0:Math.min(x0,x1)-.08,x1:Math.max(x0,x1)+.08,
      z0:Math.min(z0,z1)-.08,z1:Math.max(z0,z1)+.08 };
    if (!canPlaceCityExtraLot(bounds,city,surface,true)) continue;
    const length = Math.hypot(x1-x0,z1-z0);
    const angle = -Math.atan2(z1-z0,x1-x0);
    const sheet = new THREE.Mesh(hoardingPanelMesh(length,height), material);
    sheet.name = "saigon-rear-building-opaque-screen";
    sheet.position.set(x0,.052,z0);
    sheet.rotation.y = angle;
    sheet.castShadow = sheet.receiveShadow = !software;
    group.add(sheet);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(length,.044,.065),steel);
    cap.position.set((x0+x1)/2,.052+height,(z0+z1)/2);
    cap.rotation.y = angle;
    group.add(cap);
    const bays = Math.ceil(length/3.1);
    const posts = new THREE.InstancedMesh(postGeo,steel,bays+1);
    const matrix = new THREE.Matrix4();
    for (let i = 0; i <= bays; i++) {
      posts.setMatrixAt(i,matrix.makeTranslation(x0+(x1-x0)*i/bays,.052+height/2,z0+(z1-z0)*i/bays));
    }
    posts.computeBoundingSphere();
    group.add(posts);
    register?.(bounds);
  }
}

/** Upgrade the unlandscaped east end of the same parcel, leaving the cross paths open. */
function mountGroveApproachGrass(parent: THREE.Object3D, city: City, surface: CitySurface, software: boolean) {
  const parcel = city.buildings.find(b => b.kind === "park" && b.walkable && b.x0 < 305 && b.x1 > 305 && b.z0 < -75.65 && b.z1 > -75.65);
  if (!parcel) return;
  const cx = (parcel.x0 + parcel.x1) / 2, cz = (parcel.z0 + parcel.z1) / 2;
  // The generic park uses a 3.2 m cross path; keep a small turf setback from it.
  const bands = [[SAIGON_GROVE_PLAZA.x1 + .04, cx - 1.74], [cx + 1.74, parcel.x1 - .22]];
  const sides = [[parcel.z0 + .24, cz - 1.74], [cz + 1.74, parcel.z1 - .24]];
  const group = new THREE.Group();
  group.name = "saigon-grove-approach-grass";
  parent.add(group);
  const material = new THREE.MeshStandardMaterial({
    map: texture("saigon/park/lawn-color.webp", software), color: "#9ca97f", roughness: .98,
  });
  const blade = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, vertexColors: true });
  const geometry = parkTurfGeometry(3, false);
  const dummy = new THREE.Object3D();
  const palette = ["#697b4d","#758453","#66754d"];
  for (const [x0,x1] of bands) for (const [z0,z1] of sides) {
    if (x1 <= x0 || z1 <= z0) continue;
    const bounds = { x0,x1,z0,z1 };
    const patches = surface.clipGroundOverlay(bounds);
    if (!patches.length) continue;
    ground(group, patches, .051, 1.14, material, software);
    const spacing = software ? .82 : .55;
    const positions: [number,number,number][] = [];
    for (let x = x0 + .26; x < x1 - .23; x += spacing) for (let z = z0 + .26; z < z1 - .23; z += spacing) {
      const wave = Math.sin(x * 3.61 + z * 2.37);
      if (wave < -.48) continue;
      const px = x + wave * .12, pz = z + Math.cos(x * 2.79 - z) * .12;
      if (!canPlaceCityExtraLot(around(px,pz,.15),city,surface,true)) continue;
      positions.push([px,pz,wave]);
    }
    if (!positions.length) continue;
    const tufts = new THREE.InstancedMesh(geometry,blade,positions.length);
    tufts.name = "saigon-grove-approach-tufts";
    for (const [i,[x,z,wave]] of positions.entries()) {
      dummy.position.set(x,.053,z);
      dummy.rotation.y = wave * Math.PI;
      dummy.scale.set(1,.67 + wave * .23,1);
      dummy.updateMatrix();
      tufts.setMatrixAt(i,dummy.matrix);
      tufts.setColorAt(i,new THREE.Color(palette[i % palette.length]));
    }
    tufts.computeBoundingSphere();
    group.add(tufts);
  }
}

export function mountCityExtraLots(parent: THREE.Object3D, city: City, surface: CitySurface,
  software: boolean, register?: RegisterSolid): THREE.Group {
  const lots = new THREE.Group();
  lots.name = "saigon-extra-lots";
  parent.add(lots);
  if (canPlaceCityExtraLot(SAIGON_GROVE_PLAZA, city, surface, true)) {
    mountGrove(lots, software, register);
    mountGroveApproachGrass(lots, city, surface, software);
    const entranceTrees = [
      { x: 298.7, z: -79.5, height: 5.7, width: .80, yaw: 1.2 },
      { x: 316.2, z: -72.0, height: 5.2, width: .77, yaw: 2.0 },
      { x: 330.6, z: -79.3, height: 5.9, width: .74, yaw: .6 },
    ].filter(({x,z}) => canPlaceCityExtraLot(around(x,z,.43),city,surface,true));
    const entranceCanopy = new THREE.Group();
    entranceCanopy.name = "saigon-grove-entrance-trees";
    lots.add(entranceCanopy);
    if (entranceTrees.length) void import("./cityGroveShade").then(({ mountGroveShade }) =>
      mountGroveShade(entranceCanopy, software, register, entranceTrees));
  }
  mountRearBuildingScreens(lots, city, surface, software, register);
  mountCityCornerGreens(lots, city, surface, software, register);
  if (canPlaceCityExtraLot(SAIGON_WORK_SITE, city, surface, false)) {
    const cornerPad = { x0:343.31, x1:354.74, z0:-51.43, z1:-47.63 };
    mountWorkYard(lots, software, canPlaceCityExtraLot(cornerPad, city, surface, false), register);
  }
  return lots;
}
