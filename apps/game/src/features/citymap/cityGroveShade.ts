import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import type { CityRect } from "./cityGen";

/** Keep trunks well inside the planted islands, leaving the paved avenue and bench bays open. */
const trees = [
  { x: 278.5, z: -79.31, height: 8.35, width: .91, yaw: 1.63 },
  { x: 284.8, z: -71.88, height: 7.62, width: .96, yaw: -1.08 },
  { x: 292.22, z: -79.53, height: 8.9, width: .84, yaw: .57 },
] as const;

function dappleCanvas() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  let seed = 18209;
  const next = () => { seed = (Math.imul(seed,1664525)+1013904223) >>> 0; return seed / 4294967296; };
  // Overlapping feathered lobes, not a solid disk. This keeps some shade grounded
  // on the software profile where wide tree silhouettes do not use shadow maps.
  for (let i = 0; i < 112; i++) {
    const azimuth = next() * Math.PI * 2, radius = 45 * Math.sqrt(next());
    const x = 64 + Math.cos(azimuth)*radius, y = 64 + Math.sin(azimuth)*radius;
    const r = 2.5 + next() * (i < 20 ? 14 : 8);
    const opacity = .13 + next() * .21;
    const fill = ctx.createRadialGradient(x,y,r*.22,x,y,r);
    fill.addColorStop(0,`rgba(19,25,19,${opacity})`);
    fill.addColorStop(.56,`rgba(19,25,19,${opacity*.8})`);
    fill.addColorStop(1,"rgba(19,25,19,0)");
    ctx.fillStyle = fill;
    ctx.fillRect(x-r,y-r,r*2,r*2);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

export async function mountGroveShade(
  grove: THREE.Object3D,
  software: boolean,
  register?: (trunk: CityRect) => void,
  placements: readonly { x: number; z: number; height: number; width: number; yaw: number }[] = trees,
): Promise<void> {
  try {
    const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
      .loadAsync(`${import.meta.env.BASE_URL}assets/saigon/park/tee-shade-grove.glb`);
    if (!grove.parent?.parent) return;
    const bounds = new THREE.Box3().setFromObject(scene, true);
    const size = bounds.getSize(new THREE.Vector3());
    if (size.y < 1 || size.x < 1 || size.z < 1) return;
    scene.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return;
      node.castShadow = node.receiveShadow = !software;
    });
    const map = dappleCanvas();
    const shadeMaterial = map ? new THREE.MeshBasicMaterial({
      map, transparent: true, depthWrite: false, opacity: software ? .32 : .15, polygonOffset: true,
      polygonOffsetFactor: -1, toneMapped: false,
    }) : null;
    const shadePlane = shadeMaterial ? new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2) : null;
    for (const {x,z,height,width,yaw} of placements) {
      const tree = scene.clone(true);
      const scale = height / size.y;
      tree.scale.set(scale*width, scale, scale*width);
      tree.name = "grove-mature-broadleaf";
      tree.rotation.y = yaw;
      tree.position.set(x,.074,z);
      grove.add(tree);
      const trunk = .27 + scale*.1;
      register?.({ x0:x-trunk,x1:x+trunk,z0:z-trunk,z1:z+trunk });
      if (shadePlane && shadeMaterial) {
        const shade = new THREE.Mesh(shadePlane,shadeMaterial);
        shade.name = "grove-dappled-ground-shade";
        shade.position.set(x+1.01,.076,z+.76);
        shade.scale.set(size.x*scale*.95,1,size.z*scale*.88);
        shade.rotation.y = yaw;
        grove.add(shade);
      }
    }
  } catch (error) {
    console.warn("[saigon] Grove shade trees could not load", error);
  }
}
