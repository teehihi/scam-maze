import { spatialInstanceBatches } from "../testbus/openworld/world/spatialInstanceBatches";
import { mountPoolPathLampModel } from "./cityResidencePoolLamp";
import type { StageCityAsset } from "./cityAssetReveal";
import { unionResidencePaving } from "./cityResidencePaving";
import { RESIDENCE_DRIVEWAY } from "./cityResidenceAmenitiesPlan";
import { RESIDENCE_POOL_GARDEN } from "./cityResidenceAccess";
import { mountPlazaBenches, plazaBenchSolids } from "./cityResidencePlazaBenches";
import { RESIDENCE_PLAZA_BRANCHES, RESIDENCE_PLAZA_TREES, residencePlazaBoundary } from "./cityResidencePlazaPlan";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { prepareResidenceLightTrees, RESIDENCE_TREE_NIGHT_PALETTES } from "./cityResidenceLightTrees";
import type { CityRect } from "./cityGen";

type Point = readonly [x: number, z: number];
type Furniture = { x: number; z: number; y?: number; yaw?: number; size?: number; width?: number; tint?:THREE.Color; detail?:boolean };

export const RESIDENCE_PARK_BOUNDS = { x0: RESIDENCE_DRIVEWAY.parkEdge, x1: 225, z0: 49, z1: 127 } as const;
export const RESIDENCE_PARK_ENTRANCES = {
  north: [198, 49], south: [198, 127], west: [175.85, 72.6], east: [225, 112],
} as const;

const ASSETS = `${import.meta.env.BASE_URL}assets/`;
const GROUND = .063;
const PARK_LAMP_LENS_Y = 3.15;
const TINTS = [new THREE.Color("#8d995c"), new THREE.Color("#aab17a"), new THREE.Color("#8d9c5f")];
const loop: readonly Point[] = [
  [198, 57.2], [211, 60], [216.2, 70.5], [217.1, 86], [217.3, 102],
  [212.2, 112], [198, 119.9], [184.6, 115.6], [180.6, 102.4],
  [179.7, 85.8], [181.3, 73.2], [185.4, 63],
];
const ellipse = (x: number, z: number, rx: number, rz: number, n = 32): Point[] =>
  Array.from({ length: n }, (_, i) => [
    x + Math.cos(i * 2 * Math.PI / n) * rx,
    z + Math.sin(i * 2 * Math.PI / n) * rz,
  ]);

function walkway(points: readonly Point[], halfWidth: number, closed = false): Point[][] {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)), closed, "centripetal");
  const divisions = Math.ceil(curve.getLength() / .80);
  const rows = curve.getSpacedPoints(divisions).map(({ x, z }, i) => {
    const { x: tx, z: tz } = curve.getTangentAt(i / divisions);
    return [[x - tz * halfWidth, z + tx * halfWidth], [x + tz * halfWidth, z - tx * halfWidth]] as [Point, Point];
  });
  return rows.slice(1).map((right, i) => [rows[i][0], rows[i][1], right[1], right[0]]);
}

function texture(path: string, software: boolean, color = true) {
  const map = new THREE.TextureLoader().load(ASSETS + path);
  map.name=path;
  if (color) map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = software ? 2 : 8;
  return map;
}

const PARK_WIDTH=RESIDENCE_PARK_BOUNDS.x1-RESIDENCE_PARK_BOUNDS.x0;
const PARK_DEPTH=RESIDENCE_PARK_BOUNDS.z1-RESIDENCE_PARK_BOUNDS.z0;
const worldU=(x:number)=>(x-RESIDENCE_PARK_BOUNDS.x0)/PARK_WIDTH;
const worldV=(z:number)=>(z-RESIDENCE_PARK_BOUNDS.z0)/PARK_DEPTH;

function surface(root: THREE.Group, name: string, polygons: readonly Point[][], y: number, pitch: number,
  mat: THREE.Material, software: boolean, turn=0) {
  const pos: number[] = [], uv: number[] = [], uv1:number[]=[];
  const c=Math.cos(turn),s=Math.sin(turn);
  for (const p of polygons) {
    const area = p.reduce((sum, [x, z], i) => {
      const [nx, nz] = p[(i + 1) % p.length];
      return sum + x * nz - z * nx;
    }, 0);
    for (let i = 1; i < p.length - 1; i++) for (const [x, z] of [p[0], p[area > 0 ? i + 1 : i], p[area > 0 ? i : i + 1]]) {
      pos.push(x, y, z);
      uv.push((x*c-z*s)/pitch,(x*s+z*c)/pitch);
      uv1.push(worldU(x),worldV(z));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("uv1",new THREE.Float32BufferAttribute(uv1,2));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.name = name;
  m.receiveShadow = !software;
  root.add(m);
  return m;
}

function lawn(root: THREE.Group, software: boolean, wash:THREE.Texture) {
  const { x0, z0, x1, z1 } = RESIDENCE_PARK_BOUNDS;
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, 30, 44).rotateX(-Math.PI / 2);
  g.translate((x0 + x1) / 2, GROUND, (z0 + z1) / 2);
  const p = g.getAttribute("position"), uv = g.getAttribute("uv"), tint: number[] = [], uv1:number[]=[];
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    uv.setXY(i, x / 3.8, z / 3.8);
    uv1.push(worldU(x),worldV(z));
    c.copy(TINTS[0]).lerp(TINTS[1], .5 + .5 * Math.sin((x - 173) * .24 + Math.sin(z * .13) * 1.6));
    c.lerp(TINTS[2], .5 + .28 * Math.cos(z * .33 + x * .24));
    tint.push(c.r, c.g, c.b);
  }
  g.setAttribute("color", new THREE.Float32BufferAttribute(tint, 3));
  g.setAttribute("uv1",new THREE.Float32BufferAttribute(uv1,2));
  const mat=withBakedWash(new THREE.MeshStandardMaterial({
    map: texture("saigon/park/lawn-color.webp", software),
    normalMap: software ? null : texture("saigon/park/lawn-normal.webp", software, false),
    normalScale: new THREE.Vector2(.68, .68), roughness: .98, vertexColors: true,
  }),wash,true);
  const m=new THREE.Mesh(g,mat);
  m.name = "residence-park-open-lawn";
  m.receiveShadow = !software;
  root.add(m);
  return mat;
}

