import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import type { City, CityRect } from "./cityGen";
import { mountParkModels } from "./cityParkModels";
import { parkTurfGeometry, planParkTurf } from "./cityParkTurf";
import type { ParkModel } from "./cityPocketPark";
import type { CitySurface, SurfacePoint } from "./citySurface";

/** Dirt setback against the south flank of the Lê Lợi building at Hẻm 216. */
export const SAIGON_HEM216_GREEN = { x0: 413.5, x1: 425.45, z0: -190.34, z1: -188.06 } as const;

const overlap = (a: CityRect, b: CityRect) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
const area = (points: SurfacePoint[]) => Math.abs(points.reduce((sum, [x,z], i) => {
  const [nextX,nextZ] = points[(i+1) % points.length];
  return sum + x*nextZ - z*nextX;
}, 0)) * .5;
const asset = (name: string) => `${import.meta.env.BASE_URL}assets/${name}`;
const lawnY = .055;
// With the authored solids attached, the north-side house extends to the curb.
// Use the unoccupied setback at the south corner of the same junction instead.
export const SAIGON_HEM216_SOUTH_GREEN = { x0:413.56,x1:427.06,z0:-181.43,z1:-169.65 } as const;

export function resolveHem216Corner(city: Pick<City, "buildings" | "water" | "core">,
  surface: Pick<CitySurface, "clipGroundOverlay" | "intersectsReservation">): CityRect | null {
  for (const r of [SAIGON_HEM216_GREEN,SAIGON_HEM216_SOUTH_GREEN]) {
    if (city.buildings.some(b => !b.walkable && overlap(r,b)) ||
      city.water.some(w => overlap(r,w)) || overlap(r,city.core) ||
      surface.intersectsReservation(r)) continue;
    const land = surface.clipGroundOverlay(r).reduce((sum,p) => sum+area(p),0);
    if (land >= (r.x1-r.x0)*(r.z1-r.z0)-.005) return r;
  }
  return null;
}

function drawGround(parent: THREE.Group, surface: CitySurface, software: boolean, plot: CityRect) {
  const positions: number[] = [], uvs: number[] = [];
  for (const polygon of surface.clipGroundOverlay(plot)) {
    for (let i = 1; i + 1 < polygon.length; i++) for (const [x,z] of [polygon[0],polygon[i+1],polygon[i]]) {
      positions.push(x,lawnY,z);
      uvs.push(x/1.08,z/1.08);
    }
  }
  const turf = new THREE.TextureLoader().load(asset("saigon/park/lawn-color.webp"));
  turf.wrapS = turf.wrapT = THREE.RepeatWrapping;
  turf.colorSpace = THREE.SRGBColorSpace;
  turf.anisotropy = software ? 2 : 8;
  const material = new THREE.MeshStandardMaterial({
    map:turf, color:"#a3aa83", roughness:.98,
  });
  // Soil variation beneath the irregular blades; no edging or paved garden layout.
  material.customProgramCacheKey = () => "hem216-wild-ground";
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 wildGround;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nwildGround = position.xz;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 wildGround;")
      .replace("#include <map_fragment>", `#include <map_fragment>
        vec2 g = wildGround;
        float clumps = .5 + .5 * sin(g.x*1.45 + sin(g.y*.93)) * cos(g.y*1.24 - g.x*.37);
        diffuseColor.rgb *= mix(vec3(.71,.77,.57), vec3(1.10,1.07,.83), smoothstep(.10,.91,clumps));
      `);
  };
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute("uv",new THREE.Float32BufferAttribute(uvs,2));
  geo.computeVertexNormals();
  const lawn = new THREE.Mesh(geo,material);
  lawn.name = "hem216-textured-lawn";
  lawn.receiveShadow = !software;
  parent.add(lawn);
}

