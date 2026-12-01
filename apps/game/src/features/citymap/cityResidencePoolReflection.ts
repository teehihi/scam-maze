import * as T from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import type { CityRect } from "./cityGen";

const BANK_MESH = /^residence-(facade-|architecture-batch|park-asset-|pool-perimeter-natural-beds|pool-(?:real|model)-lamp-|pool-limestone-deck|pool-coping|pool-sun-shelf-coping|pool-umbrella|pool-palm|pool-island-)/;
const period = 1000 / 9;

type Surface = T.Mesh<T.BufferGeometry, T.ShaderMaterial>;

export function isPoolReflectionView(bounds: CityRect, view: T.Vector3, surfaceY: number) {
  return view.y > surfaceY + .06 && view.y < surfaceY + 12 &&
    view.x > bounds.x0 - 9 && view.x < bounds.x1 + 9 &&
    view.z > bounds.z0 - 9 && view.z < bounds.z1 + 9;
}

export function mountPoolBankReflection(parent: T.Object3D, bounds: CityRect, surfaceY: number) {
  const input = {
    poolReflectionMap:{value:null as T.Texture | null},
    poolReflectionVP:{value:new T.Matrix4()},
  };

  // The reflection scene borrows only the district's exterior meshes. No traffic,
  // gameplay, interiors, water surfaces, or shadow pass are rendered recursively.
  const bank = new T.Scene();
  if (import.meta.env.DEV) bank.name = "song-xanh-pool-reflection";
  bank.add(new T.HemisphereLight(0xe6f0ff,0x9ca59b,1.25));
  const borrowed = new Map<T.Mesh,T.Mesh>();
  const where = new T.Vector3(), oldPos = new T.Vector3(Infinity,Infinity,Infinity);
  const oldRotation = new T.Quaternion(), rotation = new T.Quaternion();
  const clear = new T.Color();
  const worldToMirror = new T.Matrix4();
  let reflector: Reflector | undefined;
  let lastCapture = -Infinity, lastIndex = -Infinity, captured = false, disposed = false;
  let projectionX = 0;
  const district = parent.parent;
  const poolPlane = new T.Vector3();

  function index() {
    district?.traverseVisible(o => {
      if (!(o instanceof T.Mesh) || !BANK_MESH.test(o.name) || borrowed.has(o)) return;
      const instance = o.clone(false);
      instance.name = o.name;
      instance.layers.set(0);
      instance.matrixAutoUpdate = false;
      instance.castShadow = instance.receiveShadow = false;
      bank.add(instance);
      borrowed.set(o,instance);
    });
  }

  function frame(renderer:T.WebGLRenderer, scene:T.Scene, camera:T.Camera, daylight:boolean) {
    if (disposed) return;
    // Allow only the player's perspective and exclude secondary mirrored views.
    where.setFromMatrixPosition(camera.matrixWorld);
    if (!daylight || !(camera instanceof T.PerspectiveCamera) ||
        !isPoolReflectionView(bounds,where,surfaceY)) {
      // Secondary camera renders must not erase the primary camera's last capture.
      return;
    }
    const now = performance.now();
    if (now - lastCapture < period) return;
    rotation.setFromRotationMatrix(camera.matrixWorld);
    if (captured && now-lastCapture<700 && oldPos.distanceToSquared(where)<.018**2 &&
        oldRotation.angleTo(rotation)<.006 && projectionX===camera.projectionMatrix.elements[0]) return;

    if (!reflector) {
      reflector = new Reflector(new T.PlaneGeometry(1,1),{textureWidth:320,textureHeight:180,clipBias:.002,multisample:0});
      reflector.rotation.x = -Math.PI/2;
      reflector.position.copy(poolPlane.set((bounds.x0+bounds.x1)/2,surfaceY,(bounds.z0+bounds.z1)/2));
      reflector.updateMatrixWorld(true);
      input.poolReflectionMap.value = reflector.getRenderTarget().texture;
    }
    if (now-lastIndex>550) { index(); lastIndex=now; }
    if(!borrowed.size) return;
    for (const [src,dst] of borrowed) {
      dst.matrix.copy(src.matrixWorld);
      dst.matrixWorldNeedsUpdate = true;
      // Includes the visibility of selectable façade detail meshes / instanced vegetation.
      dst.visible = src.visible && !!src.parent?.visible;
    }
    bank.environment = scene.environment;
    bank.environmentIntensity = scene.environmentIntensity;
    const oldAlpha=renderer.getClearAlpha();
    renderer.getClearColor(clear);
    const oldTarget=renderer.getRenderTarget(), oldXr=renderer.xr.enabled, oldShadow=renderer.shadowMap.autoUpdate;
    const mirrorMaterial = reflector.material as T.ShaderMaterial;
    try {
      renderer.setClearColor(0x000000,0);
      reflector.onBeforeRender(renderer,bank,camera,reflector.geometry,mirrorMaterial,null as never);
      const textureMatrix=mirrorMaterial.uniforms.textureMatrix.value as T.Matrix4;
      // Reflector's matrix includes its local transformation; water vertices are in world space.
      input.poolReflectionVP.value.multiplyMatrices(textureMatrix, worldToMirror.copy(reflector.matrixWorld).invert());
      captured=true;
      oldPos.copy(where);oldRotation.copy(rotation);
      projectionX=camera.projectionMatrix.elements[0];lastCapture=now;
    } finally {
      renderer.setClearColor(clear,oldAlpha);
      if(renderer.getRenderTarget()!==oldTarget)renderer.setRenderTarget(oldTarget);
      renderer.xr.enabled=oldXr;renderer.shadowMap.autoUpdate=oldShadow;
    }
  }

  function apply(mesh: Surface, daylight:()=>boolean) {
    mesh.onBeforeRender=(r,s,c)=>{
      const eligible=daylight() && isPoolReflectionView(bounds,where.setFromMatrixPosition(c.matrixWorld),surfaceY);
      if(eligible) frame(r,s,c,true);
      mesh.material.uniforms.poolReflectionReady.value=eligible && captured ? 1 : 0;
    };
  }

  return {input,apply,dispose(){
    if(disposed)return;
    disposed=true;reflector?.geometry.dispose();reflector?.dispose();
    borrowed.clear();bank.clear();
  }};
}
