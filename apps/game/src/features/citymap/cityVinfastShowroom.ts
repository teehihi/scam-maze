import type { StageCityAsset } from "./cityAssetReveal";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { CityRect } from "./cityGen";
import { VEHICLES } from "./cityShowroom";
import { VINFAST_BUILDING as B, VINFAST_LOT as LOT, VINFAST_X as CENTER, VINFAST_FLOOR_Y as GROUND,
  VINFAST_DOOR_WIDTH as DOOR, VINFAST_CARS, vinfastWallColliders } from "./vinfastShowroomSite";

const asset = (path:string) => `${import.meta.env.BASE_URL}assets/${path}`;
const width = B.x1-B.x0, depth = B.z1-B.z0, middleZ = (B.z0+B.z1)/2;
const CEILING = 4.83;
type CanvasPaint = (p: CanvasRenderingContext2D, w: number, h: number) => void;
function canvasMap(w:number,h:number,paint:CanvasPaint) {
  const canvas = document.createElement("canvas"); canvas.width=w; canvas.height=h;
  paint(canvas.getContext("2d")!,w,h);
  const t=new T.CanvasTexture(canvas); t.colorSpace=T.SRGBColorSpace; return t;
}

function wordmark(p:CanvasRenderingContext2D,x:number,y:number,w:number,h:number) {
  const v=new Path2D("M 0 2 L 42 34 L 50 58 L 57 34 L 100 2 L 78 43 L 57 68 L 50 72 L 43 68 L 22 43 Z M 16 18 L 34 42 L 48 62 L 34 36 Z M 84 18 L 66 36 L 52 62 L 66 42 Z");
  p.save(); p.translate(x,y); p.scale(w/100,h/72);
  const metal=p.createLinearGradient(0,0,0,72);metal.addColorStop(0,"#fff");metal.addColorStop(.45,"#a8b9ca");metal.addColorStop(.55,"#ecf8ff");metal.addColorStop(1,"#819bb3");
  p.fillStyle=metal; p.fill(v,"evenodd"); p.restore();
}

function facadeMap(kind:"front"|"interior"|"card", label = "") {
  if (kind==="front") return canvasMap(1536,160,(p,w,h)=>{
    const grad=p.createLinearGradient(0,0,0,h);grad.addColorStop(0,"#7390ae");grad.addColorStop(.98,"#3d5672");
    p.fillStyle=grad;p.fillRect(0,0,w,h);p.fillStyle="#2358b5";p.beginPath();p.moveTo(0,0);p.lineTo(378,0);p.lineTo(311,h);p.lineTo(0,h);p.closePath();p.fill();
    p.strokeStyle="#a7bcd024";for(let x=0;x<w;x+=124){p.beginPath();p.moveTo(x,0);p.lineTo(x,h);p.stroke();}
    p.fillStyle="#dbe4ee";p.fillRect(0,h-3,w,2);
    wordmark(p,123,28,118,96);
    p.textBaseline="middle";p.fillStyle="#f1f6ff";p.font="600 32px Arial";p.fillText("ĐẠI LỘ 3/2",421,90);
    p.font="bold 69px Arial";p.shadowColor="#112438";p.shadowBlur=5;p.shadowOffsetY=4;p.fillText("V I N F A S T",875,88,602);
  });
  if (kind==="interior") return canvasMap(1024,360,(p,w,h)=>{
    const tint=p.createLinearGradient(0,0,0,h);tint.addColorStop(0,"#e2ebf2");tint.addColorStop(1,"#829cb8");
    p.fillStyle=tint;p.fillRect(0,0,w,h);p.strokeStyle="#f8fbff";p.lineWidth=6;
    p.beginPath();p.moveTo(8,247);p.bezierCurveTo(18,90,84,31,221,28);p.lineTo(w,28);p.stroke();
    p.strokeStyle="#b2c5d5";for(let x=256;x<w;x+=128){p.beginPath();p.moveTo(x,35);p.lineTo(x,h);p.stroke();}
    wordmark(p,454,85,116,94);p.textAlign="center";p.fillStyle="#1a4166";p.font="bold 42px Arial";p.fillText("V I N F A S T",512,236);
    p.font="600 23px Arial";p.fillText("KHÔNG GIAN TRƯNG BÀY XE ĐIỆN",512,292);
  });
  return canvasMap(256,256,(p,w,h)=>{
    p.fillStyle="#ecf1f3";p.fillRect(0,0,w,h);p.fillStyle="#2055a5";p.fillRect(0,0,w,16);
    p.font="bold 80px Arial";p.textAlign="center";p.fillText(label,w/2,131);
    p.fillStyle="#4e6480";p.font="bold 21px Arial";p.fillText("XE TRƯNG BÀY",w/2,185);
  });
}