function batchedBoxes(root: THREE.Group, name: string, material: THREE.Material, casts: boolean,
  boxes: readonly (readonly [x: number, y: number, z: number, dx: number, height: number, dz: number, yaw?: number])[]) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), material, boxes.length);
  const dummy = new THREE.Object3D();
  boxes.forEach(([x, y, z, dx, height, dz, yaw = 0], i) => {
    dummy.position.set(x, y, z);
    dummy.rotation.y = yaw;
    dummy.scale.set(dx, height, dz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  mesh.castShadow = casts;
  mesh.receiveShadow = casts;
  mesh.name = name;
  mesh.computeBoundingSphere();
  root.add(mesh);
  return mesh;
}

/** Batch each GLB primitive across its placements, with one material, scale and all imported UVs retained. */
type PlantLight={map:THREE.Texture;canopy:THREE.Texture;night:THREE.IUniform<number>};
// Dense imported plants previously submitted the entire park to each camera/shadow pass
// whenever the single InstancedMesh's large bound touched its frustum. Preserve all plants,
// geometry and quality tiers and let Three cull compact cells independently.
const PARK_PLANT_CELL_M = 18;
const PARK_PLANT_PARTITION_TRIANGLES = 60_000;
type LandscapeLod={batches:{mesh:THREE.InstancedMesh; full:number; coarse:number}[];coarse:boolean};
function lightPlant(material:THREE.Material,light:PlantLight,profile:"leaves"|"earth"|"stone"="leaves") {
  if(!(material instanceof THREE.MeshStandardMaterial))return;
  material.customProgramCacheKey=()=>`residence-park-local-spill-${profile}`;
  const direct=profile==="leaves"?1.25:profile==="earth"?.55:.67;
  const strength=profile==="leaves"?1.37:profile==="stone"?.89:.80;
  const neutral=profile==="leaves"?"vec3(.19,.185,.151)":"vec3(.092,.083,.068)";
  material.onBeforeCompile=shader=>{
    shader.uniforms.sxPlantField={value:light.map};
    shader.uniforms.sxCanopyField={value:light.canopy};
    shader.uniforms.sxPlantNight=light.night;
    shader.vertexShader=shader.vertexShader.replace("#include <common>","#include <common>\nvarying vec3 sxPlantWorld;")
      .replace("#include <project_vertex>",`#include <project_vertex>
        vec4 sxPlant=vec4(transformed,1.0);
        #ifdef USE_INSTANCING
          sxPlant=instanceMatrix*sxPlant;
        #endif
        sxPlantWorld=(modelMatrix*sxPlant).xyz;`);
    shader.fragmentShader=shader.fragmentShader.replace("#include <common>",`#include <common>
      uniform sampler2D sxPlantField;
      uniform sampler2D sxCanopyField;
      uniform float sxPlantNight;
      varying vec3 sxPlantWorld;`).replace("#include <opaque_fragment>",`
      vec2 sxGardenUV=(sxPlantWorld.xz-vec2(${RESIDENCE_PARK_BOUNDS.x0.toFixed(2)},${RESIDENCE_PARK_BOUNDS.z0}.0))/vec2(${PARK_WIDTH.toFixed(2)},${PARK_DEPTH}.0);
      vec3 sxSpill=texture2D(sxPlantField,sxGardenUV).rgb;
      float sxFalloff=1.0-smoothstep(0.45,7.5,sxPlantWorld.y);
      // Embedded fixtures face down: upper leaves and petals receive more
      // radiance than soil faces or the shaded undersides of the plants.
      vec3 sxUp=(viewMatrix*vec4(0.0,1.0,0.0,0.0)).xyz;
      float sxUpLight=.26+.74*clamp(dot(normal,sxUp)*.78+.22,0.0,1.0);
      vec3 sxBeam=texture2D(sxCanopyField,sxGardenUV).rgb;
      float sxReflectance=dot(diffuseColor.rgb,vec3(.213,.715,.072));
      vec3 sxBase=mix(diffuseColor.rgb,vec3(sxReflectance),.22);
      vec3 sxPetalBounce=sqrt(max(sxBase,vec3(0.0)))*.24+sxBase;
      outgoingLight+=(diffuseColor.rgb*(${neutral}+sxSpill*(.43+sxFalloff*${strength}))
        +sxBeam*sxPetalBounce*sxUpLight*${direct})*sxPlantNight;
      #include <opaque_fragment>`);
  };
}
async function mountFurniture(root: THREE.Group, file: string, fittedHeight: number,
  places: readonly Furniture[], software: boolean, groundHeight=GROUND+.023,plantLight?:PlantLight,lod?:LandscapeLod) {
  if (!places.length) return;
  try {
    const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(ASSETS + `saigon/park/${file}.glb`);
    if (!root.parent?.parent) return;
    scene.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(scene);
    const size = bounds.getSize(new THREE.Vector3()), middle = bounds.getCenter(new THREE.Vector3());
    if (size.y < .01) return;
    const packing = new THREE.Object3D(), normalized = new THREE.Matrix4(), composed = new THREE.Matrix4();
    const scale = fittedHeight / size.y;
    normalized.makeTranslation(-middle.x * scale, -bounds.min.y * scale, -middle.z * scale)
      .scale(new THREE.Vector3(scale, scale, scale));
    scene.traverse(object => {
      if (!(object instanceof THREE.Mesh) || object instanceof THREE.SkinnedMesh) return;
      const materials=Array.isArray(object.material)?object.material:[object.material];
      if(plantLight) for(const mat of materials) lightPlant(mat,plantLight);
      const vertices=object.geometry.index?.count ?? object.geometry.attributes.position?.count ?? 0;
      const drawRange=object.geometry.drawRange.count;
      const triangles=Math.min(vertices,drawRange)/3;
      // Transparent objects retain the original ordering/sort centre.
      const opaque=materials.every(m=>!m.transparent && (!(m instanceof THREE.MeshPhysicalMaterial)||m.transmission===0));
      const partition=!!plantLight && !!lod && opaque && places.length>=8 && triangles*places.length>=PARK_PLANT_PARTITION_TRIANGLES;
      const cells=partition?spatialInstanceBatches(places,PARK_PLANT_CELL_M):[places];
      for(const cell of cells){
        const core=lod?cell.filter(p=>!p.detail):cell;
        const ordered=lod?[...core,...cell.filter(p=>p.detail)]:cell;
        const mesh=new THREE.InstancedMesh(object.geometry,object.material,cell.length);
        ordered.forEach(({x,z,y=groundHeight,yaw=0,size:scale=1,width=1,tint},i)=>{
          packing.position.set(x, y, z);
          packing.rotation.y = yaw;
          packing.scale.set(scale * width, scale, scale * width);
          packing.updateMatrix();
          composed.copy(packing.matrix).multiply(normalized).multiply(object.matrixWorld);
          mesh.setMatrixAt(i,composed);
          if(tint)mesh.setColorAt(i,tint);
        });
        mesh.name = `residence-park-asset-${file}`;
        mesh.castShadow = mesh.receiveShadow = !software;
        // Compute at full population before applying the pre-existing coarse/detail count.
        mesh.computeBoundingSphere();
        if(lod&&core.length<cell.length){
          lod.batches.push({mesh,full:cell.length,coarse:core.length});
          if(lod.coarse)mesh.count=core.length;
        }
        root.add(mesh);
      }
    });
  } catch (error) {
    console.warn(`[residence] Park asset unavailable: ${file}`, error);
  }
}

function softLight(root: THREE.Group, fixtures: readonly Furniture[], color: string, diameter: number, y: number, art = false) {
  const ramp = new Uint8Array(64 * 64);
  for (let i = 0; i < ramp.length; i++) {
    const r = Math.hypot((i % 64 - 31.5) / 31.5, (Math.floor(i / 64) - 31.5) / 31.5);
    ramp[i] = Math.round(255 * Math.max(0, 1 - r) ** (art ? 2.0 : 2.7));
  }
  // alphaMap reads the green component; using RGBA also works in the WebGL1 software fallback.
  const bytes = new Uint8Array(ramp.length * 4);
  for (let i = 0; i < ramp.length; ++i) bytes.set([ramp[i], ramp[i], ramp[i], 255], i * 4);
  const alphaMap = new THREE.DataTexture(bytes, 64, 64);
  alphaMap.magFilter = alphaMap.minFilter = THREE.LinearFilter;
  alphaMap.needsUpdate = true;
  const mat = new THREE.MeshBasicMaterial({
    color, alphaMap, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0,
    polygonOffset: true, polygonOffsetFactor: -1, toneMapped: false,
  });
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(diameter, diameter).rotateX(-Math.PI / 2), mat, fixtures.length);
  const matrix = new THREE.Matrix4();
  fixtures.forEach(({ x, z }, i) => mesh.setMatrixAt(i, matrix.makeTranslation(x, y, z)));
  mesh.name = art ? "residence-park-art-light-pools" : "residence-park-bollard-light-pools";
  mesh.computeBoundingSphere();
  root.add(mesh);
  return mat;
}

export const RESIDENCE_LIGHT_TREE_SITES=RESIDENCE_PLAZA_TREES;

// Fixed photometric wash in world space; the light is part of the floor shader,
// so grout, stone faces and shadows stay legible and there is no decal over vegetation.
const EDGE_LAMPS=[
  [194.0,61.4],[211.0,64.0],[182.8,78.6],[213.8,78.0],[181.9,97.1],[214.0,101.9],
  [188.6,111.5],[205.2,115.1],[196.45,120.0],[177.0,67.45],[220.5,114.9],
] as const satisfies readonly Point[];
export const RESIDENCE_PARK_OUTER_LAMPS=[
  [178.7,55.2],[186.1,52.4],[195.2,53.5],[203.7,53.3],[216.0,56.8],
  [222.4,63.8],[223.1,73.85],[222.2,84.3],[223.4,95.65],[222.4,108.75],
  [216.1,117.4],[208.5,123.9],[202.0,124.8],[190.4,123.9],[182.1,120.0],
  [178.65,116.25],[178.1,104.3],[177.1,94.75],[177.6,84.2],[178.15,74.3],
] as const satisfies readonly Point[];
const PATH_LAMPS:readonly Point[]=[...EDGE_LAMPS,...RESIDENCE_PARK_OUTER_LAMPS];
const washColor=(color:string)=>new THREE.Color(color);
const basePurple=washColor("#4c2798"),plazaBlue=washColor("#1a5fc0"),warmEdge=washColor("#df8e31");
const warmStone=washColor("#ffdb9a"), neutralStone=washColor("#d4c8b4");
// Lamps are tucked in the planted side of their rims, away from the walking surface.
// Gentle displaced footprints replace overlapping circles of saturated blue.
export const RESIDENCE_INTERIOR_AMBER=[
  {site:0, angle:.62, wash:[196.90,74.75,3.5,4.05], strength:.61},
  {site:2, angle:.18, wash:[188.6,88.3,3.65,4.70], strength:.84},
  {site:3, angle:1.94, wash:[205.7,90.8,3.9,4.35], strength:.79},
  {site:4, angle:1.03, wash:[196.0,101.6,4.05,4.55], strength:.80},
  {site:5, angle:2.37, wash:[203.4,109.4,3.8,3.9], strength:.54},
  {site:1, angle:.97, wash:[209.3,78.8,3.65,3.7], strength:.48},
] as const;
const gaussian=(x:number,z:number,px:number,pz:number,rx:number,rz:number)=>Math.exp(-(((x-px)/rx)**2+((z-pz)/rz)**2));
const fields=RESIDENCE_LIGHT_TREE_SITES.map(site=>({
  ...site,tint:washColor(RESIDENCE_TREE_NIGHT_PALETTES[site.palette].paving),
}));

const canopySources=RESIDENCE_LIGHT_TREE_SITES.map(site=>{
  const palette=RESIDENCE_TREE_NIGHT_PALETTES[site.palette%RESIDENCE_TREE_NIGHT_PALETTES.length];
  const tint=new THREE.Color(palette.led).lerp(new THREE.Color(palette.gradient),.42)
    .lerp(new THREE.Color("#e5ebd7"),.18);
  // Match fixture output luminance while preserving the mixed LED hue.
  tint.multiplyScalar(.93/Math.max(tint.r,tint.g,tint.b));
  return {...site,tint,spread:Math.max(site.baseRadius*1.24,site.radius*.72)};
});

/** Fixed projected fixture flux in the canopy's downward cone, independent of
 * the path and perimeter fills. Its falloff is local to each planted footprint. */
export function residencePlanterCanopyIrradiance(
  x:number,z:number,target=new THREE.Color(),
  sources:readonly {x:number;z:number;radius:number;baseRadius:number;height:number;yaw:number;palette:number;
    tint?:THREE.Color;spread?:number}[]=canopySources,
){
  let r=0,g=0,b=0;
  for(const source of sources){
    const dx=x-source.x,dz=z-source.z;
    const spread=source.spread??Math.max(source.baseRadius*1.24,source.radius*.72);
    const q=(dx*dx+dz*dz)/(spread*spread);
    if(q>3.6)continue;
    const angle=Math.atan2(dz,dx)-source.yaw;
    const channels=.92+.08*Math.cos(angle*5+.31);
    const intensity=Math.exp(-Math.pow(q,1.72)*1.16)*channels*(.72+Math.min(.12,source.height*.009));
    const color=source.tint??new THREE.Color(RESIDENCE_TREE_NIGHT_PALETTES[source.palette%RESIDENCE_TREE_NIGHT_PALETTES.length].led);
    r+=color.r*intensity;g+=color.g*intensity;b+=color.b*intensity;
  }
  return target.setRGB(Math.min(.94,r),Math.min(.94,g),Math.min(.94,b));
}

/** Full-resolution fixture color fades naturally outside the planted/paved area. */
export function residenceParkWashAt(x:number,z:number,ground:"paver"|"grass",target=new THREE.Color()) {
  const floor=ground==="paver";
  const purple=gaussian(x,z,194,86,12.4,21)*.41;
  const cyan=gaussian(x,z,205.2,86,12.2,17.8)*.40;
  let r=basePurple.r*purple+plazaBlue.r*cyan,g=basePurple.g*purple+plazaBlue.g*cyan,b=basePurple.b*purple+plazaBlue.b*cyan;
  if(floor){
    for(const [index,site] of fields.entries()){
      const d=gaussian(x,z,site.x+.38,site.z-.29,site.baseRadius*2.16,site.baseRadius*2.43);
      const amp=d*(site.palette===0?.73:site.palette===1?.94:.62);
      const u=Math.hypot(x-site.x,z-site.z)/site.baseRadius;
      const fringe=THREE.MathUtils.smoothstep(u,.73,1.04)*(1-THREE.MathUtils.smoothstep(u,1.06,1.48))*.10;
      const tint=canopySources[index].tint;
      r+=site.tint.r*amp+tint.r*fringe;g+=site.tint.g*amp+tint.g*fringe;b+=site.tint.b*amp+tint.b*fringe;
    }
  } else {
    r*=.064;g*=.075;b*=.062;
    // Short light throw on real leaves and soil inside the circular planters.
    // It is separate from the broad emissive stone wash and stays off the urban scene.
    for(const site of fields){
      const d=gaussian(x,z,site.x,site.z,site.baseRadius*1.12,site.baseRadius*1.20);
      r+=site.tint.r*d*.235;g+=site.tint.g*d*.185;b+=site.tint.b*d*.29;
    }
  }
  let inner=0;
  for(const {wash:[px,pz,rx,rz],strength} of RESIDENCE_INTERIOR_AMBER){
    inner+=gaussian(x,z,px,pz,rx,rz)*strength;
  }
  // Preserve color close to each sculpture, but let the slightly brighter amber
  // pavement sit naturally between them, with quieter off-white stone in the gaps.
  const colorHold=floor?Math.exp(-inner*2.18):1;
  const interiorWash=inner*(floor?1.01:.20);
  const neutral=floor?gaussian(x,z,198.5,85.5,12.1,19.6)*.19:0;
  r=r*colorHold+warmStone.r*interiorWash+neutralStone.r*neutral;
  g=g*colorHold+warmStone.g*interiorWash+neutralStone.g*neutral;
  b=b*colorHold+warmStone.b*interiorWash+neutralStone.b*neutral;
  let warm=0;
  for(const [px,pz] of EDGE_LAMPS)warm+=gaussian(x,z,px,pz,floor?4.04:5.08,floor?4.96:5.60);
  for(const [px,pz] of RESIDENCE_PARK_OUTER_LAMPS)warm+=gaussian(x,z,px,pz,floor?3.5:4.7,floor?4.1:5.5)*.77;
  // Interleave pools from the inner path and the park's outer walk. A shallow
  // skirt joins them through the shrub border, not across the coloured plaza.
  const radial=Math.hypot((x-198.4)/15.8,(z-86.1)/23.0);
  const perimeter=THREE.MathUtils.smoothstep(radial,.81,1.21);
  const apron=Math.exp(-(((radial-1.38)/.36)**2));
  const inset=THREE.MathUtils.smoothstep(Math.min(worldU(x),1-worldU(x),worldV(z),1-worldV(z)),.02,.105);
  warm=(warm*(floor?.94:1.10)+apron*(floor?.13:.24))*perimeter*inset;
  return target.setRGB(
    1-Math.exp(-(r+warmEdge.r*warm)),
    1-Math.exp(-(g+warmEdge.g*warm)),
    1-Math.exp(-(b+warmEdge.b*warm)),
  );
}

function bakedWash(ground:"paver"|"grass"|"canopy"){
  // Generated by scripts/bakeResidenceParkFields.mjs. RGB stores the same linear
  // irradiance values as the old DataTextures, not display/sRGB colors.
  const map=new THREE.TextureLoader().load(ASSETS + `saigon/park/night-field-${ground}.png`);
  // Three's empty sampler is black until decoded; don't preallocate a different-size image.
  map.name=`residence-park-${ground}-night-field`;
  map.channel=1;map.flipY=false;map.generateMipmaps=false;
  map.magFilter=map.minFilter=THREE.LinearFilter;
  return map;
}

function withBakedWash(mat:THREE.MeshStandardMaterial,map:THREE.Texture,lawn=false){
  mat.emissive.set("#fff");
  mat.emissiveMap=map;
  mat.emissiveIntensity=0;
  // Put the captured color through the stone albedo. A flat overlay would
  // bleach the natural cracks and small color changes at walking height.
  mat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace("#include <emissivemap_fragment>",
      "#include <emissivemap_fragment>\n"
      +(lawn
        ? "totalEmissiveRadiance *= (vec3(0.29, 0.31, 0.25) + diffuseColor.rgb * 2.25);"
        : "totalEmissiveRadiance *= (vec3(0.20) + diffuseColor.rgb * 2.02);"));
  };
  mat.customProgramCacheKey=()=>lawn?"residence-park-lawn-wash":"residence-park-paving-wash";
  return mat;
}

