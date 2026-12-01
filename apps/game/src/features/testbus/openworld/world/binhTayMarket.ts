import * as T from "three";
import { CURB_HEIGHT, rect, type Solid } from "../simulation/boarding";
import { batch, box, label, material, plane, polygon, rod } from "../simulation/scene-kit";
import { createWorldFacadePBR } from "./pbrTextures";

import { BINH_TAY } from "./binhTaySite";
export { BINH_TAY } from "./binhTaySite";

export const MARKET_ASSETS = `${import.meta.env.BASE_URL}assets/saigon/binh-tay/`;
const Y = CURB_HEIGHT;
type P = [number, number, number];
type StallType = "produce" | "cloth" | "bakery" | "meat";

export const BINH_TAY_STALLS: readonly {
  id: string; x: number; z: number; yaw: number; width: number; depth: number;
  kind: StallType; title: string; stock: string;
}[] = [
  { id: "A1", x: -22.28, z: -149.05, yaw: -Math.PI / 2, width: 2.55, depth: 1.50, kind: "cloth", title: "VĨNH PHÁT", stock: "VẢI SỢI · BÁN SỈ" },
  { id: "A2", x: -22.28, z: -141.02, yaw: -Math.PI / 2, width: 2.55, depth: 1.50, kind: "bakery", title: "ĐỒNG KHÁNH", stock: "BÁNH MỨT · TRÀ" },
  { id: "A4", x: -22.28, z: -124.46, yaw: -Math.PI / 2, width: 2.55, depth: 1.50, kind: "cloth", title: "TƯỜNG VÂN", stock: "VẢI · PHỤ LIỆU" },
  { id: "A5", x: -22.28, z: -120.60, yaw: -Math.PI / 2, width: 2.55, depth: 1.50, kind: "bakery", title: "PHÚC HƯNG", stock: "BÁNH · ĐỒ KHÔ" },
  { id: "A6", x: -22.28, z: -116.88, yaw: -Math.PI / 2, width: 2.55, depth: 1.50, kind: "produce", title: "KIM LIÊN", stock: "RAU CỦ · TRÁI CÂY" },
  { id: "B1", x: -29.72, z: -147.42, yaw: Math.PI / 2, width: 2.55, depth: 1.50, kind: "bakery", title: "KIM BIÊN", stock: "BÁNH MỨT · HÀNG KHÔ" },
  { id: "B2", x: -34.76, z: -144.8, yaw: Math.PI / 2, width: 2.55, depth: 1.50, kind: "produce", title: "TÂN HƯNG", stock: "TRÁI CÂY · BÁN SỈ" },
  { id: "B3", x: -29.72, z: -121.4, yaw: Math.PI / 2, width: 2.55, depth: 1.50, kind: "meat", title: "HÀNG THỊT CÔ TƯ", stock: "THỊT TƯƠI · BÁN LẺ" },
  { id: "B4", x: -29.72, z: -116.96, yaw: Math.PI / 2, width: 2.55, depth: 1.50, kind: "cloth", title: "VẠN PHÚC", stock: "VẢI SỢI · ĐỒ MAY" },
  { id: "B5", x: -34.72, z: -119.28, yaw: Math.PI / 2, width: 2.55, depth: 1.50, kind: "produce", title: "THUẬN PHÁT", stock: "RAU CỦ · BÁN SỈ" },
];

