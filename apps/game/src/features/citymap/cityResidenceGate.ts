import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import type { CityRect } from "./cityGen";
import { GATE } from "./cityResidencePlan";
import { LOCAL_B40_PREVIEW, mountResidenceB40, residenceB40ServiceStart } from "./cityResidenceB40";
import { HEDGE_PLANTER_TOP, HEDGE_PLANTER_WIDTH, mountResidenceHedges, planResidenceHedges } from "./cityResidenceHedges";
import { streetClips } from "../testbus/openworld/simulation/streetClips";

export const RESIDENCE_GUARD_POINT = { x: 199.12, z: 18.63 } as const;
export const RESIDENCE_GATE_BOOTH: CityRect = { x0: 199.4, x1: 202.6, z0: 19.6, z1: 22.4 };
export const RESIDENCE_GATE_TRAVEL_SECONDS = 1.15;

type Box = readonly [x: number, y: number, z: number, dx: number, dy: number, dz: number];
const MODEL = "npc-arthur.optimized";
const ASSETS = `${import.meta.env.BASE_URL}assets/`;

function boxes(parent: THREE.Object3D, name: string, material: THREE.Material, specs: readonly Box[], shadows = false) {
  const b = new THREE.InstancedMesh(new THREE.BoxGeometry(), material, specs.length);
  const matrix = new THREE.Matrix4();
  specs.forEach(([x,y,z,dx,dy,dz], i) => {
    b.setMatrixAt(i, matrix.makeScale(dx,dy,dz).setPosition(x,y,z));
  });
  b.name = name;
  b.castShadow = b.receiveShadow = shadows;
  b.computeBoundingSphere();
  parent.add(b);
  return b;
}

function logoTexture(booth: boolean) {
  if (typeof document === "undefined") return null;
  if (!booth) {
    const brand = new THREE.TextureLoader().load(ASSETS + "saigon/residences/song-xanh-wordmark.svg");
    brand.colorSpace = THREE.SRGBColorSpace;
    brand.anisotropy = 4;
    return brand;
  }
  const canvas = document.createElement("canvas");
  canvas.width = 1024; canvas.height = 122;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#f8df94"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.font = "600 74px Arial, sans-serif";
  ctx.fillText("BẢO VỆ  ·  SECURITY", 512, 64);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

function plate(parent: THREE.Object3D, name: string, width: number, height: number, x: number, y: number, z: number, booth = false) {
  const map = logoTexture(booth);
  const mat = new THREE.MeshStandardMaterial({
    map, color: "#fff3d2", metalness: .22, roughness: .63,
    emissive: "#e1b984", emissiveIntensity: .08, transparent: true, alphaTest: .08,
  });
  mat.emissiveMap = map;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(width,height), mat);
  // Avoid drawing a pale temporary plane before the asynchronously loaded artwork is ready.
  if (!booth) {
    m.onBeforeRender = () => { m.material.colorWrite = Boolean(map?.image); };
    mat.depthWrite = false;
  }
  m.name = name;
  m.position.set(x,y,z);
  m.rotation.y = Math.PI;
  parent.add(m);
  return mat;
}