function ribbedAluminum() {
  const tex=canvasMap(256,64,(p,w,h)=>{
    for(let x=0;x<w;x++){
      const phase=(x%16)/16, t=phase<.09?174:Math.round(220+10*Math.cos(phase*Math.PI*2));
      p.fillStyle=`rgb(${t},${t+3},${t+5})`;p.fillRect(x,0,1,h);
    }
    p.fillStyle="#bac6cf";p.fillRect(0,0,w,1);
  });
  tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.repeat.set(9,1);return tex;
}

function porcelain() {
  const tex=canvasMap(256,256,(p,w,h)=>{
    const data=p.createImageData(w,h);let seed=4581;
    for(let y=0;y<h;y++) for(let x=0;x<w;x++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const fine=(seed/4294967296-.5)*7;
      const vein=Math.sin(x*.021+y*.013+Math.sin(y*.048)*1.38)*3.2;
      const seam=x<2||y<2?29:x<4||y<4?8:0;
      const j=(y*w+x)*4;
      data.data[j]=206+fine+vein-seam;data.data[j+1]=204+fine+vein-seam;
      data.data[j+2]=200+fine+vein-seam;data.data[j+3]=255;
    }
    p.putImageData(data,0,0);
  });
  tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.repeat.set(width/.90,depth/.90);return tex;
}

/** Clip all three weather particle passes under this roof, leaving street rain visible. */
function shelterFromRain(scene: T.Scene) {
  const patched: { material:T.ShaderMaterial; vertex:string; fragment:string }[] = [];
  const range = `vVinfastRain.x > ${B.x0} && vVinfastRain.x < ${B.x1} &&
    vVinfastRain.z > ${B.z0} && vVinfastRain.z < ${B.z1} && vVinfastRain.y < 5.41`;
  scene.getObjectByName("AAARealisticRainSystem")?.traverse(o => {
    if (!(o instanceof T.Mesh || o instanceof T.LineSegments) || !(o.material instanceof T.ShaderMaterial)) return;
    const material=o.material;
    const out=/gl_Position = projectionMatrix \* viewMatrix \* vec4\((q|worldPos), 1\.0\);/;
    const match=material.vertexShader.match(out);
    if(!match) return;
    patched.push({material,vertex:material.vertexShader,fragment:material.fragmentShader});
    const varying="varying vec3 vVinfastRain;\n";
    material.vertexShader=varying+material.vertexShader.replace(out,`vVinfastRain = ${match[1]};\n${match[0]}`);
    material.fragmentShader=varying+material.fragmentShader.replace("void main() {",`void main() { if (${range}) discard;`);
    material.needsUpdate=true;
  });
  return ()=>{
    for(const {material,vertex,fragment} of patched){
      material.vertexShader=vertex;material.fragmentShader=fragment;material.needsUpdate=true;
    }
  };
}