/** One depth-tested point batch. Lights exist only where the local dishes and
 * lenses are mounted; the texture supplies a gentle haze rather than a world bloom. */
function parkLampHalos(root:THREE.Group,lamps:readonly Point[]){
  const n=32,rgba=new Uint8Array(n*n*4),xyz=lamps.flatMap(([x,z])=>[x,PARK_LAMP_LENS_Y,z]);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const r=Math.hypot((i+.5)/n*2-1,(j+.5)/n*2-1),k=(j*n+i)*4;
    const halo=.39*Math.max(0,1-r)**2.2,core=.79*Math.max(0,1-r/.29)**1.28;
    rgba[k]=rgba[k+1]=rgba[k+2]=255;rgba[k+3]=Math.round(Math.min(1,halo+core)*255);
  }
  const map=new THREE.DataTexture(rgba,n,n);
  map.magFilter=map.minFilter=THREE.LinearFilter;map.needsUpdate=true;
  const g=new THREE.BufferGeometry().setAttribute("position",new THREE.Float32BufferAttribute(xyz,3));
  const material=new THREE.PointsMaterial({
    map,color:"#ffd185",size:1.23,opacity:0,transparent:true,depthWrite:false,
    blending:THREE.AdditiveBlending,toneMapped:false,
  });
  const halo=new THREE.Points(g,material);
  halo.visible=false;halo.name="residence-park-warm-lantern-halos";halo.renderOrder=6;
  root.add(halo);
  return (night:number)=>{
    halo.visible=night>.015;
    material.opacity=night*.91;
  };
}

