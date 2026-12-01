import { plazaBenchSolids, RESIDENCE_PLAZA_BENCHES } from "./cityResidencePlazaBenches";
import type { CityRect } from "./cityGen";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { describe, expect, it, vi } from "vitest";
import { mountResidencePark, RESIDENCE_PARK_ENTRANCES, RESIDENCE_LIGHT_TREE_SITES, RESIDENCE_INTERIOR_AMBER, RESIDENCE_PARK_OUTER_LAMPS, planResidenceLightGardenPlants, residenceLightTreeSolids, residenceParkWashAt } from "./cityResidencePark";

describe("Grand Park inspired residence courtyard", () => {
  it("bakes broad distinct magenta/blue pools and an amber perimeter without real dynamic lights",()=>{
    const blue=residenceParkWashAt(193.1,96.5,"paver");
    const magenta=residenceParkWashAt(207.9,85.7,"paver");
    const apron=residenceParkWashAt(198.5,89.2,"paver");
    const warmGrass=residenceParkWashAt(197.5,120,"grass");
    const empty=residenceParkWashAt(173,52,"grass");
    expect(blue.b-blue.r).toBeGreaterThan(.26);
    expect(magenta.r).toBeGreaterThan(.27);
    expect(magenta.b).toBeGreaterThan(.4);
    expect(apron.b).toBeGreaterThan(.25);
    expect(warmGrass.r-warmGrass.b).toBeGreaterThan(.10);
    expect(empty.r).toBeLessThan(.06);
  });

  it("alternates warm, stone-readable pools between the blue/magenta sculpture pools",()=>{
    for(const {wash:[x,z]} of RESIDENCE_INTERIOR_AMBER){
      const color=residenceParkWashAt(x,z,"paver");
      expect(color.r-color.b).toBeGreaterThan(.12);
      expect(color.g-color.b).toBeGreaterThan(.045);
    }
    const cyan=residenceParkWashAt(193.1,96.5,"paver");
    expect(cyan.b-cyan.r).toBeGreaterThan(.26);
  });

  it("lights each outer side warmly without tinting the blue center or adding city spill",()=>{
    expect(RESIDENCE_PARK_OUTER_LAMPS.length).toBeGreaterThanOrEqual(16);
    for(const [x,z] of [[195.2,55],[220.2,95.6],[202,123],[178.7,94.75]]){
      const grass=residenceParkWashAt(x,z,"grass");
      expect(grass.r).toBeGreaterThan(.25);
      expect(grass.r-grass.b).toBeGreaterThan(.20);
    }
    const blue=residenceParkWashAt(193.1,96.5,"paver");
    expect(blue.b-blue.r).toBeGreaterThan(.26);
    expect(residenceParkWashAt(165,124,"grass").r).toBeLessThan(.03);
  });

  it("populates the whole bed with actual plant instances above the soil and keeps shafts clear",()=>{
    for(const software of [false,true]){
      const {roses,marigolds}=planResidenceLightGardenPlants(software);
      expect(roses.length).toBeGreaterThan(125);
      expect(marigolds.length).toBeGreaterThanOrEqual(RESIDENCE_LIGHT_TREE_SITES.length*(software?5:7));
      for(const tree of RESIDENCE_LIGHT_TREE_SITES){
        const distance=({x,z}:{x:number;z:number})=>Math.hypot(x-tree.x,z-tree.z);
        const inBed=roses.filter(p=>distance(p)<tree.baseRadius);
        expect(inBed.length).toBeGreaterThan(12);
        expect(inBed.some(p=>distance(p)<tree.baseRadius*.65)).toBe(true);
        expect([...inBed,...marigolds].some(p=>distance(p)<tree.baseRadius&&distance(p)>tree.baseRadius*.73)).toBe(true);
        expect(inBed.every(p=>p.y!>=tree.y+.31&&distance(p)>tree.height*.078)).toBe(true);
        expect(marigolds.filter(p=>distance(p)<tree.baseRadius).length).toBeGreaterThanOrEqual(software?5:7);
      }
    }
  });

  it("keeps four entrances connected and the light garden walkable between its planters", async () => {
    vi.spyOn(THREE.TextureLoader.prototype, "load").mockImplementation(() => new THREE.Texture());
    vi.spyOn(GLTFLoader.prototype, "loadAsync").mockImplementation(async (url) => {
      const scene = new THREE.Group();
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
      if(String(url).includes("pool-path-lamp")) mesh.name="Lantern_Glass";
      scene.add(mesh);
      return { scene, scenes: [scene], animations: [], cameras: [], asset: {}, parser: {} as never, userData: {} };
    });
    try {
      const scene = new THREE.Scene(), layer = new THREE.Group();
      scene.add(layer);
      const registered: CityRect[] = [];
      const park = mountResidencePark(layer, true, r => registered.push(r));
      expect(registered).toEqual(expect.arrayContaining(plazaBenchSolids()));
      for (const {x,z} of RESIDENCE_PLAZA_BENCHES) {
        expect(registered.some(r => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1)).toBe(true);
      }

      await vi.waitFor(() => expect(layer.getObjectByName("residence-park-asset-tee-shade-grove")).toBeTruthy());
      const pavement = layer.getObjectByName("residence-park-pavers")!;
      const lawn = layer.getObjectByName("residence-park-open-lawn")!;
      scene.updateMatrixWorld(true);
      const ray = new THREE.Raycaster();
      const hit = (x: number, z: number, m: THREE.Object3D) => {
        ray.set(new THREE.Vector3(x, 3, z), new THREE.Vector3(0, -1, 0));
        return ray.intersectObject(m, false).length > 0;
      };
      const { north, south, west, east } = RESIDENCE_PARK_ENTRANCES;
      expect(hit(north[0], north[1] + .2, pavement)).toBe(true);
      expect(hit(south[0], south[1] - .2, pavement)).toBe(true);
      expect(hit(west[0] + .2, west[1], pavement)).toBe(true);
      expect(hit(east[0] - .2, east[1], pavement)).toBe(true);
      expect(hit(198, 88, pavement)).toBe(true);
      expect(hit(198, 88, lawn)).toBe(true);
      const trees = layer.getObjectByName("residence-park-asset-tee-shade-grove") as THREE.InstancedMesh;
      expect(trees.count).toBe(22); // includes six canopies framing the pool
      expect(layer.getObjectByName("residence-light-garden-plaza")).toBeUndefined();
      for (const [x,z] of [[197.98,52.43],[198.13,57.15],[197.54,59.42],[197.51,65.21]]) {
        ray.set(new THREE.Vector3(x, 3, z), new THREE.Vector3(0,-1,0));
        expect(ray.intersectObject(pavement,false)).toHaveLength(1);
      }
      const floor=pavement as THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>;
      expect(floor.geometry.hasAttribute("uv1")).toBe(true);
      expect(floor.material.emissiveMap?.channel).toBe(1);
      expect(floor.material.emissiveMap?.name).toBe("residence-park-paver-night-field");
      park.prefetch(new THREE.Vector3(197,1.7,88));
      await vi.waitFor(()=>expect(layer.getObjectByName("residence-park-model-lamp-Lantern_Glass")).toBeTruthy());
      const lantern=layer.getObjectByName("residence-park-model-lamp-Lantern_Glass") as THREE.InstancedMesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>;
      expect(lantern.count).toBeGreaterThan(20);
      expect(layer.getObjectByName("residence-park-dish-lamp-posts")).toBeUndefined();
      const rim=layer.getObjectByName("residence-light-tree-cyan-planter-rims") as THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>;
      const roses=layer.getObjectByName("residence-park-asset-red-rose-bush") as THREE.InstancedMesh;
      const marigolds=layer.getObjectByName("residence-park-asset-marigold-edging-row") as THREE.InstancedMesh;
      expect(roses.count).toBeGreaterThan(125);
      expect(marigolds.count).toBeGreaterThan(40);
      const roseDetails=roses.count,marigoldDetails=marigolds.count;
      expect(roses.instanceColor).toBeTruthy();
      park.update(0,new THREE.Vector3(298,1.7,88));
      expect(roses.count).toBeLessThan(roseDetails);
      expect(marigolds.count).toBeLessThan(marigoldDetails);
      expect(roses.count).toBeGreaterThan(roseDetails*.65);
      park.update(0,new THREE.Vector3(272,1.7,88)); // hysteresis near the boundary
      expect(roses.count).toBeLessThan(roseDetails);
      park.update(0,new THREE.Vector3(198,1.7,88));
      expect(roses.count).toBe(roseDetails);
      expect(marigolds.count).toBe(marigoldDetails);
      const soil=layer.getObjectByName("residence-light-tree-garden-infill") as THREE.InstancedMesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>;
      expect(soil.material.map?.name).toBe("saigon/park/garden-loam-color.webp");

      const halo=layer.getObjectByName("residence-park-warm-lantern-halos") as THREE.Points;
      expect(halo.geometry.getAttribute("position").count).toBeGreaterThan(20);
      expect(halo.visible).toBe(false);
      expect(rim).toBeTruthy();
      layer.traverse(o=>expect(o instanceof THREE.Light).toBe(false));

      expect(hit(195,111.8,pavement)).toBe(false);
      const solids=residenceLightTreeSolids();
      expect(RESIDENCE_LIGHT_TREE_SITES.length).toBe(10);
      expect(solids).toHaveLength(RESIDENCE_LIGHT_TREE_SITES.length*3);
      const solid=(x:number,z:number)=>solids.some(r=>x>=r.x0&&x<=r.x1&&z>=r.z0&&z<=r.z1);
      expect(solid(198,88)).toBe(false);
      for(const {x,z} of RESIDENCE_LIGHT_TREE_SITES) {
        expect(hit(x,z,pavement)).toBe(true);
        expect(solid(x,z)).toBe(true);
      }
      const lenses = layer.getObjectByName("residence-park-route-lenses") as THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
      expect(lenses.material.emissiveIntensity).toBe(0);
      park.update(1);
      expect(lenses.material.emissiveIntensity).toBeGreaterThan(1);
      expect(floor.material.emissiveIntensity).toBeGreaterThan(1);
      expect(lantern.material.emissiveIntensity).toBeCloseTo(1.4);
      park.update(1,undefined,.20);
      expect(lantern.material.emissiveIntensity).toBe(0);
      expect(halo.visible).toBe(false);
      park.update(1);
      expect(halo.visible).toBe(true);
      expect(rim.material.emissiveIntensity).toBeGreaterThan(1);
      park.update(0);
      expect(lenses.material.emissiveIntensity).toBe(0);
      expect(floor.material.emissiveIntensity).toBe(0);
      expect(lantern.material.emissiveIntensity).toBe(0);
      expect(halo.visible).toBe(false);
    } finally {
      vi.restoreAllMocks();
    }
  });
  it("binds matching plaza and loam PBR maps on hardware without introducing global lights",async()=>{
    vi.spyOn(THREE.TextureLoader.prototype,"load").mockImplementation(()=>new THREE.Texture());
    vi.spyOn(GLTFLoader.prototype,"loadAsync").mockImplementation(async()=>{
      const scene=new THREE.Group();
      scene.add(new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial()));
      return {scene,scenes:[scene],animations:[],cameras:[],asset:{},parser:{} as never,userData:{}};
    });
    try{
      const scene=new THREE.Scene(),layer=new THREE.Group();
      scene.add(layer);
      mountResidencePark(layer,false);
      const plaza=layer.getObjectByName("residence-park-pavers") as THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>;
      expect(plaza.material.map?.name).toBe("saigon/park/garden-pavers-color.webp");
      expect(plaza.material.normalMap?.name).toBe("saigon/park/garden-pavers-normal.webp");
      expect(plaza.material.roughnessMap?.name).toBe("saigon/park/garden-pavers-roughness.webp");
      const soil=layer.getObjectByName("residence-light-tree-garden-infill") as THREE.InstancedMesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>;
      const coping=layer.getObjectByName("residence-light-tree-planter-coping") as THREE.InstancedMesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>;
      expect(soil.material.normalMap?.name).toBe("saigon/park/garden-loam-normal.webp");
      expect(coping.material.customProgramCacheKey()).toBe("residence-park-local-spill-stone");
      expect(scene.children).toEqual([layer]);
      await vi.waitFor(()=>expect(layer.getObjectByName("residence-park-asset-heliconia-clump")).toBeTruthy());
    }finally{
      vi.restoreAllMocks();
    }
  });

});