function texture(path: string, software: boolean, color = true) {
  const map = new THREE.TextureLoader().load(ASSETS + path);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = software ? 2 : 6;
  if (color) map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

let guardBytes: Promise<ArrayBuffer|null>|undefined;
export function warmResidenceSecurity() {
  // This request starts before procedural map generation, not as the player approaches the gate.
  guardBytes ??= fetch(`${ASSETS}testbus/ow/models/${MODEL}.glb`,{priority:"high",cache:"force-cache"})
    .then(response=>response.ok?response.arrayBuffer():null).catch(()=>null);
  return guardBytes;
}

async function mountGuard(parent: THREE.Object3D, software: boolean) {
  try {
    const ready=await warmResidenceSecurity();
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const gltf=ready ? await loader.parseAsync(ready,`${ASSETS}testbus/ow/models/`)
      : await loader.loadAsync(`${ASSETS}testbus/ow/models/${MODEL}.glb`);
    if (!parent.parent) return;
    const model = gltf.scene;
    const bounds = new THREE.Box3().setFromObject(model, true);
    const size = bounds.getSize(new THREE.Vector3());
    if (!Number.isFinite(size.y) || size.y <= .05) return;
    const scale = 1.74 / size.y;
    const center = bounds.getCenter(new THREE.Vector3());
    const clipsReady = streetClips(MODEL, model, gltf.animations);
    model.scale.setScalar(scale);
    model.position.set(-center.x*scale,-bounds.min.y*scale,-center.z*scale);
    model.traverse(o => {
      if (!(o instanceof THREE.Mesh)) return;
      o.castShadow = o.receiveShadow = !software;
    });
    const guard = new THREE.Group();
    guard.name = "residence-security-guard";
    guard.position.set(RESIDENCE_GUARD_POINT.x,.16,RESIDENCE_GUARD_POINT.z);
    guard.rotation.y = -2.66;
    guard.add(model);
    parent.add(guard);
    const clips = await clipsReady;
    if (!clips.idle || !parent.parent) return;
    const mixer = new THREE.AnimationMixer(model);
    mixer.clipAction(clips.idle).play();
    return mixer;
  } catch (error) {
    console.warn("[residence] Security character unavailable", error);
  }
}

type Beam = readonly [a: THREE.Vector3, b: THREE.Vector3, width: number];
const pt = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function tubes(parent: THREE.Object3D, name: string, material: THREE.Material, sections: readonly Beam[], shadows = false) {
  const mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(.5,.5,1,6), material, sections.length);
  const axis = pt(0,1,0), direction = pt(0,0,0), mid = pt(0,0,0);
  const transform = new THREE.Matrix4(), rotation = new THREE.Quaternion(), size = pt(0,0,0);
  sections.forEach(([a,b,w], index) => {
    direction.subVectors(b,a);
    size.set(w,direction.length(),w);
    mid.copy(a).lerp(b,.5);
    rotation.setFromUnitVectors(axis,direction.normalize());
    mesh.setMatrixAt(index,transform.compose(mid,rotation,size));
  });
  mesh.name = name;
  mesh.castShadow = mesh.receiveShadow = shadows;
  mesh.computeBoundingSphere();
  parent.add(mesh);
}

/** Two jewel-crowned steel "trees" and a light truss, rather than a solid portal.
 * Based on the architectural inspiration; all ground contact stays within the old pier footprint. */