function parkSaplingBraces(root:THREE.Group,software:boolean,saplings:readonly Point[]){
  const stakes:THREE.BufferGeometry[]=[];
  const sides=software?8:12;
  const wood=new THREE.MeshStandardMaterial({color:"#796342",roughness:.89});
  const tube=(a:THREE.Vector3,b:THREE.Vector3,r1:number,r2:number)=>{
    const axis=b.clone().sub(a),mid=a.clone().lerp(b,.5);
    const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),axis.clone().normalize());
    stakes.push(new THREE.CylinderGeometry(r2,r1,axis.length(),sides,1).applyQuaternion(q).translate(mid.x,mid.y,mid.z));
  };
  for(const [i,[x,z]] of saplings.entries()){
    const anchors=Array.from({length:3},(_,k)=>{
      const t=k*Math.PI*2/3+i*.42;
      return [
        new THREE.Vector3(x+Math.cos(t)*.96,GROUND-.14,z+Math.sin(t)*.96),
        new THREE.Vector3(x+Math.cos(t)*.23,GROUND+1.65,z+Math.sin(t)*.23),
      ] as const;
    });
    for(const [j,[a,b]] of anchors.entries()){
      tube(a,b,.038,.024);
      const [c,d]=anchors[(j+1)%anchors.length];
      tube(a.clone().lerp(b,.56),c.clone().lerp(d,.56),.028,.022);
    }
  }
  const baked=mergeGeometries(stakes);
  stakes.forEach(g=>g.dispose());
  if(baked){
    const braces=new THREE.Mesh(baked,wood);
    braces.name="residence-park-young-tree-braces";
    braces.receiveShadow=!software;
    root.add(braces);
  }
}

