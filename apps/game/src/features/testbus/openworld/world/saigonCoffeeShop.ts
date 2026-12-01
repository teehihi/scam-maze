import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import type { PooledLightSpec } from "./boardingHouse";
import { buildRealisticPottedPlants } from "./foliageAndProps";
import { SAIGON_COFFEE_PODIUM_HEIGHT, SAIGON_COFFEE_SITE } from "./saigonCoffeeSite";

const ASSETS=`${import.meta.env.BASE_URL}assets/`;
const FLOOR=.245, FRONT=7.73, BACK=-5.5;
const ART_ASPECT=1536/217;
type Piece=[x:number,y:number,z:number,w:number,h:number,d:number,yaw?:number,rx?:number,rz?:number];
type BatchSet={mat:T.Material,geometry:T.BufferGeometry,pieces:Piece[],name:string,casts:boolean};
type Wind={time:{value:number};amp:{value:number}};
function map(path:string,color=true,repeat=false){
  const value=new T.TextureLoader().load(ASSETS+path);
  value.anisotropy=4;
  if(color)value.colorSpace=T.SRGBColorSpace;
  if(repeat)value.wrapS=value.wrapT=T.RepeatWrapping;
  return value;
}
function material(name:string,color:string,roughness=.8,metalness=0){
  const m=new T.MeshStandardMaterial({color,roughness,metalness});m.name=name;return m;
}
function surface(name:string,path:string,tint:string,meters:number,roughness:number){
  const m=material(name,tint,roughness);
  m.map=map(path,true,true);
  // Spatial UVs in the mounted shop's local metres, so the tiling is consistent on every
  // wall and floor even when a support or a counter uses non-uniform instance scaling.
  m.onBeforeCompile=(shader)=>{
    shader.vertexShader=shader.vertexShader.replace("#include <uv_vertex>",`#include <uv_vertex>
      #ifdef USE_MAP
      vec3 coffeePos = (instanceMatrix * vec4(position, 1.0)).xyz;
      vec3 coffeeN = normalize(mat3(instanceMatrix) * normal);
      vMapUv = (abs(coffeeN.y) > .68 ? coffeePos.xz :
        abs(coffeeN.x) > .68 ? coffeePos.zy : coffeePos.xy) / ${meters.toFixed(2)};
      #endif
    `);
  };
  m.customProgramCacheKey=()=>`coffee-uv-${meters}`;
  return m;
}
function canvas(w:number,h:number,draw:(ctx:CanvasRenderingContext2D)=>void){
  const c=document.createElement("canvas");c.width=w;c.height=h;
  draw(c.getContext("2d")!);
  const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
  return texture;
}
function menuTexture(standing=false){
  return canvas(standing?384:1024,standing?512:320,(p)=>{
    const w=p.canvas.width,h=p.canvas.height;
    p.fillStyle="#29221b";p.fillRect(0,0,w,h);
    p.strokeStyle="#ab8554";p.lineWidth=standing?7:5;p.strokeRect(12,12,w-24,h-24);
    p.fillStyle="#f3ddbc";
    if(standing){
      p.textAlign="center";p.font="600 45px serif";p.fillText("MỜI BẠN",w/2,110);
      p.font="700 31px sans-serif";p.fillText("CÀ PHÊ PHA PHIN",w/2,177);
      p.font="400 32px serif";["Cà phê sữa đá","Bạc xỉu","Cà phê trứng","Cold Brew"].forEach((line,i)=>p.fillText(line,w/2,253+i*46));
      p.font="600 23px sans-serif";p.fillText("TỪ 29.000 Đ",w/2,469);
      return;
    }
    p.font="700 35px sans-serif";p.fillText("CÀ PHÊ VIỆT",67,68);p.fillText("THỨC UỐNG",600,68);
    p.strokeStyle="#92714a";p.beginPath();p.moveTo(520,31);p.lineTo(520,285);p.stroke();
    p.font="500 25px sans-serif";
    [["Cà phê đen đá","29K",65],["Cà phê sữa đá","35K",65],["Bạc xỉu","39K",65],["Cà phê trứng","49K",65],
      ["Cold Brew cam","49K",600],["Trà đào cam sả","45K",600],["Trà sen","45K",600],["Cacao sữa","45K",600]].forEach(([drink,price,state],i)=>{
      const x=Number(state),y=116+i%4*45;p.fillText(String(drink),x,y);p.fillText(String(price),x+284,y);
    });
  });
}
function posterTexture(){
  return canvas(320,484,(p)=>{
    p.fillStyle="#d8c097";p.fillRect(0,0,320,484);
    p.strokeStyle="#996e40";p.lineWidth=3;p.strokeRect(14,14,292,456);
    p.textAlign="center";p.fillStyle="#503820";
    p.font="700 36px serif";p.fillText("CÀ PHÊ PHIN",160,82);
    p.strokeStyle="#593919";p.lineWidth=7;
    p.beginPath();p.moveTo(92,185);p.lineTo(235,185);p.lineTo(218,244);p.lineTo(110,244);p.closePath();p.stroke();
    p.beginPath();p.ellipse(163,254,69,13,0,0,Math.PI*2);p.stroke();
    p.beginPath();p.moveTo(110,260);p.lineTo(120,338);p.quadraticCurveTo(161,362,211,338);p.lineTo(221,260);p.stroke();
    p.font="600 22px sans-serif";p.fillText("CHẬM MỘT NHỊP",160,407);p.fillText("SÀI GÒN",160,438);
  });
}
function picture(parent:T.Object3D,name:string,mat:T.Material,w:number,h:number,x:number,y:number,z:number,yaw=0,rx=0){
  const m=new T.Mesh(new T.PlaneGeometry(w,h),mat);m.name=name;m.position.set(x,y,z);m.rotation.set(rx,yaw,0);parent.add(m);
}
export interface SaigonCoffeeShopHandle {
  lightSpecs:PooledLightSpec[];
  setEnvironment(nightFactor:number,wetness:number,rain:number):void;
  update(playerX:number,playerZ:number):void;
  dispose():void;
}