function mountJewelCanopy(parent: THREE.Object3D, stone: THREE.Material, brass: THREE.Material,
    steel: THREE.Material, lamps: THREE.Material, shadows: boolean) {
  const {x,z,halfWidth:w} = GATE;
  const ribs: Beam[] = [], seams: Beam[] = [], lights: Beam[] = [];
  const verts: number[] = [], colors: number[] = [];
  const hues = ["#347b62","#1e595a","#69a68c","#707359","#90b5a3","#2e6d6c","#237068","#426a60",
    "#9dbc9b","#477473","#5b8a7e","#25867b","#458366","#59837b","#3d6d5e","#b6ba76"].map(v=>new THREE.Color(v));
  const panel = (a: THREE.Vector3,b: THREE.Vector3,c: THREE.Vector3,color:number) => {
    const hue=hues[color%hues.length];
    for (const p of [a,b,c]) {
      verts.push(p.x,p.y,p.z);
      colors.push(hue.r,hue.g,hue.b);
    }
  };
  const piers: Box[] = [];
  const foot = w+.49;
  for (const side of [-1,1]) {
    const px=x+side*foot;
    piers.push([px,.115,z,.86,.23,1.65], [px,.274,z,.74,.13,1.28]);
    const cpx=px+side*.17;
    const ring=(height:number,rx:number,rz:number,turn=0) => Array.from({length:8},(_,k)=>{
      const a=k*Math.PI/4+Math.PI/8+turn;
      return pt(cpx+Math.cos(a)*rx,height, z+Math.sin(a)*rz);
    });
    const neck=ring(3.78,.33,.34,-.11);
    const flare=ring(4.51,.86,.75,-.08);
    const belt=ring(5.37,1.51,1.02);
    const shoulder=ring(5.82,1.12,.81,.06);
    const top=ring(5.97,.50,.40,.07);
    for(let k=0;k<8;k++) {
      const j=(k+1)%8;
      // Each triangular panel has physical edges and a different surface shade.
      const bands = [neck,flare,belt,shoulder,top];
      for (let n=1;n<bands.length;n++) {
        const a=bands[n-1], b=bands[n];
        panel(a[k],b[k],b[j],k*3+n+Number(side>0)*5);
        panel(a[k],b[j],a[j],k*5+n+5);
        seams.push([b[k],b[j],n===2?.060:.040],[a[k],b[k],.044]);
        if(n>1) seams.push([a[k],b[j],.026]);
      }
      panel(top[k],pt(cpx,6.04,z),top[j],k+8);
      const angle=k*Math.PI/4+Math.PI/8;
      const base=pt(px+Math.cos(angle)*.26,.32,z+Math.sin(angle)*.36);
      const shin=pt(px+Math.cos(angle)*.24,2.52,z+Math.sin(angle)*.29);
      const fork=pt((px+cpx)*.5+Math.cos(angle)*.26,3.34,z+Math.sin(angle)*.30);
      ribs.push([base,shin,.098],[shin,fork,.089],[fork,neck[k],.078],[neck[k],flare[k],.058]);
      if(k%2===1) {
        lights.push([base.clone().add(pt(0,0,-.028)),shin.clone().add(pt(0,0,-.028)),.024],
          [shin.clone().add(pt(0,0,-.028)),fork.clone().add(pt(0,0,-.028)),.021]);
      }
    }
    seams.push(...neck.map((p,k):Beam=>[p,neck[(k+1)%8],.046]));
  }
  boxes(parent,"residence-gate-limestone-plinths",stone,piers,shadows);
  const shell=new THREE.BufferGeometry();
  shell.setAttribute("position",new THREE.Float32BufferAttribute(verts,3));
  shell.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  shell.computeVertexNormals();
  const jewel=new THREE.Mesh(shell,new THREE.MeshStandardMaterial({
    vertexColors:true,side:THREE.DoubleSide,roughness:.34,metalness:.30,color:"#ffffff",
  }));
  jewel.name="residence-gate-emerald-crowns";
  jewel.castShadow=jewel.receiveShadow=shadows;
  parent.add(jewel);

  // Thin ribs sandwich a shallow teal roof ribbon, keeping the view of towers open.
  boxes(parent,"residence-gate-canopy-bridge",steel,[
    [x,4.70,z,7.57,.11,1.53],[x,4.78,z,7.63,.035,1.59],
    [x,4.91,z-.80,7.64,.037,.067],[x,4.91,z+.80,7.64,.037,.067],
  ],shadows);
  for (const dz of [-.83,.83]) {
    const start=x-3.82, end=x+3.82;
    seams.push([pt(start,4.94,z+dz),pt(end,4.94,z+dz),.065],
      [pt(start,4.58,z+dz),pt(end,4.58,z+dz),.058]);
    for(let i=0;i<14;i++) {
      const xa=THREE.MathUtils.lerp(start,end,i/14), xb=THREE.MathUtils.lerp(start,end,(i+1)/14);
      seams.push([pt(xa,i%2===0?4.94:4.58,z+dz),pt(xb,i%2===0?4.58:4.94,z+dz),.039]);
    }
    lights.push([pt(start+.29,4.58,z+dz*.73),pt(end-.29,4.58,z+dz*.73),.021]);
  }
  tubes(parent,"residence-gate-gold-ribs",brass,ribs,shadows);
  tubes(parent,"residence-gate-gold-truss",brass,seams,shadows);
  tubes(parent,"residence-main-entrance-lighting",lamps,lights);
}