export function planResidenceLightGardenPlants(software:boolean) {
  const roses:Furniture[]=[],marigolds:Furniture[]=[],foliar:Furniture[]=[];
  RESIDENCE_LIGHT_TREE_SITES.forEach((site,index)=>{
    // Real plant meshes start at the soil skin, not below the green planter disc.
    const y=site.y+.318;
    const leaves=[new THREE.Color("#c6d0a2"),new THREE.Color("#fff1dc"),
      new THREE.Color("#e2e8c3"),new THREE.Color("#efd2bc")];
    const plant=(arr:Furniture[],a:number,r:number,size:number,width:number,tangent=false,detail=false,tone=0)=>{
      arr.push({x:site.x+Math.cos(a)*r,z:site.z+Math.sin(a)*r,y,size,width,detail,
        tint:leaves[tone%leaves.length],yaw:tangent?-a-Math.PI*.5:a+index*.38});
    };
    // A wide foliage belt with flowers catches the light along the whole curb.
    const outer=Math.max(10,Math.round(site.baseRadius*(software?5.9:7.0)));
    for(let j=0;j<outer;j++){
      const a=site.yaw+j/outer*Math.PI*2;
      const jitter=Math.sin(j*2.399+index*.97);
      const r=site.baseRadius*(.67+.044*jitter),size=.55+(j%4)*.048;
      const width=Math.min(1.31+(j%3)*.084,(site.baseRadius-r-.055)/(size*.67*.97));
      plant(roses,a+.055*jitter,r,size,width,false,j%5===2,(j+index)%4);
    }
    // A second staggered band fills the formerly empty soil inside that belt,
    // leaving the welded steel footings clear at its base.
    const inner=Math.max(6,Math.round(site.baseRadius*(software?3.3:4.25)));
    for(let j=0;j<inner;j++){
      const a=site.yaw+.38+j/inner*Math.PI*2;
      const r=Math.max(site.baseRadius*.44,site.height*.084+.19);
      plant(roses,a+.047*Math.cos(j*1.76),r,.49+((j+index)%4)*.054,1.32+(j%3)*.11,false,j%2===0,(j*3+index)%4);
    }
    const swaths=software?5:7;
    for(let j=0;j<swaths;j++){
      const a=site.yaw+.18+j/swaths*Math.PI*2;
      const r=site.baseRadius*(.79+.027*Math.sin(j*2.51+index));
      plant(marigolds,a,r,.93+(j%3)*.14,Math.min(1.06,.47*site.baseRadius),true,j%4===3,(j+index+1)%4);
    }
    const punctuations=software?2:3;
    for(let j=0;j<punctuations;j++){
      const a=site.yaw+.78+j/punctuations*Math.PI*2;
      const r=Math.max(site.baseRadius*.52,site.height*.084+.22);
      plant(marigolds,a,r,.88+(j%3)*.16,.66,true,true,j+index);
      plant(foliar,a+.55,r,.31+(j%2)*.04,.88,false,j===2,j+index+2);
    }
  });
  return {roses,marigolds,foliar};
}

export function residenceLightTreeSolids():CityRect[] {
  return RESIDENCE_LIGHT_TREE_SITES.flatMap(({x,z,baseRadius:r})=>
    // Three nested strips approximate the round planter without blocking the open path.
    [[-.91,-.48,.47],[ -.48,.48,.93],[.48,.91,.47]].map(([lo,hi,half])=>({
      x0:x-r*half,x1:x+r*half,z0:z+r*lo,z1:z+r*hi,
    })));
}