const loader = new T.TextureLoader();
function fileTexture(file: string, srgb: boolean) {
  return loader.loadAsync(MARKET_ASSETS + file).then((tex) => {
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.anisotropy = 4;
    tex.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace;
    return tex;
  });
}
function receive(group: T.Group, geometry: T.BufferGeometry, mat: T.Material) {
  const mesh = new T.Mesh(geometry, mat);
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

const lerp = T.MathUtils.lerp;
/**
 * Four tapered tile faces joined at hip edges. Eave tips turn up by changing the surface itself,
 * not by placing detached horns on an otherwise flat slab. Per-metre UVs keep the clay scan
 * consistent on all four faces and at the scale of real overlapping tiles.
 */
function hipRoof(root: T.Group, cx: number, cz: number, w: number, d: number, eave: number, rise: number, upturn: number,
  tile: T.Material, trim: T.Material, ridge: T.Material) {
  const alongZ = d >= w, dx = w / 2, dz = d / 2;
  const tip = Math.min(0.42 * Math.min(w, d), Math.abs(w - d) * 0.25 + 0.18);
  const tx = alongZ ? 0 : tip, tz = alongZ ? tip : 0;
  const corners: [number, number][] = [[-dx, -dz], [dx, -dz], [dx, dz], [-dx, dz]];
  const upper: [number, number][] = [[-tx, -tz], [tx, -tz], [tx, tz], [-tx, tz]];
  const pn: number[] = [], uvs: number[] = [], is: number[] = [];
  const trimAlong = (points: P[], r: number) => {
    const path = new T.CatmullRomCurve3(points.map(([x, y, z]) => new T.Vector3(x, y, z)));
    receive(root, new T.TubeGeometry(path, Math.max(8, points.length - 1), r, 5, false), trim);
  };
  for (let side = 0; side < 4; side++) {
    const a = corners[side], b = corners[(side + 1) % 4];
    const ua = upper[side], ub = upper[(side + 1) % 4];
    const width = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const avgRun = Math.hypot((a[0] + b[0] - ua[0] - ub[0]) / 2, (a[1] + b[1] - ua[1] - ub[1]) / 2, rise);
    const slices = Math.max(8, Math.ceil(width / 0.55)), runs = 5;
    const off = pn.length / 3;
    const eavePath: P[] = [];
    for (let j = 0; j <= runs; j++) for (let i = 0; i <= slices; i++) {
      // A very small edge trim is geometric silhouette, not thousands of individual tile meshes.
      const u = i / slices, v = j / runs;
      const x = cx + lerp(lerp(a[0], b[0], u), lerp(ua[0], ub[0], u), v);
      const z = cz + lerp(lerp(a[1], b[1], u), lerp(ua[1], ub[1], u), v);
      const y = eave + rise * (0.62 * v + 0.38 * v * v) + upturn * ((2 * u - 1) ** 12) * ((1 - v) ** 2);
      pn.push(x, y, z);
      uvs.push((u * width) / 1.62, v * avgRun / 1.48);
      if (j === 0) eavePath.push([x, y + 0.025, z]);
      if (i < slices && j < runs) {
        const q = off + j * (slices + 1) + i;
        is.push(q, q + slices + 1, q + 1, q + 1, q + slices + 1, q + slices + 2);
      }
    }
    // The hips use a continuous ochre cap. Curvature is shared with the rendered tile faces.
    trimAlong(eavePath, 0.054);
    const hip: P[] = [];
    for (let j = 0; j <= runs; j++) {
      const v = j / runs;
      hip.push([cx + lerp(a[0], ua[0], v), eave + rise * (0.62 * v + 0.38 * v * v) + upturn * (1 - v) ** 2 + 0.024, cz + lerp(a[1], ua[1], v)]);
    }
    trimAlong(hip, 0.074);
  }
  const roof = new T.BufferGeometry();
  roof.setAttribute("position", new T.Float32BufferAttribute(pn, 3));
  roof.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
  roof.setIndex(is);
  roof.computeVertexNormals();
  receive(root, roof, tile);
  if (tip > 0.05) rod(root, [cx - tx, eave + rise + 0.055, cz - tz], [cx + tx, eave + rise + 0.055, cz + tz], 0.124, ridge, 0.1, 6);
}

function plaque(title: string, subtitle: string, dark = "#51291c") {
  return label(384, 104, (ctx) => {
    ctx.fillStyle = dark; ctx.fillRect(0, 0, 384, 104);
    ctx.strokeStyle = "#d0a65f"; ctx.lineWidth = 2; ctx.strokeRect(3, 3, 378, 98);
    ctx.fillStyle = "#f8e7b7"; ctx.textAlign = "center";
    ctx.font = "700 35px Georgia, serif"; ctx.fillText(title, 192, 49, 359);
    ctx.font = "600 15px system-ui"; ctx.fillText(subtitle, 192, 81, 350);
  });
}

// Painted wholesale shopboards use stacked typography and alternating enamel stocks, unlike
// the historic wood signs on the exterior. All business names here are game fixtures.
function vendorBoard(stall: typeof BINH_TAY_STALLS[number], i: number) {
  const schemes = [
    { paper: "#eae3cb", ink: "#8e2119", line: "#ab6c46" },
    { paper: "#e7e4dc", ink: "#2f4148", line: "#7a8476" },
    { paper: "#e4cf8e", ink: "#6c3926", line: "#8d6643" },
  ];
  const { paper, ink, line } = schemes[(i + Number(stall.id.startsWith("B"))) % schemes.length];
  return label(384, 96, (ctx) => {
    ctx.fillStyle = paper; ctx.fillRect(0, 0, 384, 96);
    ctx.strokeStyle = line; ctx.lineWidth = 2; ctx.strokeRect(4, 4, 376, 88);
    ctx.fillStyle = ink; ctx.fillRect(11, 11, 45, 74);
    ctx.fillStyle = paper; ctx.textAlign = "center"; ctx.font = "700 19px Arial";
    ctx.fillText(stall.id, 33.5, 55, 38);
    ctx.fillStyle = ink; ctx.font = "800 33px Arial";
    ctx.fillText(stall.title, 215, 45, 300);
    ctx.font = "700 15px Arial";
    ctx.fillText(stall.stock, 215, 72, 294);
  });
}

function clockFace() {
  return label(256, 256, (ctx) => {
    ctx.clearRect(0, 0, 256, 256);
    ctx.fillStyle = "#dcd5b5"; ctx.fillRect(0, 0, 256, 256);
    const circle = (rad: number, fill: string) => {
      ctx.beginPath(); ctx.arc(128, 128, rad, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill();
    };
    circle(121, "#3b4f49"); circle(113, "#c9d2ba"); circle(103, "#a6bdaf");
    ctx.fillStyle = "#334641"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = "700 25px Georgia";
    for (let n = 1; n <= 12; n++) {
      const a = n * Math.PI / 6;
      ctx.fillText(String(n), 128 + Math.sin(a) * 78, 128 - Math.cos(a) * 78);
    }
    ctx.strokeStyle = "#263b36"; ctx.lineCap = "round";
    for (const [angle, len, width] of [[4.19, 83, 5], [4.56, 54, 8]]) {
      ctx.beginPath(); ctx.moveTo(128, 128);
      ctx.lineTo(128 + Math.sin(angle) * len, 128 - Math.cos(angle) * len);
      ctx.lineWidth = width; ctx.stroke();
    }
    circle(7, "#30443e");
  });
}

function fretPanel(root: T.Group, x: number, y: number, z: number, yaw: number, w: number, h: number, cream: T.Material, lattice: T.Material) {
  const g = new T.Group();
  root.add(g);
  g.position.set(x, y, z);
  g.rotation.y = yaw;
  box(g, [0, 0, -0.018], [w, h, 0.045], lattice, false);
  const step = 0.13;
  const rows = Math.floor(h / step), cols = Math.floor(w / step);
  for (let r = 0; r < rows; r++) {
    const ry = (r - (rows - 1) / 2) * step;
    box(g, [0, ry, 0.01], [w, 0.024, 0.044], cream, false);
    for (let c = 0; c < cols; c++) if ((r + c) % 3 !== 2) {
      box(g, [(c - (cols - 1) / 2) * step, ry + 0.058, 0.01], [0.023, 0.115, 0.044], cream, false);
    }
  }
  for (const sx of [-1, 1]) box(g, [sx * w / 2, 0, 0.012], [0.032, h, 0.05], cream, false);
}

// Compact recreation: the clock gate and an accessible ring around the open memorial court,
// rather than squeezing the IRL 25,000 m² site over the authored road and source-game POIs.
export function buildBinhTayHall(root: T.Group, solids: Solid[]) {
  const { x0, x1, z0, z1, entry, court, sideEntrances } = BINH_TAY;
  const group = new T.Group();
  group.name = "BinhTay-hall";
  root.add(group);
  const gold = createWorldFacadePBR("painted_plaster_wall", "#dcab69", 2.7, 0.79, 0.86);
  const ivory = material(0xe7cc96, 0.73);
  const carved = material(0xc58e4b, 0.84);
  const damp = createWorldFacadePBR("concrete_wall_007", "#a9a399", 1.8, 0.65, 0.95);
  const redBeam = material(0x713a2b, 0.69, 0.19);
  const lattice = material(0x29362e, 0.83);
  const roofCladding = new T.MeshStandardMaterial({ color: 0x976044, roughness: 0.88, side: T.DoubleSide });
  const tileEdge = material(0xb99050, 0.75, 0.02);
  const ridge = material(0x744632, 0.78, 0.04);
  const terrazzo = material(0xaaa89a, 0.68, 0.015);
  const plaza = material(0xb9afa1, 0.85);
  const steel = material(0x4a5050, 0.43, 0.5);
  const stepBorder = material(0x733e31, 0.78);

  const slab = (xa: number, xb: number, za: number, zb: number, y: number, mat: T.Material, repeat: number) => {
    const geometry = new T.PlaneGeometry(xb - xa, zb - za);
    geometry.rotateX(-Math.PI / 2);
    geometry.translate((xa + xb) / 2, y, (za + zb) / 2);
    const uv = geometry.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (xb - xa) * uv.getX(i) / repeat, (zb - za) * uv.getY(i) / repeat);
    return receive(group, geometry, mat);
  };
  slab(x0 - 0.02, x1 + 0.75, z0, z1, Y + 0.011, terrazzo, 2.05);
  slab(court.x0, court.x1, court.z0, court.z1, Y + 0.018, createWorldFacadePBR("concrete_wall_007", "#b4aca0", 1.8, 0.55, 0.84), 2.05);
  slab(x1, -18.85, z0 + 0.15, z1 - 0.15, Y + 0.022, plaza, 2.3);
  for (const x of [court.x0 + 0.12, court.x1 - 0.12, -26.02, -23.97]) {
    slab(x - 0.045, x + 0.045, z0 + 0.38, z1 - 0.38, Y + 0.016, stepBorder, 1);
  }

  const walls = (x: number, a: number, b: number, h: number, thick: number, face = gold, solid = true) => {
    box(group, [x, Y + h / 2, (a + b) / 2], [thick, h, b - a], face);
    box(group, [x, Y + 0.19, (a + b) / 2], [thick + 0.055, 0.36, b - a], damp, false);
    if (solid) solids.push(rect(x, (a + b) / 2, thick, b - a));
  };
  walls(x0 + 0.22, z0, z1, 4.55, 0.42);
  for (const z of [z0 + 0.18, z1 - 0.18]) {
    box(group, [(x0 + x1) / 2, Y + 2.27, z], [x1 - x0, 4.54, 0.34], gold);
    box(group, [(x0 + x1) / 2, Y + 0.2, z], [x1 - x0, 0.4, 0.37], damp, false);
    solids.push(rect((x0 + x1) / 2, z, x1 - x0, 0.34));
  }

  const openings = [
    { z: sideEntrances[0], half: 1.50 }, { z: entry, half: 2.46 },
    { z: -130, half: 1.72 }, { z: sideEntrances[1], half: 1.59 },
  ];
  let last = z0;
  for (const { z, half } of openings) {
    walls(x1, last, z - half, 3.78, 0.45);
    for (const side of [-1, 1]) {
      const pz = z + side * (half + 0.125);
      box(group, [x1 + 0.014, Y + 1.77, pz], [0.63, 3.54, 0.31], carved, false);
      box(group, [x1 + 0.025, Y + 3.57, pz], [0.71, 0.24, 0.41], ivory, false);
      box(group, [x1 + 0.014, Y + 0.22, pz], [0.74, 0.4, 0.41], damp, false);
    }
    if (z !== entry) box(group, [x1, Y + 3.73, z], [0.64, 0.34, 2 * half + 0.78], ivory, false);
    last = z + half;
  }
  walls(x1, last, z1, 3.78, 0.45);
  box(group, [x1, Y + 4.08, (z0 + z1) / 2], [0.64, 0.54, z1 - z0], gold);
  box(group, [x1 + 0.06, Y + 4.30, (z0 + z1) / 2], [0.68, 0.13, z1 - z0], ivory, false);
  box(group, [x1 + 0.05, Y + 3.95, (z0 + z1) / 2], [0.69, 0.08, z1 - z0], carved, false);

  // Repeated decorative ventilation panels and rain shutters above the ground-floor counters.
  for (let z = z0 + 2; z < z1 - 1.5; z += 2.22) {
    if (Math.abs(z - entry) < 3.7) continue;
    fretPanel(group, x1 + 0.34, Y + 4.65, z, Math.PI / 2, 0.70, 0.46, ivory, lattice);
    box(group, [x1 + 0.22, Y + 4.63, z + 0.78], [0.21, 0.69, 0.13], carved, false);
  }
  box(group, [x1, Y + 4.67, (z0 + z1) / 2], [0.42, 0.63, z1 - z0], gold, false);

  // Two-tier street gables leave the recessed sign and main entrance exposed. The connecting
  // roof is pushed behind the tower, so no eave intersects the clock portal in an oblique view.
  const roofZ = (z0 + z1) / 2;
  const d = z1 - z0 + 0.70;
  const gateHalf = 3.54;
  for (const [a, b] of [[z0 - 0.27, entry - gateHalf], [entry + gateHalf, z1 + 0.27]]) {
    const cz = (a + b) / 2;
    const length = b - a;
    hipRoof(group, -23.81, cz, 10.38, length, 4.86, 1.83, 0.38, roofCladding, tileEdge, ridge);
    box(group, [-23.86, 6.68, cz], [1.76, 0.39, length - 1.04], redBeam, false);
    hipRoof(group, -23.86, cz, 2.46, length - 0.36, 6.88, 0.72, 0.25, roofCladding, tileEdge, ridge);
  }
  hipRoof(group, -26.04, entry, 5.82, 2 * gateHalf + 0.22, 4.83, 1.92, 0.25, roofCladding, tileEdge, ridge);
  hipRoof(group, -36.33, roofZ, 4.82, d, 4.70, 1.31, 0.25, roofCladding, tileEdge, ridge);
  hipRoof(group, -30.91, (z0 + court.z0) / 2, 7.70, court.z0 - z0 + 0.12, 4.73, 1.43, 0.24, roofCladding, tileEdge, ridge);
  hipRoof(group, -30.91, (court.z1 + z1) / 2, 7.70, z1 - court.z1 + 0.1, 4.73, 1.43, 0.24, roofCladding, tileEdge, ridge);

  // The lower tiled visor marks wholesale shop bays at the street edge, as at the real main gate.
  // The dimensions keep all props behind the existing kerb/sidewalk line.
  const visor = (a: number, b: number) => {
    const v = new T.BufferGeometry();
    v.setAttribute("position", new T.Float32BufferAttribute([
      -20.06, 3.70, a, -18.84, 3.22, a, -20.06, 3.70, b, -18.84, 3.22, b,
    ], 3));
    v.setAttribute("uv", new T.Float32BufferAttribute([0, 0, 0, 0.86, (b-a)/1.62, 0, (b-a)/1.62, 0.86], 2));
    v.setIndex([0, 2, 1, 2, 3, 1]);
    v.computeVertexNormals();
    receive(group, v, roofCladding);
    const gutter = box(group, [-18.85, 3.211, (a+b)/2], [0.081, 0.102, b-a], ridge, false);
    gutter.receiveShadow = true;
  };
  visor(z0 - 0.15, entry - 3.54);
  visor(entry + 3.54, z1 + 0.15);

  const shutterA = material(0x687471, 0.59, 0.33);
  const shutterB = material(0x73716a, 0.65, 0.29);
  const shutterRib = material(0x565b56, 0.65, 0.32);
  const storefrontBack = material(0x443e30, 0.89, 0.02);
  const shutters = [
    { z: -149.1, sign: "VẢI SỢI", code: "A1", painted: shutterA },
    { z: -141.35, sign: "TẠP HÓA", code: "A2", painted: shutterB },
    { z: -125.60, sign: "VĨNH PHÁT", code: "A4", painted: shutterA },
    { z: -121.55, sign: "BÁNH MỨT", code: "A5", painted: shutterB },
    { z: -117.50, sign: "TRÁI CÂY", code: "A6", painted: shutterA },
    { z: -109.65, sign: "ĐỒ KHÔ", code: "A7", painted: shutterB },
  ];
  // Keep the repeated opaque shutter ribs in three local material batches. Sign maps
  // are unique, so leave them in the parent instead of copying their geometry.
  const streetShutters = new T.Group();
  const serviceShutters = new T.Group();
  const endShutters = new T.Group();
  group.add(streetShutters, serviceShutters, endShutters);
  for (const { z, sign, code, painted } of shutters) {
    box(streetShutters, [x1 + 0.244, 1.53, z], [0.096, 2.72, 2.58], storefrontBack, false);
    box(streetShutters, [x1 + 0.306, 1.39, z], [0.050, 2.40, 2.38], painted, false);
    for (let i = 0; i < 14; i++) box(streetShutters, [x1 + 0.341, 0.30 + i * 0.167, z], [0.024, 0.024, 2.36], shutterRib, false);
    for (const side of [-1, 1]) box(streetShutters, [x1 + 0.339, 1.55, z + side * 1.22], [0.09, 2.70, 0.063], ivory, false);
    plane(group, [x1 + 0.315, 2.79, z], [2.34, 0.32], plaque(`${code} · ${sign}`, "CHỢ BÌNH TÂY"), Math.PI / 2);
  }

  // Recessed storeroom doors, brick-sized trims and cross ties give a plausible interior back
  // wall; the playable north passage ends at that wall, not a fictitious stairs-to-nowhere prop.
  for (const z of [-147, -143.1, -137.4, -130.0, -122.6, -118.2, -111.15]) {
    box(serviceShutters, [x0 + 0.45, 1.67, z], [0.12, 2.80, 2.9], storefrontBack, false);
    box(serviceShutters, [x0 + 0.52, 1.58, z], [0.05, 2.63, 2.63], shutterB, false);
    for (let i = 0; i < 12; i++) box(serviceShutters, [x0 + 0.56, 0.35 + i * 0.205, z], [0.021, 0.025, 2.62], shutterRib, false);
  }
  for (const [edgeZ, toInterior] of [[z0, 1], [z1, -1]]) {
    for (const [i, xx] of [-34.8, -29.1, -23.3].entries()) {
      const z = (offset: number) => edgeZ + toInterior * offset;
      box(endShutters, [xx, 1.55, z(0.38)], [2.70, 2.58, 0.15], storefrontBack, false);
      box(endShutters, [xx, 1.52, z(0.47)], [2.48, 2.42, 0.046], i === 1 ? shutterB : shutterA, false);
      for (let rib = 0; rib < 12; rib++) {
        box(endShutters, [xx, 0.37 + rib * 0.198, z(0.5)], [2.46, 0.020, 0.027], shutterRib, false);
      }
      box(endShutters, [xx, 2.93, z(0.44)], [2.79, 0.19, 0.18], ivory, false);
      for (const sx of [-1, 1]) box(endShutters, [xx + sx * 1.265, 1.52, z(0.51)], [0.036, 2.46, 0.035], steel, false);
      box(endShutters, [xx, 0.32, z(0.537)], [0.13, 0.037, 0.046], steel, false);
    }
  }

  for (const shutters of [streetShutters, serviceShutters, endShutters]) batch(shutters);

  // The street-facing 13.1 m clock gate: wide lower eave, pale lattice, four clock faces and a
  // small tiled upper roof. Portal is physically open at ground height.
  const tx = -21.96;
  for (const sign of [-1, 1]) {
    const gz = entry + sign * 2.67;
    box(group, [tx + 0.08, 2.18, gz], [4.75, 4.35, 0.77], gold);
    box(group, [tx + 0.08, 0.38, gz], [4.86, 0.51, 0.84], damp, false);
    box(group, [tx + 0.08, 4.23, gz], [4.79, 0.26, 0.89], ivory, false);
    solids.push(rect(tx + 0.08, gz, 4.75, 0.77));
  }
  box(group, [tx, 5.76, entry], [4.77, 2.83, 5.43], gold);
  box(group, [tx, 6.98, entry], [4.92, 0.26, 5.57], carved, false);
  box(group, [tx, 7.22, entry], [5.00, 0.22, 5.82], ivory, false);
  for (const pz of [-2.13, -0.72, 0.72, 2.13]) {
    fretPanel(group, tx + 2.396, 6.78, entry + pz, Math.PI / 2, 0.92, 0.61, ivory, lattice);
  }
  hipRoof(group, tx, entry, 6.81, 7.12, 7.35, 1.55, 0.44, roofCladding, tileEdge, ridge);
  box(group, [tx, 8.65, entry], [3.62, 1.15, 3.78], gold);
  box(group, [tx, 8.75, entry], [3.76, 0.22, 4.02], ivory, false);
  box(group, [tx, 9.81, entry], [3.35, 2.64, 3.54], gold);
  const clock = clockFace();
  const clockDisk = new T.CircleGeometry(0.68, 30);
  for (let i = 0; i < 4; i++) {
    const yaw = i * Math.PI / 2, vx = Math.sin(yaw), vz = Math.cos(yaw);
    const p = i % 2 ? 1.685 : 1.782;
    const dial = new T.Mesh(clockDisk, clock);
    group.add(dial);
    dial.position.set(tx + vx * p, 9.78, entry + vz * p);
    dial.rotation.y = yaw;
    const band = new T.Mesh(new T.TorusGeometry(0.717, 0.031, 6, 30), ivory);
    band.position.copy(dial.position); band.rotation.y = yaw; group.add(band);
    for (const u of [-1.13, 1.13]) fretPanel(group, tx + vx * p + vz * u, 9.8, entry + vz * p - vx * u, yaw, 0.60, 1.43, ivory, lattice);
  }
  box(group, [tx, 11.16, entry], [4.47, 0.21, 4.64], ivory);
  box(group, [tx, 11.33, entry], [4.65, 0.12, 4.87], carved, false);
  hipRoof(group, tx, entry, 4.85, 5.11, 11.43, 1.52, 0.40, roofCladding, tileEdge, ridge);
  const pearl = new T.Mesh(new T.SphereGeometry(0.14, 8, 6), tileEdge);
  pearl.position.set(tx, 13.15, entry);
  group.add(pearl);
  for (const side of [-1, 1]) {
    const curl = new T.Mesh(new T.TorusGeometry(0.24, 0.047, 6, 13, Math.PI * 1.28), ridge);
    curl.position.set(tx, 13.05, entry + side * 0.37);
    curl.rotation.set(Math.PI * 0.06, Math.PI / 2, side * 0.72);
    group.add(curl);
  }

  // Front sign and blue glazed pediment, simplified relief instead of reusing the photograph.
  const mosaic = plaque("雙龍朝珠", "LƯỠNG LONG CHẦU CHÂU", "#36566b");
  const sx = tx + 2.48;
  polygon(group, [[sx, 5.51, entry - 2.27], [sx, 5.51, entry + 2.27], [sx, 6.82, entry]].reverse() as P[], carved);
  plane(group, [sx + 0.035, 5.93, entry], [2.49, 0.70], mosaic, Math.PI / 2);
  for (const sign of [-1, 1]) rod(group, [sx + 0.045, 5.48, entry + sign * 2.31], [sx + 0.044, 6.86, entry], 0.078, ivory, 0.078, 5);
  plane(group, [tx + 2.43, 4.94, entry], [4.28, 0.80], plaque("CHỢ BÌNH TÂY", "平西市場 · 1928"), Math.PI / 2);
  plane(group, [x1 + 0.26, 3.13, -130], [2.58, 0.49], plaque("SẠP A3 · CÔ BA", "BÌNH TÂY", "#542d23"), Math.PI / 2);
  for (const [i, z] of sideEntrances.entries()) {
    plane(group, [x1 + 0.34, 3.79, z], [2.7, 0.43], plaque(i ? "CỬA SỐ 3" : "CỬA SỐ 2", "CHỢ BÌNH TÂY"), Math.PI / 2);
  }

  // The court wall stays open along the east walkway. Only columns block the shopper.
  for (const x of [court.x0 - 0.15, court.x1 + 0.10]) {
    for (const z of [court.z0 - 0.25, -134.04, -129.63, court.z1 + 0.04]) {
      if (x > -30 && z === -134.04) continue; // main 4 m access, aligned with clock-gate axis
      box(group, [x, 2.36, z], [0.28, 4.45, 0.31], gold);
      box(group, [x, 0.34, z], [0.43, 0.33, 0.48], damp, false);
      box(group, [x, 4.46, z], [0.51, 0.13, 0.53], ivory, false);
      solids.push(rect(x, z, 0.32, 0.34));
    }
    box(group, [x, 4.51, (court.z0 + court.z1) * 0.5], [0.44, 0.30, court.z1 - court.z0 + 0.45], redBeam, false);
  }
  // Glazed memorial enclosure: stone railing, rust-bronze vessel, framed planting in the sky court.
  const courtX = -31.1, courtZ = -132.0;
  const stone = createWorldFacadePBR("concrete_wall_007", "#c7c1af", 0.9, 0.42, 0.73);
  const bronze = material(0x4f4c35, 0.46, 0.52);
  const earth = material(0x6b6655, 0.96);
  for (const [w, h, dy] of [[2.7, 0.17, 0.085], [2.37, 0.15, 0.245], [1.94, 0.25, 0.44]]) {
    box(group, [courtX, Y + dy, courtZ], [w, h, w * 1.19], stone);
  }
  box(group, [courtX, Y + 1.21, courtZ - 0.47], [0.56, 1.6, 0.32], stone);
  plane(group, [courtX + 0.288, 1.70, courtZ - 0.47], [0.28, 0.60], plaque("1928", "QUÁCH ĐÀM", "#565142"), Math.PI / 2);
  const urn = new T.Mesh(new T.LatheGeometry([
    new T.Vector2(0.05, 0), new T.Vector2(0.17, 0.06), new T.Vector2(0.14, 0.14),
    new T.Vector2(0.24, 0.22), new T.Vector2(0.29, 0.39), new T.Vector2(0.23, 0.53),
    new T.Vector2(0.32, 0.57), new T.Vector2(0.31, 0.60),
  ], 18), bronze);
  urn.position.set(courtX + 0.35, Y + 0.565, courtZ + 0.48);
  group.add(urn);
  for (const x of [-1.06, 1.06]) for (const z of [-1.1, 1.1]) {
    box(group, [courtX + x, Y + 0.75, courtZ + z], [0.19, 0.78, 0.19], stone);
    const cap = new T.Mesh(new T.SphereGeometry(0.118, 8, 5), stone);
    cap.position.set(courtX + x, Y + 1.2, courtZ + z); group.add(cap);
  }
  for (const x of [-1.06, 1.06]) if (x < 0) box(group, [courtX + x, Y + 0.87, courtZ], [0.10, 0.30, 2.19], stone);
  for (const z of [-1.1, 1.1]) box(group, [courtX, Y + 0.87, courtZ + z], [2.1, 0.30, 0.10], stone);
  solids.push(rect(courtX, courtZ, 2.73, 3.26));
  for (const x of [-33.12, -28.55]) for (const z of [-127.61, -137.17]) {
    box(group, [x, Y + 0.20, z], [0.92, 0.40, 0.88], stone);
    box(group, [x, Y + 0.405, z], [0.80, 0.017, 0.77], earth, false);
    solids.push(rect(x, z, 0.92, 0.88));
  }

  // Cable trays, trusses, warm-white tubes, and compact ceiling spill; no new per-frame lights.
  const tubeWhite = new T.MeshBasicMaterial({ color: 0xfaedcf, toneMapped: false });
  const spillWhite = new T.MeshStandardMaterial({ color: 0xd4ba8b, emissive: 0xe3c78b, emissiveIntensity: 0.2, roughness: 0.75 });
  for (const z of [-148.5, -144.0, -139.0, -134.3, -129.4, -124.4, -119.4, -114.4, -109.6]) {
    box(group, [-23.85, 4.36, z], [8.68, 0.13, 0.12], redBeam, false);
    box(group, [-24.68, 3.66, z], [0.13, 0.07, 1.50], steel, false);
    box(group, [-24.68, 3.618, z], [0.086, 0.033, 1.37], tubeWhite, false);
    box(group, [-24.68, 3.66, z], [0.19, 0.049, 1.59], spillWhite, false);
    for (const d of [-1, 1]) rod(group, [-24.68, 3.68, z + d * 0.57], [-24.68, 4.45, z + d * 0.57], 0.012, steel, 0.012, 5);
  }
  return {
    group,
    async applyFinishes(signal?:AbortSignal) {
      const [roof, normals, floor] = await Promise.allSettled([
        fileTexture("roof.webp", true), fileTexture("roof-normal.webp", false), fileTexture("terrazzo.webp", true),
      ]);
      if(signal?.aborted){
        for(const result of [roof,normals,floor])if(result.status==="fulfilled")result.value.dispose();
        return;
      }
      if (roof.status === "fulfilled") {
        roofCladding.map = roof.value;
        roofCladding.color.set(0xd4ac97);
      }
      if (normals.status === "fulfilled") {
        roofCladding.normalMap = normals.value;
        roofCladding.normalScale.setScalar(0.69);
      }
      roofCladding.needsUpdate = true;
      if (floor.status === "fulfilled") {
        terrazzo.map = floor.value;
        terrazzo.color.set(0xaaa595);
        terrazzo.needsUpdate = true;
      }
    },
    signStalls(props: T.Group) {
      const backing = material(0x6f6a5c, 0.71, 0.15);
      const zAxis = new T.Vector3(0, 0, 1), yAxis = new T.Vector3(0, 1, 0);
      const hangers = new T.InstancedMesh(new T.CylinderGeometry(0.009, 0.009, 1.52, 5), steel, BINH_TAY_STALLS.length * 2);
      const trs = new T.Matrix4(), unit = new T.Vector3(1, 1, 1);
      const location = new T.Vector3(), orientation = new T.Quaternion();
      for (const [i, stall] of BINH_TAY_STALLS.entries()) {
        const yaw = stall.yaw, face = zAxis.clone().applyAxisAngle(yAxis, yaw);
        const x = stall.x + 0.42 * face.x;
        const z = stall.z + 0.42 * face.z;
        const height = 2.75 + (i % 3) * 0.075;
        const sign = box(props, [x, height, z], [2.13, 0.43, 0.035], backing, false);
        sign.rotation.y = yaw;
        plane(props, [x + face.x * 0.019, height, z + face.z * 0.019], [2.10, 0.405], vendorBoard(stall, i), yaw);
        const mountY = 4.53;
        const span = mountY - height - 0.213;
        for (const side of [-1, 1]) {
          location.set(x + side * face.z * 0.82, height + 0.213 + span * 0.5, z - side * face.x * 0.82);
          unit.y = span / 1.52;
          hangers.setMatrixAt(i * 2 + Number(side > 0), trs.compose(location, orientation, unit));
        }
      }
      hangers.computeBoundingSphere();
      props.add(hangers);
    },
  };
}
