import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { CityRect } from "./cityGen";
import type { CitySurface } from "./citySurface";
import { sidewalkWidthOf } from "./roadSpec";
import type { SaigonRoadGraph } from "../testbus/openworld/traffic/roadGraph";
import type { CrosswalkSpec } from "../testbus/openworld/traffic/types";

const POLE_RADIUS = .045;
const FOOT_RADIUS = .095;
const PLATE_W = .72;
const PLATE_H = .39;
const PLATE_THICKNESS = .032;
const PLATE_FACE_RIM = .0035;
const PLATE_GAP = POLE_RADIUS - .008;
const PLATE_OFFSET = PLATE_W / 2 + PLATE_GAP;
const UPPER_PLATE_CENTER = 2.76;
const POLE_TOP = UPPER_PLATE_CENTER + PLATE_H / 2 + .015;
const CURB_TOP = .159;
const CELL = 64;
const BLUE = "#174f95";
const PLATE_EDGE = "#919fac";
const POLE_RED = "#b7322c";
const POLE_IVORY = "#e8e2d4";
const RAW_METAL = "#a7adb1";
const BANDS = [0,.38,.78,1.17,1.57,1.97,2.38,POLE_TOP] as const;
const ENAMEL_TILE_HEIGHT_M = .57;

type Surface = Pick<CitySurface,"segments"|"onSurface"|"onSidewalkFootprint"|"intersectsReservation">;
type SignGraph = Pick<SaigonRoadGraph,"intersections"|"edges"|"crosswalks">;
type Axis = "ew" | "ns";
type Point = { x: number; z: number };
type Blade = { name: string; axis: Axis; direction: number };
type CornerRoad = { name: string; width: number; sidewalk: number };

export interface StreetNameSign extends Point {
  junctionId: string;
  footprint: CityRect;
  blades: readonly [Blade, Blade];
}

const boundsAt = (x: number,z: number, r: number): CityRect => ({ x0:x-r,x1:x+r,z0:z-r,z1:z+r });
const overlaps = (a: CityRect, b: CityRect, margin: number) =>
  a.x0 < b.x1+margin && a.x1 > b.x0-margin && a.z0 < b.z1+margin && a.z1 > b.z0-margin;