function drawLeaves(parent: THREE.Group, surface: CitySurface, software: boolean, plot: CityRect) {
  const {base,detail} = planParkTurf(plot,[],surface,software);
  const growth = (x: number,z: number) => .5 + .5*Math.sin(x*1.45+Math.sin(z*.93))*Math.cos(z*1.24-x*.37);
  const tufts = [...base,...detail].filter(({x,z}) => {
    const hash = Math.sin(x*47.13+z*73.51)*43758.54;
    return hash-Math.floor(hash) < (software ? .29 : .34) + growth(x,z)*.45;
  });
  if (!tufts.length) return;
  // Keep one low-poly instanced batch; the ground map carries grass between the blades.
  const blades = new THREE.InstancedMesh(parkTurfGeometry(software ? 3 : 4,!software),
    new THREE.MeshLambertMaterial({side:THREE.DoubleSide,vertexColors:true}),tufts.length);
  blades.name = "hem216-grass-blades";
  const object = new THREE.Object3D(), color = new THREE.Color();
  for (const [i,p] of tufts.entries()) {
    object.position.set(p.x,lawnY+.001,p.z);
    object.rotation.y = p.ry ?? 0;
    object.scale.set(p.sx,p.sy*(.83 + growth(p.x,p.z)*1.82),p.sz);
    object.updateMatrix();
    blades.setMatrixAt(i,object.matrix);
    blades.setColorAt(i,color.set(p.color));
  }
  blades.receiveShadow = !software;
  blades.computeBoundingSphere();
  parent.add(blades);
}

async function mountTrees(parent: THREE.Group, software: boolean, plot: CityRect, register?: (r: CityRect) => void) {
  try {
    // Reuse the grove's authored GLB, with narrower street-side crowns at this wall.
    const {scene} = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
      .loadAsync(asset("saigon/park/tee-shade-grove.glb"));
    if (!parent.parent?.parent) return;
    const bounds = new THREE.Box3().setFromObject(scene,true), size = bounds.getSize(new THREE.Vector3());
    if (size.x < 1 || size.y < 1 || size.z < 1) return;
    scene.traverse(node => {
      if (node instanceof THREE.Mesh) node.castShadow = node.receiveShadow = !software;
    });
    const broad = plot.z1-plot.z0 > 5;
    for (const [t,depthFactor,width,height,depth] of [[.27,.40,3.8,5.5,1.94],[.77,.73,3.3,4.8,1.85]]) {
      const x = THREE.MathUtils.lerp(plot.x0,plot.x1,t);
      const z = THREE.MathUtils.lerp(plot.z0,plot.z1,broad ? depthFactor : .50);
      const tree = scene.clone(true);
      tree.name = "hem216-street-tree";
      tree.scale.set(width/size.x,height/size.y,depth/size.z);
      tree.position.set(x,lawnY-bounds.min.y*tree.scale.y,z);
      parent.add(tree);
      register?.({x0:x-.23,x1:x+.23,z0:z-.21,z1:z+.21});
    }
  } catch (error) {
    console.warn("[saigon] Hẻm 216 street trees could not be loaded",error);
  }
}

export function mountCityCornerGreens(parent: THREE.Object3D, city: City, surface: CitySurface, software: boolean,
  register?: (r: CityRect) => void): THREE.Group | null {
  const plot = resolveHem216Corner(city,surface);
  if (!plot) return null;
  const garden = new THREE.Group();
  garden.name = "saigon-hem216-corner-greens";
  parent.add(garden);
  drawGround(garden,surface,software,plot);
  drawLeaves(garden,surface,software,plot);
  const plants: ParkModel[] = [
    [.16,.28,.79], [.28,.32,.64], [.77,.18,.83], [.83,.22,.61], [.62,.79,.72], [.67,.83,.83],
  ].map(([u,v,scale],i) => ({
    kind:i===4 ? "tree-fern" : "heliconia-clump",
    x:THREE.MathUtils.lerp(plot.x0,plot.x1,u),
    z:THREE.MathUtils.lerp(plot.z0,plot.z1, v),
    y:lawnY,yaw:i*2.39,scale,
  }));
  void mountParkModels(garden,plants,software,[]);
  void mountTrees(garden,software,plot,register);
  return garden;
}
