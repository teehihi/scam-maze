import { PECHONIMEX_CHARGING_STRIP } from "./cityAuthoredSiteBounds";
export { PECHONIMEX_CHARGING_STRIP } from "./cityAuthoredSiteBounds";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { City, CityRect } from "./cityGen";
import type { CitySurface } from "./citySurface";
import { rectHitsRealWorld } from "./realWorldFootprint";

/** Narrow west-side strip visible on the left when approaching the station from D32. */
export const CHARGING_BAYS = [
  { slot: "01", x0: 129.25, x1: 132.20, z0: -96.79, z1: -91.59, chargerZ: -94.19 },
  { slot: "02", x0: 129.25, x1: 132.20, z0: -103.03, z1: -97.83, chargerZ: -100.43 },
] as const;
const CHARGER_X = 132.82;
const Y = .147;

export function pechonimexChargingStripClear(city: Pick<City, "buildings" | "water">,
  surface: Pick<CitySurface, "clipGroundOverlay" | "intersectsReservation">,
  protectedSolids: readonly CityRect[]) {
  const r = PECHONIMEX_CHARGING_STRIP;
  const overlap = (b: CityRect) => r.x0 < b.x1 && r.x1 > b.x0 && r.z0 < b.z1 && r.z1 > b.z0;
  if (rectHitsRealWorld(r, 0) || surface.intersectsReservation(r) ||
    city.buildings.some(overlap) || city.water.some(overlap) || protectedSolids.some(overlap)) return false;
  const area = surface.clipGroundOverlay(r).reduce((sum, polygon) => sum + Math.abs(polygon.reduce((a, [x,z], i) => {
    const [nx,nz] = polygon[(i + 1) % polygon.length];
    return a + x * nz - z * nx;
  }, 0)) / 2, 0);
  return area >= (r.x1 - r.x0) * (r.z1 - r.z0) - .01;
}

export function pechonimexChargerCollider(z: number): CityRect {
  return { x0: CHARGER_X - .27, x1: CHARGER_X + .25, z0: z - .41, z1: z + .41 };
}

function panelTexture() {
  const c = document.createElement("canvas");
  c.width = 192; c.height = 256;
  const p = c.getContext("2d")!;
  p.fillStyle = "#122329"; p.fillRect(0, 0, 192, 256);
  const glow = p.createLinearGradient(0, 0, 192, 220);
  glow.addColorStop(0, "#264c53"); glow.addColorStop(1, "#142d34");
  p.fillStyle = glow; p.fillRect(12, 16, 168, 180);
  p.fillStyle = "#d5fff6"; p.textAlign = "center";
  p.font = "bold 29px Arial"; p.fillText("EV CHARGE", 96, 58, 148);
  p.font = "bold 18px Arial"; p.fillText("SẴN SÀNG", 96, 176);
  p.strokeStyle = "#82ded0"; p.lineWidth = 4;
  p.strokeRect(64, 95, 49, 27); p.fillStyle = "#82ded0"; p.fillRect(115, 103, 5, 11); p.fillRect(69, 100, 31, 17);
  p.fillStyle = "#95d5c6"; p.beginPath(); p.arc(96, 225, 7, 0, Math.PI * 2); p.fill();
  const map = new T.CanvasTexture(c); map.colorSpace = T.SRGBColorSpace;
  return map;
}

function markerTexture(slot: string) {
  const c = document.createElement("canvas"); c.width = 256; c.height = 384;
  const p = c.getContext("2d")!; p.textAlign = "center";
  p.fillStyle = "#e3f5e9"; p.font = "bold 94px Arial"; p.fillText("EV",128,121);
  p.font = "bold 62px Arial"; p.fillText(slot,128,315);
  p.strokeStyle = "#e3f5e9"; p.lineWidth = 9; p.lineJoin = "round"; p.lineCap = "round";
  p.beginPath(); p.moveTo(107,165); p.lineTo(107,189); p.lineTo(149,189); p.lineTo(149,165);
  p.moveTo(100,189); p.lineTo(156,189); p.lineTo(150,211);
  p.quadraticCurveTo(146,225,128,225); p.quadraticCurveTo(110,225,106,211); p.closePath();
  p.moveTo(128,225); p.lineTo(128,246); p.stroke();
  const map = new T.CanvasTexture(c); map.colorSpace = T.SRGBColorSpace; return map;
}

function roundedHousing(w: number, h: number, depth: number, r: number) {
  const a = -w / 2, b = w / 2;
  const s = new T.Shape(); s.moveTo(a + r, 0);
  s.lineTo(b-r, 0); s.quadraticCurveTo(b,0,b,r); s.lineTo(b,h-r);
  s.quadraticCurveTo(b,h,b-r,h); s.lineTo(a+r,h); s.quadraticCurveTo(a,h,a,h-r);
  s.lineTo(a,r); s.quadraticCurveTo(a,0,a+r,0);
  return new T.ExtrudeGeometry(s, {depth, bevelEnabled:true, bevelSize:.018, bevelThickness:.013, bevelSegments:2, curveSegments:5});
}