/** Keep the proper name from the map, never a telemetry suffix such as “· nối Bus 06”. */
export function streetSignName(raw: string) {
  const name = (raw.normalize("NFC").split("·")[0] ?? "").trim().replace(/^(?:đường|đại lộ|phố đi bộ)\s+/iu,"").trim();
  if (!name || !/\p{L}/u.test(name) && !/^\d+\s*\/\s*\d+$/u.test(name)) return null;
  if (/^(?:đường|hẻm|nút giao|ngã ba|ngã tư|đầu phố|cuối phố|cty(?:n|_|\b)|street\b|road\b|connector\b|unnamed\b|unknown\b)/iu.test(name)) return null;
  if (!/^[\p{L}\p{M}\d\s'’./-]+$/u.test(name)) return null;
  return name.toLocaleUpperCase("vi-VN");
}

function distanceToCrosswalk(x: number,z: number, w: CrosswalkSpec) {
  const dx = w.b.x - w.a.x, dz = w.b.z - w.a.z;
  const u = T.MathUtils.clamp(((x-w.a.x)*dx+(z-w.a.z)*dz) / Math.max(dx*dx+dz*dz, .0001), 0, 1);
  return Math.hypot(x - w.a.x - u * dx, z - w.a.z - u * dz);
}

function makeBladeFootprint(x: number,z: number, blade: Blade): CityRect {
  const extent = PLATE_W+PLATE_GAP;
  if (blade.axis === "ew") return { x0: Math.min(x,x+extent*blade.direction), x1: Math.max(x,x+extent*blade.direction), z0:z-.04,z1:z+.04 };
  return { x0:x-.04,x1:x+.04, z0:Math.min(z,z+extent*blade.direction),z1:Math.max(z,z+extent*blade.direction) };
}

function locateRoad(segments: readonly Surface["segments"][number][], center: Point, name: string): CornerRoad | null {
  let nearest: CornerRoad | null = null;
  let minDistance = Infinity;
  for (const s of segments) {
    const dx = center.x-s.a[0], dz = center.z-s.a[1];
    const along = dx*s.ux + dz*s.uz;
    if (along < -.12 || along > s.length+.12) continue;
    const cross = Math.abs(dx*s.uz - dz*s.ux);
    if (cross > .7 || cross >= minDistance) continue;
    minDistance = cross;
    nearest = { name, width: s.street.widthM, sidewalk: sidewalkWidthOf(s.street) };
  }
  return nearest;
}

/**
 * The vehicle graph establishes that this is an actual named junction, while the
 * *rendered* Saigon pavement determines placement. Never infer a road sign from
 * a block label, a portal/end node or the midblock pedestrian-only signal.
 */
export function layoutStreetNameSigns(
  graph: SignGraph,
  intersectionIds: readonly string[],
  surface: Surface,
  solids: readonly CityRect[] = [],
): StreetNameSign[] {
  const wanted = new Set(intersectionIds);
  const roadNames = new Map<string, Record<Axis, Set<string>>>();
  for (const edge of graph.edges.values()) {
    const name = streetSignName(edge.streetName);
    if (!name) continue;
    for (const id of [edge.fromNode, edge.toNode]) {
      if (!wanted.has(id)) continue;
      const roads = roadNames.get(id) ?? { ew: new Set<string>(), ns: new Set<string>() };
      roads[edge.axis].add(name);
      roadNames.set(id, roads);
    }
  }
  const result: StreetNameSign[] = [];
  const namedSegments = new Map<string, Surface["segments"]>();
  for (const seg of surface.segments) {
    if (seg.street.klass === "alley" || seg.street.klass === "bridge") continue;
    const name = streetSignName(seg.street.name);
    if (!name) continue;
    const key = `${Math.abs(seg.ux) > Math.abs(seg.uz) ? "ew" : "ns"}:${name}`;
    const segments = namedSegments.get(key) ?? [];
    segments.push(seg);
    namedSegments.set(key,segments);
  }
  // Static layout only. Walk-width and zebra-landing clearance are checked on
  // every candidate, with the inside edge preferred to the traffic curb.
  for (const id of wanted) {
    const junction = graph.intersections.get(id);
    const names = roadNames.get(id);
    if (!junction || !names || junction.midblockPedOnly || names.ew.size !== 1 || names.ns.size !== 1) continue;
    const { center } = junction;
    const ewName = [...names.ew][0], nsName = [...names.ns][0];
    const ew = locateRoad(namedSegments.get(`ew:${ewName}`) ?? [], center, ewName);
    const ns = locateRoad(namedSegments.get(`ns:${nsName}`) ?? [], center, nsName);
    if (!ew || !ns || ew.name === ns.name || !surface.onSurface(center.x,center.z,"asphalt")) continue;
    // Include all crossings in the vicinity via their landing endpoints, not
    // just crosswalks optimistically identified by a signal timing phase.
    const crossings = [...graph.crosswalks.values()].filter(w =>
      Math.min(Math.hypot(w.a.x-center.x,w.a.z-center.z),Math.hypot(w.b.x-center.x,w.b.z-center.z)) < 25);
    const curbX = ns.width/2;
    const curbZ = ew.width/2;
    const candidates: Array<{ x: number; z: number; sx: number; sz: number; rank: number }> = [];
    for (const sx of [1,-1]) for (const sz of [1,-1]) {
      // No arrow/plate for the dead quadrant of a T-junction.
      if (!surface.onSurface(center.x + sx*(curbX+1),center.z,"asphalt") ||
          !surface.onSurface(center.x,center.z + sz*(curbZ+1),"asphalt")) continue;
      for (const fx of [.92,.81,.70,.60]) for (const fz of [.92,.81,.70,.60]) {
        const offsetX = fx*ns.sidewalk, offsetZ = fz*ew.sidewalk;
        const x = center.x+sx*(curbX+offsetX), z = center.z+sz*(curbZ+offsetZ);
        candidates.push({ x,z,sx,sz,rank:fx+fz });
        // On narrow corners the two zebra landings occupy the joint tile.
        // Set the pole back along just one leg, still at the inside sidewalk edge.
        for (const back of [1.8,2.6,3.4,4.2,5]) {
          candidates.push({ x:x+sx*back,z,sx,sz,rank:fx+fz-back*.24 });
          candidates.push({ x,z:z+sz*back,sx,sz,rank:fx+fz-back*.24 });
        }
      }
    }
    candidates.sort((a,b)=>b.rank-a.rank);
    for (const { x,z,sx,sz } of candidates) {
      const footprint = boundsAt(x,z,FOOT_RADIUS);
      const sample = boundsAt(x,z,.13);
      if (!surface.onSidewalkFootprint(sample) || surface.intersectsReservation(sample) ||
          solids.some(r=>overlaps(sample,r,.15)) ||
          crossings.some(w=>distanceToCrosswalk(x,z,w)<w.halfWidth+.54) ||
          result.some(s=>Math.hypot(x-s.x,z-s.z)<4)) continue;
      const fitted = (road: CornerRoad, axis: Axis, outward: number) => {
        for (const direction of [outward,-outward]) {
          const blade = { name:road.name, axis, direction };
          const head = makeBladeFootprint(x,z,blade);
          if (!surface.intersectsReservation(head) && !solids.some(r=>overlaps(head,r,.035))) return blade;
        }
        return null;
      };
      const eastWest = fitted(ew,"ew",sx), northSouth = fitted(ns,"ns",sz);
      if (!eastWest || !northSouth) continue;
      result.push({ junctionId:id, x,z, blades:[eastWest,northSouth], footprint });
      break;
    }
  }
  return result;
}

const TILE_W = 256, TILE_H = 144, COLS = 8;
function createSignAtlas(names: string[]) {
  const canvas = document.createElement("canvas");
  canvas.width = TILE_W*COLS;
  canvas.height = T.MathUtils.ceilPowerOfTwo(Math.ceil(names.length/COLS)*TILE_H);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = BLUE;
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const [i,name] of names.entries()) {
    const x = i % COLS * TILE_W, y = Math.floor(i/COLS)*TILE_H;
    const left = x+10, top = y+10, right = x+TILE_W-10, bottom = y+TILE_H-10, notch = 7;
    ctx.strokeStyle = "#f1f2ed";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(left+notch,top); ctx.lineTo(right-notch,top);
    ctx.quadraticCurveTo(right-notch,top+notch,right,top+notch);
    ctx.lineTo(right,bottom-notch);
    ctx.quadraticCurveTo(right-notch,bottom-notch,right-notch,bottom);
    ctx.lineTo(left+notch,bottom);
    ctx.quadraticCurveTo(left+notch,bottom-notch,left,bottom-notch);
    ctx.lineTo(left,top+notch);
    ctx.quadraticCurveTo(left+notch,top+notch,left+notch,top);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = "#f2f5f7";
    ctx.font = '650 23px Arial, sans-serif';
    ctx.fillText("ĐƯỜNG",x+TILE_W/2,y+46);
    let size = 40;
    do { ctx.font = `700 ${size--}px Arial, sans-serif`; } while (ctx.measureText(name).width > TILE_W-39 && size > 12);
    ctx.fillText(name,x+TILE_W/2,y+89,TILE_W-39);
  }
  const atlas = new T.CanvasTexture(canvas);
  atlas.colorSpace = T.SRGBColorSpace;
  atlas.anisotropy = 4;
  return atlas;
}

/** Vertex colour keeps painted bands and the unpainted hardware in the same draw call. */
function tintSupport(geometry: T.BufferGeometry, hex: string, weathering = 0) {
  const p = geometry.attributes.position;
  const colors = new Float32Array(p.count * 3);
  const base = new T.Color(hex);
  for (let i = 0; i < p.count; i++) {
    // Deterministic, subtle variation in painted metal; no gloss or emissive stripes.
    const noise = Math.sin(p.getX(i)*117 + p.getZ(i)*73 + p.getY(i)*29);
    const factor = 1 - weathering*(.47 + .42*noise);
    colors.set([base.r*factor, base.g*factor, base.b*factor], i*3);
  }
  geometry.setAttribute("color",new T.BufferAttribute(colors,3));
  return geometry;
}

/** Contiguous broad bands as on local municipal poles, painted over one tube. */
export function buildStreetSignPole(x: number,z: number): T.BufferGeometry[] {
  return BANDS.slice(1).map((top,i)=>{
    const bottom = BANDS[i];
    const band = tintSupport(
      new T.CylinderGeometry(POLE_RADIUS,POLE_RADIUS,top-bottom,8,1,true),
      i % 2 === 0 ? POLE_RED : POLE_IVORY,
      i === 0 ? .15 : .075,
    );
    // Unwrap a continuous tube, not seven identical stamps. The weathering doesn't reset at paint changes.
    const uv = band.attributes.uv;
    const phase = .37 + .29*Math.sin(x*.7+z*.3);
    for (let j=0; j<uv.count; j++) uv.setXY(j,uv.getX(j)+phase,(bottom+uv.getY(j)*(top-bottom))/ENAMEL_TILE_HEIGHT_M);
    return band.translate(x,CURB_TOP+(top+bottom)*.5,z);
  });
}

function streetPoleEnamel() {
  const loader = new T.TextureLoader();
  const url = `${import.meta.env.BASE_URL}assets/saigon/textures/street-pole/`;
  const load = (name: string, colorSpace: T.ColorSpace) => {
    const texture = loader.load(`${url}${name}.webp`);
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    texture.colorSpace = colorSpace;
    texture.anisotropy = 4;
    return texture;
  };
  return new T.MeshStandardMaterial({
    vertexColors:true, roughness:1, metalness:.055,
    map:load("enamel-wear",T.SRGBColorSpace),
    normalMap:load("enamel-normal-gl",T.NoColorSpace),
    normalScale:new T.Vector2(.67,.67),
    roughnessMap:load("enamel-roughness",T.NoColorSpace),
  });
}

/** Three static batches per visible cell: coated poles, raw hardware, and shared lettering atlas. */
export function mountStreetNameSigns(parent: T.Object3D, signs: readonly StreetNameSign[], software: boolean) {
  const root = new T.Group();
  root.name = "saigon-street-name-signs";
  parent.add(root);
  if (!signs.length) return root;
  const names = [...new Set(signs.flatMap(sign => sign.blades.map(blade=>blade.name)))];
  const nameIndices = new Map(names.map((name,index)=>[name,index]));
  const map = createSignAtlas(names);
  const paint = new T.MeshStandardMaterial({ map, roughness:.68, emissiveMap:map, emissive:"#385b80", emissiveIntensity:.16 });
  const metal = new T.MeshStandardMaterial({ vertexColors:true, roughness:.68, metalness:.08 });
  const polePaint = streetPoleEnamel();
  const cells = new Map<string,{ pole:T.BufferGeometry[]; support:T.BufferGeometry[]; print:T.BufferGeometry[] }>();
  const panelZ = PLATE_THICKNESS/2 + .0003;
  for (const sign of signs) {
    const key = `${Math.floor(sign.x/CELL)}:${Math.floor(sign.z/CELL)}`;
    let cell = cells.get(key);
    if (!cell) { cell = { pole:[], support:[], print:[] }; cells.set(key,cell); }
    cell.pole.push(...buildStreetSignPole(sign.x,sign.z));
    cell.support.push(
      tintSupport(new T.CylinderGeometry(.061,.077,.056,8),RAW_METAL,.12).translate(sign.x,CURB_TOP+.028,sign.z),
      tintSupport(new T.SphereGeometry(POLE_RADIUS,8,4),POLE_RED,.075).translate(sign.x,CURB_TOP+POLE_TOP,sign.z),
    );
    for (const [index,blade] of sign.blades.entries()) {
      // Larger plates retain at least 2.13 m of clearance above the sidewalk.
      const y = CURB_TOP+UPPER_PLATE_CENTER-index*.435;
      const yaw = blade.axis === "ew"
        ? (blade.direction>0 ? 0 : Math.PI)
        : (blade.direction>0 ? -Math.PI/2 : Math.PI/2);
      const x = sign.x + Math.cos(yaw)*PLATE_OFFSET;
      const z = sign.z - Math.sin(yaw)*PLATE_OFFSET;
      cell.support.push(
        tintSupport(new T.BoxGeometry(PLATE_W,PLATE_H,PLATE_THICKNESS),PLATE_EDGE).rotateY(yaw).translate(x,y,z),
        tintSupport(new T.CylinderGeometry(.017,.017,.098,8),RAW_METAL).rotateZ(Math.PI/2).rotateY(yaw)
          .translate(sign.x+Math.cos(yaw)*.02,y-.15,sign.z-Math.sin(yaw)*.02),
      );
      const tile = nameIndices.get(blade.name)!;
      for (const face of [1,-1]) {
        // Rotate a second front-face geometry before placing it on the reverse.
        // This keeps Vietnamese words readable rather than mirror printing them.
        const g = new T.PlaneGeometry(PLATE_W-2*PLATE_FACE_RIM,PLATE_H-2*PLATE_FACE_RIM);
        if (face < 0) g.rotateY(Math.PI);
        g.translate(0,0,panelZ*face).rotateY(yaw).translate(x,y,z);
        const uv = g.attributes.uv;
        for (let vertex=0;vertex<uv.count;vertex++) {
          const u = tile%COLS*TILE_W+2 + uv.getX(vertex)*(TILE_W-4);
          const v = Math.floor(tile/COLS)*TILE_H+TILE_H-2 - uv.getY(vertex)*(TILE_H-4);
          uv.setXY(vertex,u/map.image.width,1-v/map.image.height);
        }
        cell.print.push(g);
      }
    }
  }
  for (const [key,cell] of cells) for (const [geos,mat,typ] of [[cell.pole,polePaint,"pole"],[cell.support,metal,"metal"],[cell.print,paint,"plates"]] as const) {
    const geometry = mergeGeometries(geos);
    geos.forEach(g=>g.dispose());
    if (!geometry) continue;
    geometry.computeBoundingSphere();
    const batch = new T.Mesh(geometry,mat);
    batch.name = `street-sign-${typ}:${key}`;
    batch.receiveShadow = !software;
    batch.castShadow = !software && typ!=="plates";
    root.add(batch);
  }
  root.userData.signCount = signs.length;
  root.userData.junctionIds = signs.map(sign=>sign.junctionId);
  return root;
}
