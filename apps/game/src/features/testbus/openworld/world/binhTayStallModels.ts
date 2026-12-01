import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { BINH_TAY_STALLS, MARKET_ASSETS } from "./binhTayMarket";
import { planBinhTayInterior, type MarketModel } from "./binhTayInteriorFixtures";
import { contactMaterial, disposeScene } from "../simulation/scene-kit";
import { mountBinhTayDryGoods } from "./binhTayDryGoods";
import { browserFrameWork } from "../../../../game/world/streaming/frameWorkQueue";

function prepareFixture(scene:T.Object3D,signal:AbortSignal|undefined,attach:()=>boolean):Promise<boolean> {
  return new Promise((resolve,reject)=>{
    if(signal?.aborted){disposeScene(scene);resolve(false);return;}
    const cancel=browserFrameWork.enqueue("hydrate",()=>{
      signal?.removeEventListener("abort",abort);
      try {
        const mounted=attach();
        if(!mounted)disposeScene(scene);
        resolve(mounted);
      } catch(error){disposeScene(scene);reject(error);}
    },true);
    function abort(){cancel();disposeScene(scene);resolve(false);}
    signal?.addEventListener("abort",abort,{once:true});
  });
}

const MODEL_FILE: Record<MarketModel,string> = {
  "produce-crate-stall":"fixtures/produce-crate-stall.glb",
  "foam-spring-onions":"fixtures/foam-spring-onions.glb",
  meat:"meat.glb",
  "rau-a":"rau-a.glb","rau-b":"rau-b.glb","clothes-rack":"clothes-rack.glb",
  produce:"produce.glb", cloth:"cloth.glb", bakery:"bakery.glb",
  "display-case":"fixtures/glass-table-display-case.glb",
  "stock-shelf":"fixtures/grocery-shelf-run.glb",
  crate:"fixtures/wooden-crate.glb", sack:"fixtures/tied-burlap-sack.glb",
  apples:"fixtures/crate-of-apples.glb", "wall-fan":"fixtures/wall-exhaust-fan.glb",
};

export async function mountBinhTayStallModels(root: T.Group, signal?:AbortSignal): Promise<void> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const {fixtures,jars} = planBinhTayInterior(BINH_TAY_STALLS);
  const kinds=[...new Set(fixtures.map(s=>s.model))];
  const loaded: MarketModel[]=[];
  let next=0;
  async function buildKind(kind:MarketModel) {
    try {
      const { scene } = await loader.loadAsync(`${MARKET_ASSETS}${MODEL_FILE[kind]}`);
      const mounted=await prepareFixture(scene,signal,()=>{
        if(kind==="clothes-rack")scene.rotation.y=Math.PI/2;
        scene.updateMatrixWorld(true);
        const bounds = new T.Box3().setFromObject(scene);
        const size = bounds.getSize(new T.Vector3());
        const at = bounds.getCenter(new T.Vector3());
        if (bounds.isEmpty() || !(size.x > 0.05 && size.y > 0.05 && size.z > 0.05)) return false;
        const slots = fixtures.filter(s => s.model === kind);
        const hasTint = slots.some(slot => slot.tint);
        const translations = slots.map(s => {
          const fit = Math.min(1, s.width / size.x, s.depth / size.z);
          // Retail fixtures are specifically rescaled to ergonomically fit their real stall bay.
          const scale = s.height ? new T.Matrix4().makeScale(s.width/size.x,s.height/size.y,s.depth/size.z)
            : new T.Matrix4().makeScale(fit,fit,fit);
          return new T.Matrix4().makeTranslation(s.x, s.y, s.z)
            .multiply(new T.Matrix4().makeRotationY(s.yaw)).multiply(scale)
            .multiply(new T.Matrix4().makeTranslation(-at.x, -(s.centerY ? at.y : bounds.min.y), -at.z));
        });
        const pack = new T.Group();
        pack.name = `BinhTay-model-${kind}`;
        scene.traverse(o => {
          const mesh = o as T.Mesh<T.BufferGeometry, T.Material>;
          if (!mesh.isMesh || Array.isArray(mesh.material)) return;
          const material=mesh.material;
          // A sheer glass sheet retains the display case's model and visible stock without forcing
          // a whole-world transmission prepass for three small counters.
          if (material instanceof T.MeshPhysicalMaterial && material.transmission > 0) {
            material.transmission=0;
            material.opacity=.14;
            material.transparent=true;
            material.depthWrite=false;
            material.roughness=.18;
            material.side=T.FrontSide;
            material.needsUpdate=true;
          }
          const each = new T.InstancedMesh(mesh.geometry, material, slots.length);
          const mat = new T.Matrix4();
          const neutral=new T.Color("#fff");
          for (let i = 0; i < slots.length; i++) {
            each.setMatrixAt(i, mat.multiplyMatrices(translations[i], mesh.matrixWorld));
            if (hasTint) each.setColorAt(i, slots[i].tint ? new T.Color(slots[i].tint) : neutral);
          }
          each.computeBoundingSphere();
          each.receiveShadow = true;
          each.castShadow = false;
          each.matrixAutoUpdate = false;
          pack.add(each);
        });
        if (pack.children.length) root.add(pack);
        return pack.children.length>0;
      });
      if(mounted)loaded.push(kind);
    } catch (error) {
      if(!signal?.aborted)console.warn(`[Bình Tây] couldn't load ${kind} stall`, error);
    }
  }
  // Bound model fetch/decode concurrency inside this one chunk. Each completed model
  // is instanced on a separate preparation turn instead of a single burst.
  const worker=async()=>{
    while(!signal?.aborted&&next<kinds.length)await buildKind(kinds[next++]);
  };
  await Promise.all([worker(),worker()]);
  if(signal?.aborted)return;
  // Ground the stall legs and packed stock without separate shadow-casting passes per model.
  const onFloor = fixtures.filter(f => !f.centerY && f.y < 0.30 && loaded.includes(f.model));
  const contacts = new T.InstancedMesh(new T.PlaneGeometry(1, 1), contactMaterial(0.59), onFloor.length);
  const transform = new T.Object3D();
  transform.rotation.order = "YXZ";
  for (const [i, f] of onFloor.entries()) {
    transform.position.set(f.x, f.y + 0.006, f.z);
    transform.rotation.set(-Math.PI / 2, f.yaw, 0);
    transform.scale.set(f.width * 1.32, f.depth * 1.44, 1);
    transform.updateMatrix();
    contacts.setMatrixAt(i, transform.matrix);
  }
  contacts.computeBoundingSphere();
  contacts.name = "BinhTay-stock-contact-shadows";
  root.add(contacts);
  // No hovering props if the browser fails to decode the actual table.
  if (loaded.includes("display-case")) mountBinhTayDryGoods(root, jars);
}