type Park={ update(nightFactor:number,camera?:THREE.Vector3,sunY?:number):void; prefetch(camera:THREE.Vector3):void; dispose():void };

export function mountResidencePark(parent: THREE.Object3D, software: boolean, register?: (r:CityRect)=>void,stage?:StageCityAsset): Park {
  const work=prepareResidencePark(parent,software,register,stage);
  for(;;){const next=work.next();if(next.done)return next.value;}
}

/** Same scene in the same insertion order; boundaries only pause CPU construction. */
export function* prepareResidencePark(parent: THREE.Object3D, software: boolean, register?: (r:CityRect)=>void,stage?:StageCityAsset): Generator<void,Park> {
  const root = new THREE.Group();
  root.name = "residence-park";
  parent.add(root);
  const wash=bakedWash("paver");
  const gardenWash=bakedWash("grass");
  const plantLight={map:gardenWash,canopy:bakedWash("canopy"),night:{value:0}};
  const plantingLod:LandscapeLod={batches:[],coarse:false};
  const lawnMaterial=lawn(root,software,gardenWash);
  const stoneMap=texture("saigon/park/garden-pavers-color.webp",software);
  const stoneNormal=software?null:texture("saigon/park/garden-pavers-normal.webp",software,false);
  const stoneRoughness=software?null:texture("saigon/park/garden-pavers-roughness.webp",software,false);
  const edging=texture("saigon/residences/warm-limestone.webp",software);
  const loam=texture("saigon/park/garden-loam-color.webp",software);
  const loamNormal=software?null:texture("saigon/park/garden-loam-normal.webp",software,false);
  loam.repeat.set(3,3);
  loamNormal?.repeat.set(3,3);
  const paving=withBakedWash(new THREE.MeshStandardMaterial({
    map:stoneMap,normalMap:stoneNormal,normalScale:new THREE.Vector2(.72,.72),roughnessMap:stoneRoughness,color:"#c5baaa",roughness:software?.80:1,
  }),wash);
  const trim=withBakedWash(new THREE.MeshStandardMaterial({map:edging,color:"#b5a58f",roughness:.90}),wash);
  const soil=new THREE.MeshStandardMaterial({
    map:loam,normalMap:loamNormal,normalScale:new THREE.Vector2(.38,.38),color:"#deceb9",roughness:.98,
  });
  lightPlant(soil,plantLight,"earth");
  const rail = new THREE.MeshStandardMaterial({ color: "#65544a", roughness: .72, metalness: .35 });
  const timber = new THREE.MeshStandardMaterial({ color: "#9a6f58", roughness: .85 });
  const glow = new THREE.MeshStandardMaterial({ color: "#ded1ab", emissive: "#ffd496", emissiveIntensity: 0, roughness: .61 });

  const entries = RESIDENCE_PARK_ENTRANCES;
  const joins: readonly Point[][] = [
    [entries.north, [198, 52.5], loop[0]],
    [loop[6], [198, 123.6], entries.south],
    [entries.west, [178.2, 72.6], loop[10]],
    [loop[5], [217, 113.5], [221, 112.5], entries.east],
  ];
  const trees=yield* prepareResidenceLightTrees(root,RESIDENCE_LIGHT_TREE_SITES,software);
  yield;
  for(const [name,profile] of [
    ["residence-light-tree-garden-infill","earth"],
    ["residence-light-tree-planter-wall","stone"],
    ["residence-light-tree-planter-coping","stone"],
  ] as const){
    const mesh=root.getObjectByName(name);
    if(!(mesh instanceof THREE.InstancedMesh)||!(mesh.material instanceof THREE.MeshStandardMaterial))continue;
    const mat=mesh.material;
    mat.map=profile==="earth"?loam:edging;
    if(profile==="earth"){
      mat.normalMap=loamNormal;mat.normalScale.set(.45,.45);mat.color.set("#ece2ce");
      const soils=["#d9c79e","#bba684","#d9bf9b"];
      for(let i=0;i<mesh.count;i++)mesh.setColorAt(i,new THREE.Color(soils[i%soils.length]));
    }else mat.color.set(name.endsWith("coping")?"#c0b39b":"#a19683");
    lightPlant(mat,plantLight,profile);
  }
  const benchMaterials={
    wood:new THREE.MeshStandardMaterial({map:texture("saigon/residences/natural-oak.webp",software),color:"#957054",roughness:.72}),
    steel:new THREE.MeshStandardMaterial({color:"#55504b",metalness:.45,roughness:.54}),
    stone:new THREE.MeshStandardMaterial({map:edging,color:"#cabda8",roughness:.86}),
  };
  for(const mat of Object.values(benchMaterials))lightPlant(mat,plantLight,"stone");
  mountPlazaBenches(root,benchMaterials,software);
  if(register){
    residenceLightTreeSolids().forEach(register);
    plazaBenchSolids().forEach(register);
  }
  // Outside the deck: planted islands frame the pool from both walking directions.
  // Off-route trees and believable mid-height foliage make depth cues without loading a new model.
  const poolLandscape=RESIDENCE_POOL_GARDEN;
  const poolBedMaterial=new THREE.MeshStandardMaterial({map:loam,normalMap:loamNormal,
    color:"#b6a28d",roughness:.98,normalScale:new THREE.Vector2(.39,.39)});
  surface(root,"residence-pool-perimeter-natural-beds",
    poolLandscape.map(([x,z,rx,rz])=>ellipse(x,z,rx,rz)),.088,2.8,poolBedMaterial,software);
  // Batch new plantings together with the park's existing plants below.
  if(register) for(const [x,z] of poolLandscape)register({x0:x-.30,x1:x+.30,z0:z-.30,z1:z+.30});
  const planted=planResidenceLightGardenPlants(software);
  const addWalks = (width: number) => [...walkway(loop, width, true), ...joins.flatMap(points => walkway(points, width))]
    .map(polygon => polygon.map(([x,z]):Point => [Math.max(RESIDENCE_DRIVEWAY.parkEdge,x),z]));
  const bays = [[188.5, 66.1, 4.7, 2.8], [217.0, 113.2, 5.9, 4.4], [181.1, 99.6, 4.8, 3.15], [208.2, 62.2, 3.45, 2.4]] as const;
  // Both paths and plaza use one paver tone, one UV phase and a continuous night-light field.
  // Unite the walkways with the branches so a contrasting triangle never sits over a junction.
  const plazaBranches = (width: number) => RESIDENCE_PLAZA_BRANCHES.flatMap(p => walkway(p,width));
  surface(root, "residence-park-stone-edging", unionResidencePaving([
    ...addWalks(1.56), ...bays.map(([x,z,rx,rz]) => ellipse(x,z,rx + .13,rz + .13)),
    residencePlazaBoundary(.24), ...plazaBranches(1.73),
  ]), .080, 2.44, trim, software,.18);
  surface(root, "residence-park-pavers", unionResidencePaving([
    ...addWalks(1.38), ...bays.map(([x,z,rx,rz]) => ellipse(x,z,rx,rz)),
    residencePlazaBoundary(), ...plazaBranches(1.55),
  ]), .086, 2.44, paving, software,.18);
  yield;
  const beds = [
    [179.2, 56.8, 3.2, 5.3], [188.8, 55.6, 4.1, 2.8], [211, 53.4, 6.4, 3.2],
    [221.5, 65.3, 2.0, 4.2], [222.2, 77.3, 2.1, 5.4], [221.7, 96.4, 2.1, 7.1],
    [179.05, 82.2, 3.25, 7.4], [179.2, 111.6, 2.6, 5.0], [184.0, 122.6, 4.9, 2.9],
    [208.6, 123.2, 5.4, 2.6], [215.5, 115.8, 2.24, 1.41],
    [177.2, 91.0, 2.45, 2.15], [223.1, 87.1, 1.72, 3.03], [223.1, 105.6, 1.64, 2.95],
    [186.9, 61.0, 2.62, 1.81], [206.1, 64.3, 2.15, 1.61],
    [183.4, 106.9, 1.82, 2.10], [209.2, 113.6, 1.92, 1.88],
    [190.4, 113.5, 2.06, 2.17], [202.9, 114.2, 1.76, 2.12],
  ] as const;
  surface(root, "residence-park-tropical-beds-rims", beds.map(([x,z,rx,rz]) => ellipse(x,z,rx,rz)),
    .091, 1.6, trim, software);
  surface(root, "residence-park-tropical-beds", beds.map(([x,z,rx,rz]) => ellipse(x,z,rx-.13,rz-.13)),
    .096, 1.6, soil, software);

  const canopy: Furniture[] = [
    { x: 179.2, z: 56.8, size: .96, yaw: -.4 }, { x: 188.9, z: 55.8, size: .84, yaw: .81 },
    { x: 213.3, z: 53.7, size: .99, yaw: 1.4 }, { x: 221.4, z: 77.1, size: .84, yaw: -1.46 },
    { x: 222.2, z: 96.6, size: .92, yaw: .22 }, { x: 179.3, z: 81.5, size: .88, yaw: 1.97 },
    { x: 179.5, z: 111.9, size: .81, yaw: .66 }, { x: 184.3, z: 122.5, size: 1.03, yaw: -.87 },
    { x: 211.2, z: 122.7, size: .87, yaw: -1.52 },
    { x: 178.3,z:65.5,size:.80,yaw:.34 }, { x: 177.3,z:91.1,size:.92,yaw:.71 },
    { x: 179.0,z:106.4,size:.65,yaw:1.1 }, { x: 183.4,z:106.9,size:.66,yaw:.43 },
    { x: 186.85,z:61.0,size:.69,yaw:2.3 }, { x: 206.1,z:64.3,size:.75,yaw:-.7 },
    { x: 220.1,z:58.8,size:.85,yaw:1.87 }, { x: 222.9,z:87.0,size:.96,yaw:.22 },
    { x: 223.2,z:105.7,size:.91,yaw:2.73 }, { x: 214.4,z:119.8,size:.77,yaw:.16 },
    { x: 209.2,z:113.6,size:.73,yaw:1.29 }, { x: 202.9,z:114.1,size:.84,yaw:2.43 },
    { x: 190.4,z:113.4,size:.77,yaw:-2.3 }, { x: 179.7,z:123.7,size:.74,yaw:2.1 },
  ];
  const seating: Furniture[] = [
    { x: 186.8, z: 64.9, yaw: .27 }, { x: 190.1, z: 65.3, yaw: .27 },
    { x: 208.3, z: 60.9, yaw: -.31 }, { x: 178.2, z: 98.65, yaw: Math.PI / 2 },
    { x: 178.2, z: 100.5, yaw: Math.PI / 2 }, { x: 218.3, z: 115.9, yaw: Math.PI * .83 },
    { x: 180.8, z: 114.9, yaw: Math.PI * .49 },
    {x:194.5,z:66.8,yaw:.24,size:.96}, {x:212.7,z:76.7,yaw:1.10,size:.94},
    {x:187.6,z:109.4,yaw:-.46,size:.96},
  ];
  const foliage: Furniture[][] = [[], [], []];
  for (let i = 0; i < beds.length; i++) {
    const [x,z,rx,rz] = beds[i];
    const count = i === beds.length - 1 ? 3 : software ? 3 : 5;
    for (let j = 0; j < count; j++) {
      const a = (j / count) * Math.PI * 2 + i * .53;
      foliage[(i + j) % 3].push({
        x: x + Math.cos(a) * rx * .74, z: z + Math.sin(a) * rz * .73,
        yaw: a * 1.39, size: .65 + (j % 3) * .17,
      });
    }
  }
  // Small grouplets at the side beds, keeping both edges of each walk clear.
  const understory:readonly (readonly [x:number,z:number,index:number])[]=[
    [178.1,57.3,1],[180.5,59.9,0],[186.7,54.3,1],[215.2,54.2,0],
    [222.3,63.5,1],[223.2,81.1,0],[221.7,92.6,1],[223.1,100.2,0],
    [178.1,79.6,0],[179.0,86.7,1],[178.3,109.1,1],[178.7,115.32,0],
    [184.7,122.9,1],[211.5,123.1,0],[222.8,106.2,1],
  ];
  for(const [i,[x,z,index]] of understory.entries()){
    if(software&&i%3===2)continue;
    foliage[index].push({x,z,yaw:i*1.734,size:.71+(i%4)*.105,detail:i%2===1});
  }
  const actualCanopy=software?canopy.filter((_,i)=>i<9||i%2===1):canopy;
  if(register) for(const {x,z} of actualCanopy) register({x0:x-.32,x1:x+.32,z0:z-.32,z1:z+.32});
  const poolTrees=poolLandscape.map(([x,z],i)=>({
    x,z,y:.089,yaw:.5+i*1.9,size:[.84,.97,.82,1.04,.78,.83][i]*5.9/7.7,
    tint:new THREE.Color(i%2?"#d2daca":"#ecedce"),
  }));
  yield;
  void mountFurniture(root,"tee-shade-grove",7.7,[...actualCanopy,...poolTrees],software,undefined,plantLight);
  void mountFurniture(root,"red-rose-bush",.67,[
    ...planted.roses,
    {x:178.7,z:82.7,size:.89},{x:177.3,z:91.8,size:1.1},{x:223.0,z:88.7,size:.78},
    {x:209.1,z:112.7,size:.94},{x:189.2,z:113.9,size:.95},{x:201.9,z:114.62,size:.86},
    {x:188.0,z:61.2,size:.86},{x:206.8,z:64.7,size:.92},{x:213.0,z:122.9,size:.8},
  ],software,GROUND+.023,plantLight,plantingLod);
  void mountFurniture(root, "park-bench", .93, seating, software);
  const poolUnderstory=poolLandscape.flatMap(([x,z,rx,rz],i)=>[-1,1].map((side,j)=>({
    x:x+side*rx*.62,z:z+(j?.39:-.41)*rz,y:.09,yaw:i+j*.85,size:j?.68:.80,
    tint:new THREE.Color(j?"#c3ccae":"#d7dcbf"),detail:i%2===0,
  })));
  void mountFurniture(root,"tree-fern",1.85,[...foliage[0],...poolUnderstory.filter((_,i)=>i%2===0)],software,GROUND+.023,plantLight,plantingLod);
  void mountFurniture(root,"heliconia-clump",1.30,[...planted.foliar,...foliage[1],...poolUnderstory.filter((_,i)=>i%2===1)],software,GROUND+.023,plantLight,plantingLod);
  void mountFurniture(root,"marigold-edging-row",.29,[...planted.marigolds,...foliage[2]],
    software,GROUND+.023,plantLight,plantingLod);

  // Overhead shade in the quiet west bay, offset entirely from the 2.76 m promenade.
  const px = 176.25, pz = 99.8;
  const posts = [-1.45, 1.45].flatMap(dx => [-2.4, 2.4].map(dz => [px + dx, 1.51, pz + dz, .145, 2.88, .145] as const));
  batchedBoxes(root, "residence-park-pergola-metal", rail, !software, [
    ...posts, ...[-1.45, 1.45].map(dx => [px + dx, 2.99, pz, .12, .18, 5.2] as const),
  ]);
  batchedBoxes(root, "residence-park-pergola-slats", timber, !software,
    Array.from({ length: 14 }, (_, i) => [px, 3.11, pz + (i - 6.5) * .366, 3.55, .105, .10] as const));

  const innerFixtures=RESIDENCE_INTERIOR_AMBER.map(({site,angle})=>{
    const tree=RESIDENCE_LIGHT_TREE_SITES[site],r=tree.baseRadius*.88;
    return {x:tree.x+Math.cos(angle)*r,z:tree.z+Math.sin(angle)*r};
  });
  const bollards: Furniture[] = [
    { x: 195.9, z: 52.7 }, { x: 207.9, z: 57.6 }, { x: 217.0, z: 65.9 },
    { x: 219.12, z: 79.6 }, { x: 218.98, z: 92.4 }, { x: 213.6, z: 105.0 },
    { x: 220.7, z: 110.7 }, { x: 203.8, z: 119.7 }, { x: 195.7, z: 124.0 },
    { x: 184.7, z: 117.9 }, { x: 178.4, z: 107.1 }, { x: 177.91, z: 93.6 },
    { x: 177.99, z: 82.7 }, { x: 177.3, z: 67.24 }, { x: 188.5, z: 59.3 },
  ];
  batchedBoxes(root, "residence-park-route-bollards", rail, false,
    [
      ...bollards.map(({x,z}) => [x,.445,z,.14,.76,.14,Math.PI/4] as const),
      ...innerFixtures.map(({x,z})=>[x,.443,z,.106,.075,.106,Math.PI/4] as const),
    ]);
  batchedBoxes(root, "residence-park-route-lenses", glow, false,
    [
      ...bollards.map(({x,z}) => [x,.754,z,.15,.095,.15,Math.PI/4] as const),
      ...innerFixtures.map(({x,z})=>[x,.493,z,.11,.035,.11,Math.PI/4] as const),
    ]);
  parkSaplingBraces(root,software,([
    [186.85,61.0],[206.1,64.3],[183.4,106.9],[221.4,77.1],
  ] as const).filter(([x,z])=>actualCanopy.some(c=>Math.abs(c.x-x)<.01&&Math.abs(c.z-z)<.01)));
  const lanterns=mountPoolPathLampModel(root,PATH_LAMPS,PARK_LAMP_LENS_Y,stage,{
    name:"residence-park-model-lamp",baseY:()=>GROUND+.01,
  });
  for(const [x,z] of PATH_LAMPS)register?.({x0:x-.245,x1:x+.245,z0:z-.245,z1:z+.245});
  const lanternHalos=parkLampHalos(root,PATH_LAMPS);
  const prefetch=(camera:THREE.Vector3)=>lanterns.prefetch(Math.hypot(camera.x-198,camera.z-88),camera.y);
  const canopyShade = softLight(root, canopy, "#000000", 11, .09);
  canopyShade.blending = THREE.NormalBlending;
  canopyShade.opacity = software ? .39 : .19;
  return {
    prefetch,
    dispose:lanterns.dispose,
    update(nightFactor:number,camera?:THREE.Vector3,sunY?:number) {
      if(camera){
        prefetch(camera);
        const distance=Math.hypot(camera.x-198,camera.z-88);
        const coarse=distance>(plantingLod.coarse?70:79);
        if(coarse!==plantingLod.coarse){
          plantingLod.coarse=coarse;
          for(const {mesh,full,coarse:reduced} of plantingLod.batches)mesh.count=coarse?reduced:full;
        }
      }
      const night=THREE.MathUtils.smoothstep(nightFactor,.13,.84);
      paving.emissiveIntensity=night*1.18;
      trim.emissiveIntensity=night*.96;
      lawnMaterial.emissiveIntensity=night*1.32;
      plantLight.night.value=night;
      trees.update(nightFactor,camera);
      glow.emissiveIntensity = 1.9 * night;
      const lampNight = sunY === undefined ? night : night*(1-THREE.MathUtils.smoothstep(sunY,-.18,0));
      lanterns.update(lampNight);
      lanternHalos(lampNight);

      canopyShade.opacity = (software ? .39 : .19) * (1 - .75 * night);
    },
  };
}