/** Street-facing canopy, guard booth, low boundary fence and split gates. */
export function mountResidenceGate(parent: THREE.Object3D, parcel: CityRect, software: boolean): {
  update(dt: number, open: boolean, nightFactor: number): void;
} {
  const main = new THREE.Group();
  main.name = "residence-front-gate";
  parent.add(main);
  const shadows = !software;
  const map = texture("testbus/ow/images/q1/concrete_wall_007-map.webp", software);
  const stone = new THREE.MeshStandardMaterial({
    color: "#e1dbcb", map, roughness: .87,
    normalMap: software ? null : texture("testbus/ow/images/q1/concrete_wall_007-normal.webp", software, false),
    normalScale: new THREE.Vector2(.32,.32),
  });
  const frame = new THREE.MeshStandardMaterial({ color: "#293c3d", roughness: .5, metalness: .48 });
  const bronze = new THREE.MeshStandardMaterial({ color: "#98805f", roughness: .48, metalness: .43 });
  const frostedGlass = new THREE.MeshStandardMaterial({ color: "#95b9ae", roughness: .29, metalness: .12, transparent: true, opacity: .29, depthWrite: false, side: THREE.DoubleSide });
  const innerWall = new THREE.MeshStandardMaterial({ color: "#c9c5b6", roughness: .84 });
  const lamps = new THREE.MeshStandardMaterial({ color: "#f3ddaf", roughness: .5, emissive: "#ffce86", emissiveIntensity: 0 });

  const { x, z, halfWidth: w } = GATE;
  const gilding = new THREE.MeshStandardMaterial({
    color:"#d3ae62",metalness:.59,roughness:.32,
  });
  mountJewelCanopy(main,stone,gilding,frame,lamps,shadows);
  const logo = plate(main,"residence-song-xanh-sign",6.14,1.276,x,5.45,z-.853);

  const boothX = 201, boothZ = 21;
  boxes(main, "residence-security-booth-surfaces", stone, [
    [boothX,.13,boothZ,3.2,.24,2.8], [boothX,.41,boothZ,3.11,.38,2.7],
    [boothX,2.68,boothZ,3.49,.15,3.06], [boothX,2.83,boothZ,3.32,.14,2.89],
  ], shadows);
  boxes(main, "residence-security-booth-interior", innerWall, [
    [boothX+.08,1.45,boothZ+1.27,3.00,2.1,.12],
    [boothX-.98,.82,boothZ+.95,.56,.60,.55],
    [boothX+.12,.83,boothZ-.53,1.95,.47,.40],
  ]);
  boxes(main, "residence-security-booth-mullions", frame, [
    [boothX,2.45,boothZ,3.20,.30,2.80],
    [boothX,.62,boothZ-1.35,3.07,.102,.10], [boothX,2.08,boothZ-1.35,3.07,.095,.10],
    ...[-1,1].flatMap(side => [
      [boothX+side*1.52,1.46,boothZ-1.33,.087,1.89,.10] as const,
      [boothX+side*1.52,1.46,boothZ+1.32,.087,1.89,.10] as const,
      [boothX+side*1.52,.62,boothZ,.102,.10,2.64] as const,
      [boothX+side*1.52,2.08,boothZ,.102,.10,2.64] as const,
    ]),
    [boothX-.46,1.44,boothZ-1.36,.077,1.58,.09],
    [boothX+.51,1.44,boothZ-1.36,.077,1.58,.09],
  ]);
  boxes(main, "residence-security-window-glass", frostedGlass, [
    [boothX,1.36,boothZ-1.365,3.02,1.41,.016],
    [boothX-1.50,1.36,boothZ,.016,1.41,2.60],
    [boothX+1.50,1.36,boothZ,.016,1.41,2.60],
  ]);
  boxes(main, "residence-security-fascia-trims", gilding, [
    [boothX,2.631,boothZ-1.535,3.53,.028,.047],
    [boothX,2.536,boothZ-1.421,3.23,.023,.048],
    [boothX,2.322,boothZ-1.422,3.23,.023,.048],
  ]);
  const boothSign = plate(main,"residence-guard-sign",2.35,.28,boothX,2.45,boothZ-1.406,true);
  boxes(main, "residence-guard-booth-light-strip", lamps, [[boothX,2.286,boothZ-.04,2.53,.036,.084]]);

  const west = parcel.x0 + 1, east = parcel.x1 - 1, south = parcel.z1 - 1;
  const fencePlinth: Box[] = [], fenceBeams: Box[] = [], pickets: Box[] = [];
  const serviceBeams: Box[] = [], servicePickets: Box[] = [];
  const serviceStart = residenceB40ServiceStart(west, east);
  const fence = (a: number,b: number,c: number,d: number, rear = false) => {
    const horizontal = Math.abs(c-a) >= Math.abs(d-b);
    const len = horizontal ? Math.abs(c-a) : Math.abs(d-b);
    if (len <= .1) return;
    const sx = (a+c)/2, sz = (b+d)/2;
    fencePlinth.push([sx,.14,sz,horizontal?len:.33,.28,horizontal?.33:len]);
    const rails = (target: Box[], cx: number, width: number) => {
      if (width <= .1) return;
      target.push([cx,1.48,sz,horizontal?width:.075,.055,horizontal?.075:width],
        [cx,.40,sz,horizontal?width:.07,.045,horizontal?.07:width]);
    };
    if (rear) {
      rails(fenceBeams, (a+serviceStart)/2, serviceStart-a);
      rails(serviceBeams, (serviceStart+c)/2, c-serviceStart);
    } else {
      rails(fenceBeams, sx, len);
    }
    const segments = Math.ceil(len/4.8);
    for(let j=0;j<=segments;j++){
      const f=j/segments;
      fencePlinth.push([a+(c-a)*f,.80,b+(d-b)*f,.29,1.61,.29]);
    }
    const bars = Math.floor(len/.58);
    for(let j=1;j<=bars;j++){
      const f=(j - .5)/bars;
      const barX = a+(c-a)*f;
      (rear && barX >= serviceStart ? servicePickets : pickets)
        .push([barX,.92,b+(d-b)*f,.042,1.10,.042]);
    }
  };
  fence(west,z,x-w,z);
  fence(x+w,z,east,z);
  fence(west,z,west,south);
  fence(east,z,east,south);
  fence(west,south,east,south,LOCAL_B40_PREVIEW);
  boxes(main,"residence-fence-plinth-and-posts",stone,fencePlinth);
  boxes(main,"residence-fence-rails",frame,fenceBeams);
  boxes(main,"residence-fence-pickets",bronze,pickets);
  if (serviceBeams.length && servicePickets.length) {
    const serviceFallback = new THREE.Group();
    serviceFallback.name = "residence-service-rail-fallback";
    main.add(serviceFallback);
    boxes(serviceFallback,"residence-service-rails",frame,serviceBeams);
    boxes(serviceFallback,"residence-service-pickets",bronze,servicePickets);
    void mountResidenceB40(main,serviceFallback,serviceStart,east,south,software);
  }

  // Blue-gray masonry beds belong in front of the existing iron barrier, not in its access lane.
  const hedges=planResidenceHedges(parcel);
  const masonry=new THREE.MeshStandardMaterial({
    color:"#8d9292",map:texture("testbus/ow/images/q1/grey_plaster_02-map.webp",software),
    roughness:.89,
  });
  const cap=new THREE.MeshStandardMaterial({color:"#62696c",roughness:.9});
  const mortar=new THREE.MeshStandardMaterial({color:"#626762",roughness:.9});
  const beds: Box[]=[], coping: Box[]=[], backing: Box[]=[];
  for(const {x,z,width,yaw} of hedges.beds) {
    const horiz=yaw===0;
    const w=horiz?width-.012:HEDGE_PLANTER_WIDTH,d=horiz?HEDGE_PLANTER_WIDTH:width-.012;
    const edge=HEDGE_PLANTER_WIDTH+.032;
    beds.push([x,.162,z,w,.256,d]);
    coping.push([x,HEDGE_PLANTER_TOP-.015,z,horiz?width-.008:edge,.037,horiz?edge:width-.008]);
  }
  for(const {x0,x1,z0,z1} of hedges.runs) {
    const w=x1-x0||HEDGE_PLANTER_WIDTH-.02,d=z1-z0||HEDGE_PLANTER_WIDTH-.02;
    backing.push([(x0+x1)*.5,.151,(z0+z1)*.5,w,.280,d]);
  }
  boxes(main,"residence-hedge-masonry-planters",masonry,beds);
  boxes(main,"residence-hedge-coping",cap,coping);
  boxes(main,"residence-hedge-planter-joints",mortar,backing);
  void mountResidenceHedges(main,hedges.batches,software);

  const leaves = [-1,1].map(side => {
    const gate = new THREE.Group();
    gate.name = side < 0 ? "residence-slide-left" : "residence-slide-right";
    const span = w - .04;
    const panels: Box[] = Array.from({ length: 13 }, (_, i) =>
      [-span/2 + .115 + ((span-.23)/12)*i, .944, 0, .045, 1.166, .057]);
    boxes(gate,"residence-gate-leaf-bars",frame,panels);
    boxes(gate,"residence-gate-gilt-inlay",gilding,[[0,1.50,-.030,span,.025,.039]]);
    boxes(gate,"residence-gate-leaf-rails",frame,[
      [0,1.58,0,span,.074,.084], [0,.30,0,span,.075,.084],
      [-span/2+.028,.945,0,.066,1.25,.070], [span/2-.028,.945,0,.066,1.25,.070],
    ],shadows);
    gate.position.set(x+side*w/2,0,z-.105);
    main.add(gate);
    return { gate, side };
  });

  let mixer: THREE.AnimationMixer | undefined;
  void mountGuard(main,software).then(m => { mixer = m; });
  let travel = 0;
  return {
    update(dt: number, open: boolean, nightFactor: number) {
      const seconds = Math.min(Math.max(dt,0),.1);
      travel = THREE.MathUtils.clamp(travel + seconds/RESIDENCE_GATE_TRAVEL_SECONDS*(open ? 1 : -1),0,1);
      const edge = travel*travel*(3-2*travel);
      for (const { gate, side } of leaves) gate.position.x = x+side*(w/2 + edge*(w+.065));
      const night = THREE.MathUtils.smoothstep(nightFactor,.22,.90);
      logo.emissiveIntensity = boothSign.emissiveIntensity = .06+1.32*night;
      lamps.emissiveIntensity = .05 + 2.15*night;
      mixer?.update(seconds);
    },
  };
}
