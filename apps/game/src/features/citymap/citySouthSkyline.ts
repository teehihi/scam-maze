import * as T from "three";
import type { City, CityRect } from "./cityGen";
import type { Part } from "./cityMesh";

export function isSouthSkylineTower(building: CityRect): boolean {
  const x=(building.x0+building.x1)/2, z=(building.z0+building.z1)/2;
  return x>-180 && x<685 && z>=86 && z<=325;
}

const roofs=["#a4a698","#ada093","#949c98","#907f6d","#acada4"];
const glass=["#344850","#46575e","#53666c","#68777a","#788783"];
const hash=(v:number)=>{const n=Math.sin(v*12.9898+78.233)*43758.5453;return n-Math.floor(n);};

/** New silhouettes, with window strips and roof hardware as separate geometry. */
export function southTowerParts(b: CityRect, podium:number, height:number, color:string) {
  const x=(b.x0+b.x1)/2,z=(b.z0+b.z1)/2,w=(b.x1-b.x0)*.84,d=(b.z1-b.z0)*.86;
  const variant=Math.floor(hash(x+z*3)*4);
  const roofY=height-Math.min(2.9,Math.max(1.6,height*.054));
  const walls:Part[]=[], windows:Part[]=[], roofsOut:Part[]=[], trims:Part[]=[];
  const p=(x:number,y:number,z:number,sx:number,sy:number,sz:number,color:string):Part=>({x,y,z,sx,sy,sz,color});
  const tier=variant===2 && height>35?roofY-3.2:roofY;
  walls.push(p(x,podium,z,w,tier-podium,d,color));
  if(tier<roofY) walls.push(p(x,tier,z,w*.79,roofY-tier,d*.78,color));
  const floors=Math.max(1,Math.floor((tier-podium)/3.15)), pitch=(tier-podium)/floors;
  for(let f=0;f<floors;f++) {
    const y=podium+f*pitch+.45;
    for(const side of [-1,1]){
      const tone=glass[Math.floor(hash(x*5+z*3+f*21+side*4)*glass.length)];
      windows.push(p(x,y,z+side*(d/2+.075),w*.91,pitch*.60,.14,tone));
      if(variant!==1) windows.push(p(x+side*(w/2+.065),y,z,.13,pitch*.60,d*.91,glass[(f+variant+2)%glass.length]));
    }
  }
  // Mullions bridge each pair of windows; their color matches the structural piers.
  for(const direction of [-1,1]) {
    for(const u of [-.35,-.121,.115,.342]) trims.push(p(x+u*w,podium,z+direction*(d/2+.17),.16,tier-podium,.135,"#b5b1a3"));
    if(variant!==1) for(const u of [-.29,0,.29]) trims.push(p(x+direction*(w/2+.165),podium,z+u*d,.127,tier-podium,.15,"#a4a79f"));
  }
  roofsOut.push(p(x,roofY-.16,z,w*(tier<roofY?.80:1.01),.22,d*(tier<roofY?.79:1.01),"#c2beb5"));
  const rw=w*(tier<roofY?.79:1),rd=d*(tier<roofY?.78:1);
  for(const side of [-1,1]) {
    trims.push(p(x,roofY,z+side*(rd/2-.22),rw,.57,.34,"#b6b6aa"));
    trims.push(p(x+side*(rw/2-.20),roofY,z,.32,.57,rd-.74,"#b6b6aa"));
  }
  walls.push(p(x-rw*.16,roofY,z+rd*.13,Math.min(rw*.38,4.2),height-roofY,Math.min(rd*.45,4.8),"#a4a39c"));
  roofsOut.push(p(x-rw*.16,height-.025,z+rd*.13,Math.min(rw*.39,4.3),.15,Math.min(rd*.46,4.9),"#a4a39c"));
  for(const k of [-1,1]) roofsOut.push(p(x+k*rw*.27,roofY+.06,z-rd*.24,.82,.59,.53,"#a7aaa7"));
  return {walls, windows, roofs:roofsOut, trims};
}

/** Visual-only continuation beyond the existing map. It never extends the walkable boundary. */
export function southBackdropPlan(frame: CityRect, water: City["water"]) {
  const river=water.find(w=>w.id==="saigon-river");
  const left=Math.max(frame.x0,-280), right=Math.min(frame.x1,river?.x0??700)-12;
  const ground:Part[]=[], buildings:Part[]=[], roof:Part[]=[];
  for(let row=0;row<6;row++) {
    const z0=frame.z1+row*69;
    for(let col=0;left+col*54+52<=right;col++) {
      const x0=left+col*54, seed=col*31+row*773;
      ground.push({x:x0+24,y:.055,z:z0+29,sx:46,sy:.027,sz:56,color:["#677361","#78806e","#707268","#8a8472"][Math.floor(hash(seed)*4)]});
      const isGreen=hash(seed*4)>.78;
      for(let lane=0;lane<2;lane++) for(let i=0;i<(isGreen?2:4);i++){
        const n=seed+lane*79+i*7;
        const x=x0+7+i*(isGreen?19:11)+(hash(n+2)-.5)*2,z=z0+12+lane*25+(hash(n+7)-.5)*4;
        const w=6.7+hash(n+4)*3.3,d=10+hash(n+8)*9;
        const h=6+hash(n+11)*9+(hash(n+13)>.80 && !isGreen?12+hash(n+24)*22:0);
        buildings.push({x,y:.09,z,sx:w,sy:h,sz:d,color:["#b3b1a5","#a8a896","#a4aaa9","#a5acb1","#9f9b8d"][Math.floor(hash(n+6)*5)]});
        roof.push({x,y:h+.09,z,sx:w+.34,sy:.28,sz:d+.34,color:roofs[Math.floor(hash(n+17)*roofs.length)]});
      }
    }
  }
  return {left,right,ground,buildings,roof};
}

export function mountSouthBackdrop(parent:T.Object3D, city:City, wall:T.Material, roof:T.Material) {
  const {left,right,ground,buildings,roof:caps}=southBackdropPlan(city.frame,city.water);
  if (!ground.length) return;
  const group=new T.Group();group.name="saigon-south-visual-backdrop";parent.add(group);
  const flat=new T.MeshLambertMaterial({color:"#7c8072"});
  const base=new T.Mesh(new T.PlaneGeometry(right-left,425),flat);
  base.rotation.x=-Math.PI/2;base.position.set((right+left)/2,.05,city.frame.z1+212.5);group.add(base);
  const cube=new T.BoxGeometry().translate(0,.5,0), obj=new T.Object3D();
  for(const [name,parts,material] of [["lots",ground,new T.MeshLambertMaterial()],["blocks",buildings,wall],["roofs",caps,roof]] as const){
    const mesh=new T.InstancedMesh(cube,material,parts.length);mesh.name=`saigon-south-background-${name}`;
    for(const [i,p] of parts.entries()){
      obj.position.set(p.x,p.y,p.z);obj.scale.set(p.sx,p.sy,p.sz);obj.updateMatrix();
      mesh.setMatrixAt(i,obj.matrix);mesh.setColorAt(i,new T.Color(p.color));
    }
    mesh.computeBoundingSphere();group.add(mesh);
  }
}