export function mountVinfastShowroom(parent:T.Object3D, scene:T.Scene, software:boolean, register:(r:CityRect)=>void, stage?:StageCityAsset) {
  const restoreRain=shelterFromRain(scene);
  const root=new T.Group();root.name="saigon-vinfast-public-showroom";parent.add(root);
  const body=new T.Group();body.name="vinfast-showroom-architecture";body.position.y=GROUND;root.add(body);
  const display=new T.Group();display.name="vinfast-showroom-display-cars";display.position.y=GROUND;root.add(display);
  const batch=new Map<T.Material,T.BufferGeometry[]>();
  const ownTextures=new Set<T.Texture>();
  const texture=(t:T.Texture)=>{ownTextures.add(t);return t;};
  const color=(c:string,r=.8,m=0)=>new T.MeshStandardMaterial({color:c,roughness:r,metalness:m});
  const white=color("#e3e9eb",.54,.12), silver=color("#8e9da7",.46,.42), charcoal=color("#24303b",.62,.22);
  const blue=color("#2859a3",.52,.14), roof=color("#687681"), backwall=color("#d2dbe2",.56,.02);
  const lamp=new T.MeshStandardMaterial({color:"#f0f7ff",emissive:"#cde9ff",emissiveIntensity:.54,roughness:.38});
  const foil=new T.MeshStandardMaterial({map:texture(ribbedAluminum()),roughness:.55,metalness:.18});
  const ceramic=new T.MeshStandardMaterial({map:texture(porcelain()),roughness:.39,metalness:.06});
  const glass=new T.MeshPhysicalMaterial({color:"#8ac4e1",metalness:.07,roughness:.22,transparent:true,opacity:.14,
    depthWrite:false,side:T.DoubleSide,clearcoat:.7});
  const paleGlass=new T.MeshBasicMaterial({color:"#c3def4",transparent:true,opacity:.08,depthWrite:false,side:T.DoubleSide});
  const panel=(t:T.Texture,emissive:number)=>new T.MeshStandardMaterial({map:texture(t),emissiveMap:t,emissive:"#dbeaff",emissiveIntensity:emissive,roughness:.58,side:T.DoubleSide});
  const fascia=panel(facadeMap("front"),.19), interiorSign=panel(facadeMap("interior"),.27);
  const slabMap=texture(new T.TextureLoader().load(asset("testbus/ow/images/drive-look/slab-map.webp")));
  slabMap.colorSpace=T.SRGBColorSpace;slabMap.wrapS=slabMap.wrapT=T.RepeatWrapping;slabMap.repeat.set(10,3);
  const apron=new T.MeshStandardMaterial({color:"#bec7cd", map:slabMap, roughness:.88});

  function add(geometry:T.BufferGeometry,m:T.Material,x:number,y:number,z:number,rx=0,ry=0) {
    geometry.rotateX(rx).rotateY(ry).translate(x,y,z);
    const g=geometry.index?geometry.toNonIndexed():geometry;if(g!==geometry)geometry.dispose();
    g.clearGroups();const list=batch.get(m)??[];list.push(g);batch.set(m,list);
  }
  const box=(m:T.Material,x:number,y:number,z:number,w:number,h:number,d:number)=>add(new T.BoxGeometry(w,h,d),m,x,y,z);
  const vertical=(m:T.Material,x:number,y:number,z:number,w:number,h:number,yaw=0)=>add(new T.PlaneGeometry(w,h),m,x,y,z,0,yaw);
  const flat=(m:T.Material,x:number,y:number,z:number,w:number,d:number)=>add(new T.PlaneGeometry(w,d),m,x,y,z,-Math.PI/2);
  const cylinder=(m:T.Material,x:number,y:number,z:number,r:number,h:number)=>add(new T.CylinderGeometry(r,r,h,16),m,x,y,z);

  flat(apron,(LOT.x0+LOT.x1)/2,-.002,(LOT.z0+LOT.z1)/2,LOT.x1-LOT.x0,LOT.z1-LOT.z0);
  flat(ceramic,CENTER,.003,middleZ,width-.02,depth-.02);
  box(roof,CENTER,CEILING+.51,middleZ,width+.20,.17,depth+.06);
  box(white,CENTER,CEILING+.058,middleZ,width-.18,.10,depth-.16);
  // A thin perimeter channel makes the roof read as a constructed parapet, not an opaque facade decal.
  box(charcoal,CENTER,6.12,B.z0-.10,width+.20,.105,.27);
  box(foil,CENTER,5.87,B.z0-.05,width+.18,.43,.23);
  box(white,CENTER,5.32,B.z0-.03,width+.10,1.11,.30);
  vertical(fascia,CENTER,5.37,B.z0-.201,width+.08,1.08,Math.PI);
  box(charcoal,CENTER,4.72,B.z0-.12,width+.17,.165,.58);
  box(silver,CENTER,4.57,B.z0-.157,width+.09,.085,.14);
  box(white,B.x0+.09,2.69,middleZ,.18,5.38,depth);
  box(backwall,CENTER,2.69,B.z1-.10,width,5.38,.20);
  box(foil,B.x1-.085,5.24,middleZ,.17,1.66,depth);
  box(charcoal,B.x1,4.69,middleZ,.16,.13,depth);
  // Full-height glass returns on the corner visible from the alley, then a service wall.
  const sideGlassEnd=B.z0+8.9;
  box(backwall,B.x1-.10,2.32,(sideGlassEnd+B.z1)/2,.20,4.64,B.z1-sideGlassEnd);
  for(let i=0;i<4;i++){
    const za=B.z0+i*2.225, zb=za+2.225;
    vertical(glass,B.x1-.08,2.32,(za+zb)/2,zb-za,4.42,Math.PI/2);
    box(charcoal,B.x1-.08,2.32,za,.15,4.70,.085);
  }
  box(charcoal,B.x1-.08,2.32,sideGlassEnd,.15,4.70,.085);
  const a=CENTER-DOOR/2,b=CENTER+DOOR/2;
  for(const [left,right] of [[B.x0+.18,a],[b,B.x1-.18]]){
    for(let i=0;i<3;i++){
      const x0=left+(right-left)*i/3, x1=left+(right-left)*(i+1)/3;
      vertical(glass,(x0+x1)/2,2.36,B.z0+.02,x1-x0,4.47);
      vertical(paleGlass,(x0+x1)/2,3.58,B.z0+.012,x1-x0,.30);
      box(charcoal,x0,2.34,B.z0+.018,.071,4.67,.14);
    }
    box(charcoal,right,2.34,B.z0+.018,.071,4.67,.14);
    box(silver,(left+right)/2,.15,B.z0+.027,right-left,.19,.16);
    box(charcoal,(left+right)/2,2.98,B.z0+.027,right-left,.052,.12);
  }

  // Open, retracted sliding leaves: none of the glass or collision rectangles span the doorway.
  box(white,CENTER,3.30,B.z0-.24,DOOR+.40,.26,.55);
  for(const edge of [a-.07,b+.07]){
    box(white,edge,1.63,B.z0-.228,.14,3.22,.42);
    const dir=edge<CENTER?-1:1;
    vertical(glass,edge+dir*.50,1.53,B.z0+.24,1.0,2.95);
    box(silver,edge+dir*.083,1.39,B.z0+.22,.038,.78,.07);
  }
  vertical(glass,CENTER,3.98,B.z0+.018,DOOR,1.10);
  box(charcoal,CENTER,.018,B.z0,DOOR,.028,.16);
  vinfastWallColliders().forEach(register);
  // Perimeter colliders above protect the windows; the main aisle stays open to the back wall.

  const logoZ=B.z1-.222;
  vertical(interiorSign,CENTER,2.65,logoZ,10.6,3.72,Math.PI);
  box(lamp,CENTER,4.43,logoZ-.024,10.62,.043,.05);
  for(const x of [B.x0+.49,B.x1-.49])for(const z of [B.z0+6.20,B.z0+14.55]){
    cylinder(silver,x,2.37,z,.237,4.74);
    cylinder(charcoal,x,4.64,z,.248,.12);cylinder(charcoal,x,.10,z,.25,.14);
  }
  for(let z=B.z0+1.28;z<B.z1-.4;z+=1.28) box(foil,CENTER,CEILING+.006,z,width-.26,.010,.021);
  for(const z of [B.z0+2,B.z0+6.0,B.z0+10.1,B.z0+14.2,B.z0+18.0]){
    for(const dx of [-4.95,0,4.95]){
      box(silver,CENTER+dx,CEILING-.017,z,2.44,.045,.205);
      box(lamp,CENTER+dx,CEILING-.048,z,2.30,.025,.115);
    }
  }
  const deskX=B.x1-3.16,deskZ=B.z1-2.30;
  box(blue,deskX,.53,deskZ,3.45,1.06,.86);
  box(white,deskX,1.045,deskZ,3.53,.10,.96);
  box(lamp,deskX,.36,deskZ-.436,3.04,.035,.021);
  box(charcoal,deskX-.66,1.33,deskZ,.56,.31,.06);
  box(silver,deskX-.66,1.16,deskZ,.12,.23,.10);
  register({x0:deskX-1.77,x1:deskX+1.77,z0:deskZ-.48,z1:deskZ+.48});

  // Independent main roadside monument, proportioned above the fascia like the reference.
  const pylonX=B.x1-.46, pylonZ=LOT.z0+.71;
  const pylonW=1.24, pylonH=7.53, pylonY=.50, pylonD=.45;
  const pylonBlue=color("#2a53ac",.43,.17);
  const pylonWhite=color("#edf3f7",.48,.10);
  const chrome=new T.MeshStandardMaterial({color:"#6a8cac",roughness:.29,metalness:.35,
    emissive:"#4979aa",emissiveIntensity:.10});
  const edge=new T.MeshStandardMaterial({color:"#fafcff",roughness:.41,
    emissive:"#cde1ff",emissiveIntensity:.12});
  const textMap=texture(canvasMap(350,1536,(ctx,w,h)=>{
    const metal=ctx.createLinearGradient(0,0,0,h);
    metal.addColorStop(0,"#396184");metal.addColorStop(.37,"#6c8aa4");
    metal.addColorStop(.55,"#385a7d");metal.addColorStop(1,"#426a91");
    ctx.translate(w/2,h/2);ctx.rotate(-Math.PI/2);
    ctx.textAlign="center";ctx.textBaseline="middle";ctx.font="bold 228px Arial, sans-serif";
    ctx.lineWidth=5;ctx.strokeStyle="#edf6ff";ctx.strokeText("V I N F A S T",0,0,h-50);
    ctx.shadowColor="#1b3953";ctx.shadowBlur=8;ctx.shadowOffsetY=7;
    ctx.fillStyle=metal;ctx.fillText("V I N F A S T",0,0,h-50);
  }));
  const towerType=new T.MeshStandardMaterial({map:textMap,emissiveMap:textMap,emissive:"#a3c5ff",
    emissiveIntensity:.10,roughness:.46,transparent:true,depthWrite:false,alphaTest:.28});
  function shell(w:number,h:number,d:number,r:number) {
    const x=w/2;
    const s=new T.Shape();s.moveTo(-x+r,0);
    s.lineTo(x-r,0);s.quadraticCurveTo(x,0,x,r);s.lineTo(x,h-r);
    s.quadraticCurveTo(x,h,x-r,h);s.lineTo(-x+r,h);s.quadraticCurveTo(-x,h,-x,h-r);
    s.lineTo(-x,r);s.quadraticCurveTo(-x,0,-x+r,0);
    return new T.ExtrudeGeometry(s,{depth:d,bevelEnabled:true,bevelSegments:2,bevelSize:.014,bevelThickness:.012,curveSegments:7});
  }
  function buildBadge() {
    // Raised chrome wings; the top branding casts a real edge silhouette.
    const badge=new T.Shape();
    const points=[[-.43,.27],[-.30,.201],[-.061,-.041],[0,-.127],[.061,-.041],[.30,.201],[.43,.27],
      [.26,.016],[.064,-.227],[0,-.266],[-.064,-.227],[-.26,.016]];
    points.forEach(([x,y],i)=>i?badge.lineTo(x,y):badge.moveTo(x,y));badge.closePath();
    return new T.ExtrudeGeometry(badge,{depth:.060,bevelEnabled:true,bevelSize:.024,bevelThickness:.017,bevelSegments:2});
  }
  box(charcoal,pylonX,.11,pylonZ,1.38,.22,.95);
  box(pylonBlue,pylonX,.40,pylonZ,.94,.52,.53);
  add(shell(pylonW,pylonH,pylonD,.28),pylonBlue,pylonX,pylonY,pylonZ-pylonD/2);
  for(const side of [-1,1]){
    const yaw=side<0?Math.PI:0, z=pylonZ+side*(pylonD/2+.004);
    add(shell(pylonW-.024,pylonH-.024,.038,.272),edge,pylonX,pylonY+.012,z,0,yaw);
    add(shell(pylonW-.116,pylonH-.102,.017,.233),pylonWhite,pylonX,pylonY+.048,z+side*.045,0,yaw);
    add(buildBadge(),chrome,pylonX,pylonY+pylonH-1.10,z+side*.074,0,yaw);
    box(pylonBlue,pylonX,pylonY+pylonH-1.71,z+side*.086,.91,.045,.024);
    vertical(towerType,pylonX,pylonY+2.88,z+side*.092,.82,4.55,yaw);
  }
  register({x0:pylonX-.69,x1:pylonX+.69,z0:pylonZ-.475,z1:pylonZ+.475});

  // Low granite address monument on the apron, outside the pedestrian path.
  const plaqueX=CENTER+4.52, plaqueZ=LOT.z0+.58;
  const plaqueDark=color("#3c454b",.82,.07), plaqueCap=color("#637076",.73,.11), soil=color("#333a2c");
  const plaqueFace=panel(canvasMap(1024,256,(ctx,w,h)=>{
    const pixels=ctx.createImageData(w,h);let seed=19179;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const f=(seed/4294967296-.5)*20+Math.sin(x*.008+y*.029)*4;
      const j=(y*w+x)*4;pixels.data[j]=60+f;pixels.data[j+1]=66+f;pixels.data[j+2]=70+f;pixels.data[j+3]=255;
    }
    ctx.putImageData(pixels,0,0);
    ctx.fillStyle="#e9e6dc";ctx.textAlign="center";
    ctx.shadowColor="#171c21";ctx.shadowOffsetX=3;ctx.shadowOffsetY=5;ctx.shadowBlur=3;
    ctx.font="bold 75px Arial";ctx.fillText("VINFAST ĐẠI LỘ 3/2",w/2,119,w-61);
    ctx.font="600 43px Arial";ctx.fillText("TP. HỒ CHÍ MINH",w/2,192);
  }),.06);
  box(plaqueDark,plaqueX,.08,plaqueZ,3.67,.16,1.03);
  box(soil,plaqueX,.166,plaqueZ,3.55,.022,.92);
  box(plaqueDark,plaqueX,.535,plaqueZ+.087,3.08,.744,.33);
  box(plaqueCap,plaqueX,.914,plaqueZ+.087,3.106,.048,.354);
  vertical(plaqueFace,plaqueX,.548,plaqueZ-.082,3.0,.663,Math.PI);
  register({x0:plaqueX-1.835,x1:plaqueX+1.835,z0:plaqueZ-.515,z1:plaqueZ+.515});
  // Small modeled waxy leaves, kept below the text line as in the landscaped reference.
  const hedge=["#48662b","#607e37","#718a43","#3c572b"].map(c=>new T.MeshStandardMaterial({color:c,side:T.DoubleSide,roughness:.88}));
  let randomSeed=779131;
  function rnd(){randomSeed=(Math.imul(randomSeed,1664525)+1013904223)>>>0;return randomSeed/4294967296;}
  for(let i=0;i<322;i++){
    const x=(rnd()-.5)*3.47, side=Math.abs(x)>1.44;
    const z=side?(rnd()-.52)*.86:-.38+rnd()*.19;
    const crest=.227+.091*Math.sin(x*8.1)**2+(side?.15:0);
    const y=.19+crest*rnd()**.48;
    const shape=new T.BufferGeometry(), w=.032+rnd()*.041,l=.050+rnd()*.05;
    shape.setAttribute("position",new T.Float32BufferAttribute([
      -w,0,0, 0,.016,0, 0,0,-l, 0,.016,0, w,0,0, 0,0,-l,
      -w,0,0, 0,0,l, 0,.016,0, 0,.016,0, 0,0,l, w,0,0,
    ],3));
    shape.computeVertexNormals();
    add(shape,hedge[Math.floor(rnd()*hedge.length)],plaqueX+x,y,plaqueZ+z,-.71+rnd()*1.36,rnd()*Math.PI*2);
  }

  const contacts=texture(canvasMap(64,64,(p,w,h)=>{
    const g=p.createRadialGradient(w/2,h/2,8,w/2,h/2,32);
    g.addColorStop(0,"rgba(12,19,26,.65)");g.addColorStop(.56,"rgba(12,19,26,.38)");g.addColorStop(1,"rgba(12,19,26,0)");
    p.fillStyle=g;p.fillRect(0,0,w,h);
  }));
  const shadow=new T.MeshBasicMaterial({map:contacts,depthWrite:false,transparent:true});
  for(const c of VINFAST_CARS){
    const d=VEHICLES[c.model], dx=c.x+(c.x<CENTER?-1.34:1.34), dz=c.z-1.74;
    flat(shadow,c.x,.009,c.z,d.width*1.44,d.length*1.23);
    box(charcoal,dx,.41,dz,.066,.82,.065);
    box(silver,dx,.037,dz,.34,.073,.24);
    const card=panel(facadeMap("card",c.model==="vf5"?"VF 5":"VF 3"),.16);
    add(new T.PlaneGeometry(.34,.34),card,dx,.82,dz,-.48,Math.PI);
    register({x0:dx-.17,x1:dx+.17,z0:dz-.12,z1:dz+.12});
  }

  for(const [material,items] of batch){
    const joined=mergeGeometries(items,false);items.forEach(g=>g.dispose());if(!joined)continue;
    const o=new T.Mesh(joined,material);
    o.receiveShadow=!software&&material!==glass&&material!==paleGlass&&material!==lamp;
    o.castShadow=!software&&(material===roof||material===backwall);
    if(material===glass||material===paleGlass)o.name="vinfast-glazing";
    if(material===pylonBlue)o.name="vinfast-monument-blue-shell";
    if(material===plaqueFace)o.name="vinfast-roadside-address";
    body.add(o);
  }
  const lighting=new T.Group();lighting.name="vinfast-interior-lighting";root.add(lighting);
  for(const z of [B.z0+5.9,B.z0+14.3]){
    const l=new T.PointLight("#e1edff",27,10,2);l.position.set(CENTER,4.15,z);lighting.add(l);
  }
  lighting.visible=false;

  let gone=false, started=false, currentDistance=Infinity;
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const disposeVehicles=(object:T.Object3D)=>{
    const geo=new Set<T.BufferGeometry>(),mats=new Set<T.Material>(),maps=new Set<T.Texture>();
    object.traverse(n=>{if(n instanceof T.Mesh){geo.add(n.geometry);for(const m of Array.isArray(n.material)?n.material:[n.material]){
      mats.add(m);for(const v of Object.values(m))if(v instanceof T.Texture)maps.add(v);
    }}});
    geo.forEach(x=>x.dispose());mats.forEach(x=>x.dispose());maps.forEach(x=>x.dispose());
  };
  async function loadVehicle(model:typeof VINFAST_CARS[number]["model"]){
    const cfg=VEHICLES[model], {scene}=await loader.loadAsync(asset(`saigon/showroom/${cfg.file}`));
    if(gone){disposeVehicles(scene);return;}
    if(model==="vf3-white")scene.rotation.set(-Math.PI/2,-Math.PI/2,0,"YXZ");
    const bounds=new T.Box3().setFromObject(scene,true);
    const size=bounds.getSize(new T.Vector3()),c=bounds.getCenter(new T.Vector3());
    const normal=new T.Group();normal.add(scene);
    normal.scale.set(cfg.width/size.x,cfg.height/size.y,cfg.length/size.z);
    normal.position.set(-c.x*normal.scale.x,-bounds.min.y*normal.scale.y,-c.z*normal.scale.z);
    const batch = new T.Group();
    const solids: CityRect[] = [];
    for(const [i,car] of VINFAST_CARS.entries()){
      if(car.model!==model)continue;
      const stand=new T.Group();stand.name=`vinfast-display-${i+1}-${model}`;stand.add(normal.clone(true));
      stand.position.set(car.x,.011,car.z);stand.rotation.y=car.yaw;batch.add(stand);
      const s=Math.abs(Math.sin(car.yaw)),k=Math.abs(Math.cos(car.yaw));
      const hx=(cfg.width*k+cfg.length*s)/2,hz=(cfg.length*k+cfg.width*s)/2;
      solids.push({x0:car.x-hx,x1:car.x+hx,z0:car.z-hz,z1:car.z+hz});
    }
    const discard = () => disposeVehicles(batch);
    const publish = () => {
      if (gone) { discard(); return; }
      for (const stand of [...batch.children]) display.add(stand);
      solids.forEach(register);
    };
    if (stage) stage(batch, publish, discard, () => currentDistance<114);
    else publish();
  }

  return {
    display,
    update(x:number,z:number,night:number){
      const distance=currentDistance=Math.hypot(x-CENTER,z-middleZ);
      if(!started&&distance<155){
        started=true;
        for(const model of new Set(VINFAST_CARS.map(car=>car.model))){
          void loadVehicle(model).catch(e=>{if(!gone)console.warn("[saigon] VinFast showroom vehicle unavailable",e);});
        }
      }
      display.visible=distance<112;
      // Only nearby cameras need local lights; the daytime facade can be seen from farther away.
      lighting.visible=distance<34;
      lamp.emissiveIntensity=.63+night*.80;
      fascia.emissiveIntensity=.17+night*.66;
      interiorSign.emissiveIntensity=.23+night*.65;
      chrome.emissiveIntensity=.10+night*.46;
      edge.emissiveIntensity=.12+night*.43;
      towerType.emissiveIntensity=.10+night*.57;
    },
    dispose(){
      gone=true;restoreRain();root.removeFromParent();disposeVehicles(display);
      for(const child of body.children)if(child instanceof T.Mesh)child.geometry.dispose();
      batch.forEach((_,m)=>m.dispose());ownTextures.forEach(t=>t.dispose());
    },
  };
}