export function mountSaigonCoffeeShop(parent:T.Object3D,software:boolean,wind:Wind):SaigonCoffeeShopHandle {
  const root=new T.Group(), decor=new T.Group(), plants=new T.Group();
  const {x,z}=SAIGON_COFFEE_SITE;
  root.position.set(x,0,z);root.name="saigon-trung-nguyet-e-coffee";
  decor.name="coffee-distance-detail";plants.name="coffee-tropical-planters";
  parent.add(root);root.add(decor);decor.add(plants);
  const far=new T.Group();
  far.name="coffee-frontaged-structure";
  root.add(far);
  const batch=new Map<string,BatchSet>();
  const cube=new T.BoxGeometry(), cylinder=new T.CylinderGeometry(.5,.5,1,12),
    cup=new T.CylinderGeometry(.48,.34,1,12), shadeGeo=new T.CylinderGeometry(.22,.50,1,18),
    pole=new T.CylinderGeometry(.5,.5,1,8), lightCircle=new T.CylinderGeometry(.5,.5,1,16);
  const add=(layer:T.Group,name:string,mat:T.Material,geometry:T.BufferGeometry,casts:boolean,piece:Piece)=>{
    let b=batch.get(`${layer.name}|${mat.id}|${geometry.id}|${casts}`);
    if(!b){b={mat,geometry,pieces:[],name:`${layer.name}|${name}`,casts};batch.set(`${layer.name}|${mat.id}|${geometry.id}|${casts}`,b);}
    b.pieces.push(piece);
  };
  const place=(m:T.Material,x0:number,y:number,z0:number,w:number,h:number,d:number,a=0,layer=far,casts=false)=>
    add(layer,m.name,m,cube,casts,[x0,y,z0,w,h,d,a]);
  const round=(m:T.Material,x0:number,y:number,z0:number,w:number,h:number,d=w,g=cylinder,layer=decor,a=0,rx=0,rz=0)=>
    add(layer,m.name,m,g,false,[x0,y,z0,w,h,d,a,rx,rz]);
  const ash=material("coffee-charcoal-steel","#333537",.46,.55);
  const roof=material("coffee-matte-canopy","#292b2a",.75,.25);
  const brass=material("coffee-brushed-brass","#c7a777",.41,.72);
  const wood=surface("coffee-natural-oak","saigon/residences/suites/white-oak.webp","#cd9b62",1.25,.53);
  const woodDark=surface("coffee-roasted-wood","saigon/residences/suites/white-oak.webp","#775334",1.82,.59);
  const concrete=surface("coffee-stone-piers","testbus/ow/images/q1/concrete_wall_007-map.webp","#a79d8e",2.10,.88);
  const wall=surface("coffee-interior-plaster","testbus/ow/images/q1/beige_wall_001-map.webp","#e2d6c1",2.15,.83);
  const floor=surface("coffee-interior-porcelain","saigon/residences/suites/porcelain.webp","#ccc3af",1.95,.60);
  const porch=surface("coffee-wettable-terrace","testbus/ow/images/drive-look/slab-map.webp","#a7aca6",2.05,.79);
  const glass=new T.MeshPhysicalMaterial({color:"#b2d3d1",side:T.DoubleSide,transparent:true,
    opacity:.095,depthWrite:false,metalness:.08,roughness:.25,clearcoat:.30});
  glass.name="coffee-clear-lightly-reflective-glazing";
  const transom=new T.MeshStandardMaterial({color:"#283b43",roughness:.29,metalness:.39});
  transom.name="coffee-original-height-clerestory";
  const glow=material("coffee-2850k-lights","#ffe5ae",.55);
  glow.emissive.set("#ffc477");glow.emissiveIntensity=.68;
  const machine=material("coffee-machine-brushed-steel","#626568",.27,.72);
  const paper=material("coffee-vietnamese-ceramic-cups","#efe1cf",.61);
  const beans=material("coffee-espresso-and-grinds","#46281b",.65);
  const packageMats=[
    material("coffee-retail-forest","#56614a",.77),material("coffee-retail-copper","#9b6344",.77),
    material("coffee-retail-ivory","#dfc8a1",.77),
  ];
  const chalk=material("coffee-menu-blackboard","#34312b",.87);
  const art=new T.MeshStandardMaterial({color:0xffffff,map:map("saigon/coffee/trung-nguyet-fascia.webp"),
    emissiveMap:map("saigon/coffee/trung-nguyet-fascia-glow.webp",false),emissive:"#fff0d0",
    roughness:.81,metalness:.08,emissiveIntensity:.10});
  const emblem=map("saigon/coffee/trung-nguyet-moon.webp");
  const badge=new T.MeshStandardMaterial({map:emblem,alphaTest:.52,emissiveMap:emblem,emissive:"#ecc085",
    color:0xffffff,emissiveIntensity:.09,roughness:.57,side:T.DoubleSide});

  // Base height and outside edge stay within the existing 16.1 x 16.1 m solid footprint.
  place(concrete,0,.101,0,15.80,.202,15.80,0,far,true);
  place(floor,-2.38,FLOOR-.044,.20,10.71,.088,15.28);
  place(porch,5.36,FLOOR-.040,3.26,4.78,.080,9.17);
  place(porch,0,.174,7.73,4.42,.087,.40);
  place(ash,0,.213,7.88,4.43,.030,.07);
  place(wall,0,1.89,BACK,15.45,3.40,.26);
  place(concrete,-7.69,1.93,-.65,.26,3.68,13.54);
  place(concrete,7.69,1.93,-2.82,.26,3.68,9.20);
  place(concrete,0,1.96,-7.67,15.48,3.66,.27);
  place(concrete,0,5.59,-7.67,15.55,2.45,.26);
  place(concrete,0,3.50,0,15.52,.21,15.56,0,far,true);
  place(wall,-1.06,3.379,.37,13.20,.035,14.12);
  place(woodDark,5.35,3.33,5.29,4.81,.115,5.05);
  place(roof,5.19,3.45,6.57,5.18,.136,2.39,0,far,true);
  place(ash,5.18,3.37,7.77,5.20,.16,.12);
  for(const colX of [-7.53,-2.48,2.37,7.54]) {
    const front=colX>4?7.54:FRONT-.12;
    place(colX>4?ash:concrete,colX,1.916,front,colX>4?.11:.29,3.39,.27,0,far,true);
  }
  for(const gx of [2.28,5.17,7.62])place(ash,gx,3.34,5.30,.11,.15,5.03);
  // Narrow outside pilasters contrast with clear street-facing shop glass.
  for(const colX of [-7.53,7.54]) {
    place(concrete,colX,5.67,FRONT-.12,.33,2.18,.30,0,far,true);
  }
  place(transom,0,6.12,FRONT-.106,15.13,.97,.08);
  place(transom,-7.61,5.62,-.20,.08,1.98,14.81);
  place(transom,7.61,5.62,-.20,.08,1.98,14.81);
  place(concrete,0,SAIGON_COFFEE_PODIUM_HEIGHT+.32,0,16.15,.64,16.15,0,far,true);
  for(const xg of [-6.25,-4.11,-2.08,0,2.06,4.12,6.25])place(ash,xg,6.08,FRONT-.047,.052,1.01,.078);
  const signWidth=14.64,signHeight=signWidth/ART_ASPECT;
  place(roof,0,4.604,FRONT-.094,signWidth+.065,signHeight+.044,.27,0,far,true);
  picture(root,"trung-nguyet-fascia-art",art,signWidth,signHeight,0,4.604,FRONT+.044);
  place(ash,0,3.572,FRONT-.063,14.76,.06,.36);
  place(glow,0,3.534,FRONT+.042,14.48,.023,.042);

  // Three deliberately different sections: open pick-up, black-framed glass entry,
  // and open covered seating under the original tower, rather than repeating opaque office panels.
  const glassSheet=(name:string,cx:number,cy:number,cz:number,width:number,height:number,yaw=0)=>
    picture(root,name,glass,width,height,cx,cy,cz,yaw);
  glassSheet("coffee-left-fixed-storefront-glass",-6.805,1.863,7.306,1.20,3.22);
  for(const xg of [-7.43,-6.215])place(ash,xg,1.863,7.320,.045,3.22,.063);
  place(ash,-6.805,3.452,7.320,1.245,.047,.063);
  // Centre: clear doors with true slender handles, upper transom, and two fixed sidelights.
  const doorZ=7.565, openTop=2.60, fixedTop=3.468;
  for(const [xg,w0] of [[-1.65,1.00],[-.578,1.109],[.567,1.109],[1.662,1.019]]) {
    glassSheet("coffee-clear-glass-door",xg,1.421,doorZ,w0,2.30);
    place(ash,xg,.274,doorZ,w0+.035,.054,.061);place(ash,xg,openTop,doorZ,w0+.035,.054,.061);
    for(const edge of [-1,1])place(ash,xg+edge*(w0*.5),1.433,doorZ,.048,2.32,.073);
  }
  glassSheet("coffee-clear-door-transom",0,3.035,doorZ,4.395,.829);
  place(ash,0,fixedTop,doorZ,4.43,.055,.077);
  for(const side of [-1,1]){
    const hX=side*.126;
    round(brass,hX,1.286,doorZ+.091,.025,.535,.025,pole,far);
    for(const y of [1.047,1.522])place(brass,hX,y,doorZ+.054,.023,.025,.100);
  }
  glassSheet("coffee-seating-side-glass",7.675,1.687,-.42,4.80,2.91,Math.PI/2);
  for(const zz of [-2.84,-1.65,-.45,.75,1.98])place(ash,7.697,1.68,zz,.083,2.95,.063);
  place(ash,7.697,3.158,-.42,.08,.068,4.88);
  place(ash,7.697,.234,-.42,.08,.06,4.88);
  // Behind the terrace a glass partition makes the café deeper without enclosing its open face.
  glassSheet("coffee-patio-back-glass",5.18,1.78,1.34,4.59,3.06);
  for(const hx of [2.79,4.12,5.57,7.53])place(ash,hx,1.78,1.343,.069,3.07,.07);

  // Service counter, a working-looking espresso machine, POS, bar back, products, menu and cups.
  const box=(m:T.Material,a:number,y:number,c:number,w:number,h:number,d:number,yaw=0)=>place(m,a,y,c,w,h,d,yaw,decor);
  box(woodDark,-4.63,.815,6.69,3.82,1.12,.84);
  box(wood,-4.63,1.401,6.69,3.91,.060,.91);
  box(ash,-4.63,.30,7.123,3.74,.14,.067);
  for(let i=0;i<30;i++)box(wood,-6.458+i*.125,.825,7.136,.065,.97,.04);
  box(glow,-4.63,1.33,7.129,3.78,.022,.043);
  box(machine,-5.06,1.704,6.67,1.25,.55,.56);
  box(ash,-5.06,1.90,6.67,1.10,.13,.59);
  box(ash,-5.06,1.615,6.963,1.14,.13,.033);
  box(machine,-5.06,1.474,6.986,1.22,.049,.162);
  for(let i=0;i<4;i++){
    const cupX=-5.52+i*.205;
    round(paper,cupX,1.98,6.72,.105,.115,.105,cup);
    if(i<3)round(brass,cupX,1.65,6.994,.041,.043,.039);
  }
  box(machine,-6.18,1.56,6.71,.31,.32,.31);
  round(beans,-6.18,1.866,6.71,.273,.331,.273,cup);
  box(machine,-3.223,1.486,6.71,.52,.137,.31);
  box(ash,-3.223,1.683,6.68,.50,.28,.078);
  box(packageMats[0],-3.223,1.70,6.726,.429,.161,.019);
  box(woodDark,-5.62,1.33,4.47,3.31,2.17,.24);
  for(const level of [.568,1.256,1.943,2.624]){
    box(wood,-5.58,level,4.57,3.40,.059,.48);
    box(glow,-5.58,level-.026,4.75,3.21,.018,.034);
    for(let k=0;k<10;k++){
      const pk=-7.06+k*.314;
      const m=packageMats[(k+Math.round(level*2))%3];
      box(m,pk,level+.19,4.649,.156+(k%3)*.025,.306+(k%4)*.028,.16);
      box(paper,pk,level+.20,4.736,.100,.073,.014);
    }
  }
  const menu=new T.MeshStandardMaterial({map:menuTexture(),color:"#fff9e4",emissive:"#b78858",emissiveIntensity:.18,roughness:.92});
  picture(decor,"coffee-vietnamese-menu",menu,3.22,1.01,-4.46,2.749,5.06);
  box(woodDark,-4.46,2.749,4.995,3.32,1.09,.13);
  // Open chairs and tables: count and geometry batched by material, all inside the façade limit.
  const table=(tx:number,tz:number,seats:number,yaw=0)=>{
    box(wood,tx,.919,tz,.71,.066,.64,yaw);
    round(ash,tx,.579,tz,.052,.62,.052,pole);
    round(ash,tx,.272,tz,.35,.043,.35);
    round(paper,tx-.117,.995,tz,.116,.093,.116,cup);
    round(beans,tx-.117,1.044,tz,.083,.013,.083);
    for(let j=0;j<seats;j++){
      const angle=yaw+(j===0?Math.PI*.5:j===1?-Math.PI*.5:Math.PI);
      const xq=tx+.58*Math.sin(angle),zq=tz+.55*Math.cos(angle);
      box(wood,xq,.645,zq,.31,.048,.32,angle);
      const backX=xq+.147*Math.sin(angle),backZ=zq+.147*Math.cos(angle);
      box(wood,backX,.87,backZ,.32,.177,.045,angle);
      for(const xi of [-1,1])for(const zi of [-1,1]){
        const u=xi*.125,v=zi*.131;
        const cx=xq+Math.cos(angle)*u+Math.sin(angle)*v, cz=zq-Math.sin(angle)*u+Math.cos(angle)*v;
        round(ash,cx,.443,cz,.027,.355,.027,pole);
        if(zi===1)round(ash,cx,.749,cz,.027,.264,.027,pole);
      }
    }
  };
  for(const [tx,tz,count,yaw] of [
    [4.22,6.16,2,-.14],[6.22,4.51,2,.24],[5.23,2.56,2,-.12],
    [1.53,4.88,2,.13],[.61,2.68,2,-.15],[-1.55,1.53,2,0],
    [1.76,-.58,2,.2],[4.53,-2.65,2,-.14],
  ] as const)table(tx,tz,count,yaw);
  // Staircase in the rear, behind the seating, ending at the building's real first-floor slab.
  box(wall,7.20,1.89,-2.58,.18,3.23,4.43);
  for(let i=0;i<13;i++){
    const rise=(i+1)*.233;
    box(wood,6.54,FLOOR+rise*.5,-1.25-i*.285,1.31,rise,.287);
  }
  box(wood,6.55,3.346,-5.18,1.29,.17,.68);
  for(let i=1;i<14;i+=2)round(ash,5.847,FLOOR+i*.233+.417,-1.15-i*.285,.028,.813,.028,pole);
  add(decor,"coffee-stair-rail",ash,cube,false,[5.846,2.64,-3.13,.067,.060,5.05,0,-.681]);
  // Warm pendant shades and three ceased-motion ceiling fans: no lighting per-furniture simulation.
  for(const [lx,lz] of [[-5.80,6.07],[-3.92,6.02],[-.93,4.50],[1.12,3.03],[4.25,6.03],[6.24,4.42],[4.27,-1.65]]) {
    round(ash,lx,3.13,lz,.018,.45,.018,pole);
    round(ash,lx,2.927,lz,.40,.223,.40,shadeGeo);
    round(glow,lx,2.812,lz,.249,.032,.249,lightCircle);
  }
  for(const [fx,fz] of [[-.83,2.45],[4.43,3.78],[-4.06,.52]]) {
    round(ash,fx,3.25,fz,.035,.237,.035,pole);round(ash,fx,3.102,fz,.26,.111,.26);
    for(let blade=0;blade<3;blade++) {
      const yaw=blade*Math.PI*2/3;box(woodDark,fx+Math.sin(yaw)*.39,3.106,fz+Math.cos(yaw)*.39,.105,.024,.71,yaw);
    }
  }
  const coffeePrint=new T.MeshStandardMaterial({map:posterTexture(),roughness:.73,emissive:"#b99369",emissiveIntensity:.15});
  for(const [px,pz] of [[.42,-5.342],[2.61,-5.342],[-1.25,3.45]]) {
    if(pz===3.45)continue;
    box(woodDark,px,1.82,pz-.04,.90,1.29,.08);
    picture(decor,"coffee-vietnamese-phin-poster",coffeePrint,.808,1.19,px,1.82,pz+.004);
  }
  // A-frame chalkboard and projecting moon disk sit behind the curb line and out of drive lanes.
  const promo=new T.MeshStandardMaterial({map:menuTexture(true),roughness:.78,emissive:"#b4824d",emissiveIntensity:.18});
  box(woodDark,2.80,.887,7.211,.62,1.202,.083);
  box(chalk,2.80,.91,7.227,.545,1.109,.040);
  picture(decor,"coffee-promo-board",promo,.525,1.077,2.80,.913,7.254);
  for(const k of [-1,1]) {
    add(decor,"coffee-standee-foot",wood,cube,false,[2.80+k*.28,.485,7.13,.032,.48,.032,0,-.42]);
  }
  round(ash,7.26,2.76,7.176,.77,.122,.77,cylinder,far,0,0,Math.PI/2);
  round(brass,7.26,2.76,7.176,.724,.125,.724,cylinder,far,0,0,Math.PI/2);
  place(ash,7.18,3.269,7.197,.236,.061,.075);
  place(ash,7.255,3.13,7.197,.061,.276,.041);
  picture(root,"coffee-projecting-bean-and-crescent",badge,.706,.706,7.325,2.76,7.176,Math.PI/2);
  picture(root,"coffee-projecting-bean-and-crescent-reverse",badge,.706,.706,7.195,2.76,7.176,-Math.PI/2);

  const stamps=new T.Object3D();
  for(const bucket of batch.values()){
    const m=new T.InstancedMesh(bucket.geometry,bucket.mat,bucket.pieces.length);
    bucket.pieces.forEach(([px,py,pz,w,h,d,yaw=0,rx=0,rz=0],i)=>{
      stamps.position.set(px,py,pz);stamps.rotation.set(rx,yaw,rz);stamps.scale.set(w,h,d);
      stamps.updateMatrix();m.setMatrixAt(i,stamps.matrix);
    });
    m.name=bucket.name.split("|")[1];m.castShadow=bucket.casts&&!software;m.receiveShadow=!software;
    m.computeBoundingSphere();
    (bucket.name.startsWith(decor.name)?decor:far).add(m);
  }

  const greenLocations=[[-7.042,FLOOR,7.070],[6.849,FLOOR,7.060],[.84,FLOOR,3.91],[3.07,FLOOR,1.80]] as const;
  // Reuse the authored houseplant already shipped with Sông Xanh; no new foliage download.
  let disposed=false;
  if(software) {
    buildRealisticPottedPlants(plants,greenLocations.map(([u,y,v])=>({pos:[u,y,v],scale:.89})),wind);
  } else {
    void new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(ASSETS+"saigon/residences/potted_02.glb").then(({scene})=>{
      if(disposed)return;
      scene.updateMatrixWorld(true);
      const bounds = new T.Box3().setFromObject(scene,true),size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3());
      if(size.y<=.001)return;
      const norm = new T.Matrix4().makeTranslation(-center.x,-bounds.min.y,-center.z);
      const transform=new T.Matrix4();
      scene.traverse(o=>{
        if(!(o instanceof T.Mesh))return;
        const batch = new T.InstancedMesh(o.geometry,o.material,greenLocations.length);
        greenLocations.forEach(([u,y,v],i)=>{
          const s=(i<2?1.18:.94)/size.y;
          stamps.position.set(u,y,v);stamps.rotation.set(0,i*1.37,0);stamps.scale.setScalar(s);stamps.updateMatrix();
          batch.setMatrixAt(i,transform.copy(stamps.matrix).multiply(norm).multiply(o.matrixWorld));
        });
        batch.name="coffee-authored-tropical-planter";batch.computeBoundingSphere();plants.add(batch);
      });
    }).catch(()=>{
      if(!disposed)buildRealisticPottedPlants(plants,greenLocations.map(([u,y,v])=>({pos:[u,y,v],scale:.89})),wind);
    });
  }

  const lightSpecs:PooledLightSpec[]=software?[]:[
    {x:x-4.83,y:2.68,z:z+6.39,color:0xffbb79,distance:6.5,decay:2,intensity:4.5},
    {x:x+4.33,y:2.59,z:z+5.91,color:0xffbc82,distance:6.9,decay:2,intensity:3.4},
  ];
  for(const mat of [wood,woodDark,wall,floor,concrete])mat.emissive.set("#8b6a47");
  return {
    lightSpecs,
    setEnvironment(nightFactor,wetness,rain){
      const lit=T.MathUtils.smoothstep(nightFactor,.12,.72);
      const weather=T.MathUtils.clamp(rain,0,1);
      art.emissiveIntensity=.19+lit*.46+weather*.09;
      badge.emissiveIntensity=.09+lit*.54;
      glow.emissiveIntensity=.66+lit*.78+weather*.23;
      glass.opacity=.091+weather*.052+lit*.020;
      porch.roughness=T.MathUtils.lerp(.79,.29,wetness);
      porch.metalness=T.MathUtils.lerp(.015,.18,wetness);
      for(const m of [wood,woodDark,wall,floor,concrete])m.emissiveIntensity=.135+lit*.116+weather*.12;
      for(let i=0;i<lightSpecs.length;i++)lightSpecs[i].intensity=(i===0?6:4.7)+lit*(i===0?9:8.2)+weather*4;
    },
    update(px,pz){
      const r=software?30:49;
      decor.visible=(x-px)**2+(z-pz)**2<r*r;
    },
    dispose(){disposed=true;},
  };
}
