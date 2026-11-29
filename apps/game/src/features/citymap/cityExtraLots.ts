import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import type { City, CityRect } from "./cityGen";
import { mountParkModels } from "./cityParkModels";
import { Q10_POCKET_PARK, type ParkModel } from "./cityPocketPark";
import type { CitySurface, SurfacePoint } from "./citySurface";
import { rectHitsRealWorld, REAL_WORLD_BUILD_MARGIN_M } from "./realWorldFootprint";

export const SAIGON_GROVE_PLAZA = { x0: 272, x1: 295, z0: -82, z1: -69 } as const;
// Leave a clearance for the existing Hẻm 109 corner building, including protected-world generation.
export const WORKSITE_FENCE_HEIGHT = 2.55;
export const SAIGON_WORK_SITE = { x0: 354.25, x1: 374.25, z0: -52, z1: -36 } as const;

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

/** Build the corrugated steel as a folded sheet, not a flat wall with stripes. */
function corrugatedSheet(length: number, height: number) {
  const geometry = new THREE.BufferGeometry(), pos: number[] = [], uv: number[] = [], ix: number[] = [], shades: number[] = [];
  const bays = Math.max(1, Math.round(length / .17));
  const profile = [0, .023, .023, 0, 0];
  for (let i = 0; i <= bays * 5; i++) {
    const t = i / (bays * 5), along = t * length, fold = i % 5;
    const variation = .92 + .055 * Math.sin(Math.floor(along / .89) * 1.64) + .025 * Math.cos(along * .93);
    pos.push(along, 0, profile[fold], along, height, profile[fold]);
    uv.push(along/2.9, 0, along/2.9, 1);
    for (const color of [variation - .12, variation]) shades.push(color,color,color);
    if (i) { const a = i*2; ix.push(a-2,a-1,a,a,a-1,a+1); }
  }
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos,3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv,2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(shades,3));
  geometry.setIndex(ix);
  geometry.computeVertexNormals();
  return geometry;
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

/** Baked coating wear is aligned to the panel, with dirt concentrated near its foot. */
function hoardingFinish() {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 512;
  const ctx = c.getContext("2d")!;
  const grain = ctx.createImageData(c.width,c.height);
  let seed=814719;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  for(let y=0;y<c.height;y++) for(let x=0;x<c.width;x++){
    const k=(y*c.width+x)*4;
    const tint=(random()-.5)*10+2*Math.sin(x*.12+y*.033)+2*Math.cos(x*.031-y*.08);
    const dirt=Math.max(0,(y-364)/148)*(.72+.28*Math.sin(x*.037));
    grain.data[k]=66+tint+dirt*13;
    grain.data[k+1]=123+tint-dirt*16;
    grain.data[k+2]=107+tint*.8-dirt*20;
    grain.data[k+3]=255;
  }
  ctx.putImageData(grain,0,0);
  // Fine scuffs and longer rain trails on the painted steel, not a flat tint.
  for(let i=0;i<210;i++){
    const x=random()*512,y=random()*512,lit=random()>.56;
    ctx.fillStyle=lit?"rgba(210,229,215,.15)":"rgba(25,54,48,.12)";
    ctx.fillRect(x,y,.35+random()*1.1,1+random()*13);
  }
  for(let i=0;i<26;i++){
    const x=random()*512, y=14+random()*400, h=24+random()*65;
    const trail=ctx.createLinearGradient(0,y,0,y+h);
    trail.addColorStop(0,"rgba(31,60,49,.12)");
    trail.addColorStop(1,"rgba(31,60,49,0)");
    ctx.fillStyle=trail;ctx.fillRect(x,y,1+random()*2.5,h);
  }
  for(let i=0;i<35;i++){
    const x=random()*512,y=425+random()*87,r=2+random()*17;
    const blob=ctx.createRadialGradient(x,y,0,x,y,r);
    blob.addColorStop(0,"rgba(95,83,62,.21)");blob.addColorStop(1,"rgba(95,83,62,0)");
    ctx.fillStyle=blob;ctx.fillRect(x-r,y-r,2*r,2*r);
  }
  for(const x of [8,170,340,504]) for(const y of [22,253,485]) {
    ctx.fillStyle="#53645e";ctx.beginPath();ctx.arc(x,y,2.4,0,Math.PI*2);ctx.fill();
    ctx.fillStyle="#b1b9b1";ctx.fillRect(x-1.0,y-1.0,1.6,1.0);
  }
  const tex=new THREE.CanvasTexture(c);
  tex.colorSpace=THREE.SRGBColorSpace;
  tex.wrapS=THREE.RepeatWrapping; tex.anisotropy=4;
  return tex;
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

function mountWorkYard(parent: THREE.Object3D, software: boolean, register?: RegisterSolid) {
  const g = new THREE.Group();
  g.name = "saigon-drainage-works";
  parent.add(g);
  const slab = texture("testbus/ow/images/drive-look/slab-map.webp", software);
  const aggregate = texture("testbus/ow/images/q1/concrete_wall_007-map.webp", software);
  const soil = new THREE.MeshStandardMaterial({ map: aggregate, color: "#786751", roughness: .97 });
  const worn = new THREE.MeshStandardMaterial({ map: slab, color: "#8b7761", roughness: .97 });
  const concrete = new THREE.MeshStandardMaterial({ map: aggregate, color: "#8f8980", roughness: .92, side: THREE.DoubleSide });
  // Faded blue-green hoarding and a darker green gate, over galvanized framing.
  const sheet = new THREE.MeshStandardMaterial({ map: hoardingFinish(), vertexColors: true, roughness: .61, metalness: .12, side: THREE.DoubleSide });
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
    const mesh = new THREE.Mesh(corrugatedSheet(length,fenceHeight),sheet);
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
  closedRun(354.7,-51.28,8.3,0);
  closedRun(370.5,-51.28,2.8,0);
  closedRun(354.7,-36.7,14.58,Math.PI/2);
  closedRun(373.3,-36.7,14.58,Math.PI/2);
  closedRun(354.7,-36.7,18.6,0);
  // Same full-height steel on the two closed gate leaves. Slight overlaps eliminate
  // the sightline at the centre seam and between each leaf and the stationary fence.
  const gateX = 362.99, gateZ = -51.273, leafWidth = 3.77;
  for (let i = 0; i < 2; i++) {
    const leafX = gateX+i*(leafWidth-.018);
    const gate = new THREE.Mesh(corrugatedSheet(leafWidth,fenceHeight),gateSheet);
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
    around(364,-51.28,9.32,.095), around(364,-36.7,9.32,.095),
    around(354.7,-43.99,.095,7.31), around(373.3,-43.99,.095,7.31),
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

export function mountCityExtraLots(parent: THREE.Object3D, city: City, surface: CitySurface,
  software: boolean, register?: RegisterSolid): THREE.Group {
  const lots = new THREE.Group();
  lots.name = "saigon-extra-lots";
  parent.add(lots);
  if (canPlaceCityExtraLot(SAIGON_GROVE_PLAZA, city, surface, true)) mountGrove(lots, software, register);
  if (canPlaceCityExtraLot(SAIGON_WORK_SITE, city, surface, false)) mountWorkYard(lots, software, register);
  return lots;
}
