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

export function canPlantHem216Corner(city: Pick<City, "buildings" | "water" | "core">,
  surface: Pick<CitySurface, "clipGroundOverlay" | "intersectsReservation">) {
  const r = SAIGON_HEM216_GREEN;
  return city.buildings.some(b => !b.walkable && b.facing === "w" &&
      b.x0 < r.x0 && b.x1 > r.x1 && b.z1 < r.z0 && r.z0 - b.z1 < .6) &&
    !city.buildings.some(b => !b.walkable && overlap(r, b)) &&
    !city.water.some(w => overlap(r, w)) && !overlap(r, city.core) &&
    !surface.intersectsReservation(r) &&
    surface.clipGroundOverlay(r).reduce((sum, polygon) => sum + area(polygon), 0) >
      (r.x1-r.x0) * (r.z1-r.z0) - .005;
}

function drawGround(parent: THREE.Group, surface: CitySurface, software: boolean) {
  const positions: number[] = [], uvs: number[] = [];
  for (const polygon of surface.clipGroundOverlay(SAIGON_HEM216_GREEN)) {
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
    map:turf, color:"#a9ae86", roughness:.98,
    emissive:"#999779", emissiveMap:turf, emissiveIntensity:.11,
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute("uv",new THREE.Float32BufferAttribute(uvs,2));
  geo.computeVertexNormals();
  const lawn = new THREE.Mesh(geo,material);
  lawn.name = "hem216-textured-lawn";
  lawn.receiveShadow = !software;
  parent.add(lawn);
}

function drawLeaves(parent: THREE.Group, surface: CitySurface, software: boolean) {
  const {base,detail} = planParkTurf(SAIGON_HEM216_GREEN,[],surface,software);
  const tufts = [...base,...detail];
  if (!tufts.length) return;
  // This 27 m² infill is small enough for one frustum-culled batch.
  const blades = new THREE.InstancedMesh(parkTurfGeometry(software ? 3 : 4,!software),
    new THREE.MeshLambertMaterial({side:THREE.DoubleSide,vertexColors:true}),tufts.length);
  blades.name = "hem216-grass-blades";
  const object = new THREE.Object3D(), color = new THREE.Color();
  for (const [i,p] of tufts.entries()) {
    object.position.set(p.x,lawnY+.001,p.z);
    object.rotation.y = p.ry ?? 0;
    object.scale.set(p.sx,p.sy,p.sz);
    object.updateMatrix();
    blades.setMatrixAt(i,object.matrix);
    blades.setColorAt(i,color.set(p.color));
  }
  blades.receiveShadow = !software;
  blades.computeBoundingSphere();
  parent.add(blades);
}

async function mountTrees(parent: THREE.Group, software: boolean, register?: (r: CityRect) => void) {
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
    for (const [x,z,width,height,depth] of [[416.8,-189.31,3.8,5.5,1.94],[422.8,-189.27,3.3,4.8,1.85]]) {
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
  if (!canPlantHem216Corner(city,surface)) return null;
  const garden = new THREE.Group();
  garden.name = "saigon-hem216-corner-greens";
  parent.add(garden);
  drawGround(garden,surface,software);
  drawLeaves(garden,surface,software);
  const plants: ParkModel[] = [
    {kind:"tree-fern",x:424.15,z:-189.2,y:lawnY,yaw:1.37,scale:.73},
    {kind:"heliconia-clump",x:414.43,z:-189.17,y:lawnY,yaw:-.39,scale:1.03},
    {kind:"heliconia-clump",x:419.35,z:-189.38,y:lawnY,yaw:1.93,scale:.86},
    {kind:"heliconia-clump",x:420.3,z:-188.79,y:lawnY,yaw:2.8,scale:.82},
    {kind:"red-rose-bush",x:415.23,z:-188.78,y:lawnY,yaw:2.32,scale:.77},
    {kind:"red-rose-bush",x:421.32,z:-188.74,y:lawnY,yaw:-1.92,scale:.88},
  ];
  void mountParkModels(garden,plants,software,[]);
  void mountTrees(garden,software,register);
  return garden;
}