export function mountPechonimexCharging(parent: T.Object3D, city: City, surface: CitySurface, software: boolean,
  protectedSolids: readonly CityRect[], register: (r: CityRect) => void) {
  if (!pechonimexChargingStripClear(city, surface, protectedSolids)) return null;
  const g = new T.Group(); g.name = "pechonimex-ev-charging-west";
  g.position.y = Y;
  const meshes = new Map<T.Material, T.BufferGeometry[]>();
  const mat = (color: string, roughness = .86, metalness = 0) => new T.MeshStandardMaterial({ color, roughness, metalness });
  const slabMap = new T.TextureLoader().load(`${import.meta.env.BASE_URL}assets/testbus/ow/images/drive-look/slab-map.webp`);
  slabMap.colorSpace = T.SRGBColorSpace; slabMap.wrapS = slabMap.wrapT = T.RepeatWrapping;
  slabMap.repeat.set(2, 7); slabMap.anisotropy = software ? 2 : 8;
  const pave = new T.MeshStandardMaterial({ color: "#a0aaa6", map: slabMap, roughness: .97 });
  const bayPaint = mat("#30776c"), linePaint = mat("#d6e8df");
  const shell = mat("#e2e8e2",.44,.19), inset = mat("#1e353b",.71,.14), base = mat("#778486"), black = mat("#141d21");
  const teal = new T.MeshStandardMaterial({ color:"#3db4a0", emissive:"#4ce8cd", emissiveIntensity:.16, roughness:.52 });
  const screenMap = panelTexture();
  const screen = new T.MeshStandardMaterial({ map:screenMap, emissiveMap:screenMap, emissive:"#9deddc", emissiveIntensity:.28, roughness:.55 });
  const add = (geometry: T.BufferGeometry, material: T.Material) => {
    const geo = geometry.index ? geometry.toNonIndexed() : geometry;
    if (geo !== geometry) geometry.dispose();
    // Extrude geometries keep material groups; each merged batch uses a single material.
    geo.clearGroups();
    const list = meshes.get(material) ?? [];
    list.push(geo); meshes.set(material, list);
  };
  const flat = (m: T.Material, x: number, z: number, width: number, length: number, y: number) =>
    add(new T.PlaneGeometry(width,length).rotateX(-Math.PI/2).translate(x,y,z),m);
  const r = PECHONIMEX_CHARGING_STRIP;
  flat(pave,(r.x0+r.x1)/2,(r.z0+r.z1)/2,r.x1-r.x0,r.z1-r.z0,0);
  for (const [i,bay] of CHARGING_BAYS.entries()) {
    const z = bay.chargerZ, w = bay.x1-bay.x0, l = bay.z1-bay.z0, cx = (bay.x0+bay.x1)/2;
    flat(bayPaint,cx,z,w,l,.002);
    for (const x of [bay.x0,bay.x1]) flat(linePaint,x,z,.065,l,.006);
    for (const edge of [bay.z0,bay.z1]) flat(linePaint,cx,edge,w+.065,.065,.006);
    flat(new T.MeshStandardMaterial({ map:markerTexture(bay.slot), transparent:true, depthWrite:false, roughness:.95 }),
      cx,bay.z1-.66,.66,.99,.009);

    // Face diagonally toward the parking stall and the approach from the street.
    const angle = -Math.PI * .39;
    const pose = new T.Matrix4().makeRotationY(angle).setPosition(CHARGER_X,0,z);
    const local = (geo: T.BufferGeometry, m: T.Material, x=0,y=0,d=0) =>
      add(geo.translate(x,y,d).applyMatrix4(pose),m);
    local(roundedHousing(.47,.074,.29,.025),base,0,.016,-.145);
    local(roundedHousing(.37,1.45,.235,.108),shell,0,.069,-.117);
    local(roundedHousing(.278,.68,.018,.048),inset,0,.70,.125);
    local(new T.PlaneGeometry(.216,.288),screen,0,1.131,.157);
    local(roundedHousing(.15,.028,.018,.012),teal,0,1.39,.117);
    local(roundedHousing(.072,.206,.044,.022),black,.146,.705,.136);
    const cable = new T.CatmullRomCurve3([
      [-.14,.84,.137],[-.23,.63,.181],[-.235,.30,.218],[-.13,.22,.255],
      [.013,.275,.244],[.132,.52,.205],[.147,.757,.188],
    ].map(([x,y,d]) => new T.Vector3(x,y,d)));
    local(new T.TubeGeometry(cable, software ? 14 : 22,.015,6,false),black);
    const id = new T.Object3D(); id.name = `pechonimex-charging-pedestal-${i+1}`; id.position.set(CHARGER_X,0,z); g.add(id);
    register(pechonimexChargerCollider(z));
  }
  for (const [material, parts] of meshes) {
    const merged = mergeGeometries(parts, false);
    parts.forEach(p => p.dispose());
    if (!merged) continue;
    const mesh = new T.Mesh(merged, material);
    mesh.receiveShadow = !software;
    mesh.castShadow = !software && (material === shell || material === black || material === inset);
    g.add(mesh);
  }
  parent.add(g);
  return {
    update(night: number) {
      screen.emissiveIntensity = .28 + night * 1.32;
      teal.emissiveIntensity = .16 + night * .96;
    },
    dispose() {
      g.traverse(o => { if (o instanceof T.Mesh) o.geometry.dispose(); });
      for (const m of meshes.keys()) {
        if (m instanceof T.MeshStandardMaterial) m.map?.dispose();
        m.dispose();
      }
      g.removeFromParent();
    },
  };
}
