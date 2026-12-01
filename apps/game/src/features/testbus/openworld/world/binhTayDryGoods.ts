import * as T from "three";
import type { MarketJar } from "./binhTayInteriorFixtures";

const stockColors = [
  ["#a87742", "#dfb778", "#764724"],
  ["#ba925e", "#efd09e", "#9a6841"],
  ["#a5532f", "#db8548", "#643524"],
  ["#7d7741", "#b7a651", "#514927"],
  ["#985a4e", "#cc9072", "#684039"],
] as const;

/** Curved PET jars of local dry goods, with distinct fill, screw caps and view-dependent shine.
 * One material batch per product colour, rather than one object/light per jar. */
export function mountBinhTayDryGoods(root: T.Group, jars: readonly MarketJar[]) {
  if (!jars.length) return;
  const group=new T.Group();
  group.name="BinhTay-local-dry-goods";
  const lathe=(profile: readonly (readonly [number,number])[]) =>
    new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x,y)),14);
  const can=lathe([[.02,0],[.93,0],[1,.055],[1,.74],[.92,.82],[.79,.88],[.80,.93]]);
  const fill=lathe([[.01,.04],[.89,.05],[.94,.12],[.94,.73],[.86,.77],[.56,.78],[0,.76]]);
  const cap=lathe([[.01,.87],[.81,.87],[.86,.90],[.86,.98],[.82,1],[.01,1]]);
  const obj=new T.Object3D();
  const set=(geometry:T.BufferGeometry, material:T.Material, items: readonly MarketJar[], name:string) => {
    const mesh=new T.InstancedMesh(geometry,material,items.length);
    for(const [i,j] of items.entries()) {
      obj.position.set(j.x,j.y,j.z);
      obj.scale.set(j.radius,j.height,j.radius);
      obj.rotation.y=(i*1.615)%6;
      obj.updateMatrix();mesh.setMatrixAt(i,obj.matrix);
    }
    mesh.name=name;mesh.computeBoundingSphere();group.add(mesh);
  };
  const shell=new T.MeshPhysicalMaterial({
    color:"#f8ecdc", roughness:.16, clearcoat:.65, transparent:true, opacity:.19,
    metalness:.08, side:T.FrontSide, depthWrite:false,
  });
  set(can,shell,jars,"PET containers");
  for(const [index,[mid,hi,dark]] of stockColors.entries()) {
    const selected=jars.filter(j=>j.stock===index);
    if (!selected.length) continue;
    const cn=document.createElement("canvas");cn.width=128;cn.height=128;
    const ctx=cn.getContext("2d")!;
    ctx.fillStyle=mid;ctx.fillRect(0,0,128,128);
    let seed=174049+index*459;
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/2**32);
    for(let i=0;i<950;i++){
      const x=random()*128,y=random()*128;
      ctx.fillStyle=random()>.53?hi:dark;ctx.globalAlpha=.36+random()*.48;
      ctx.beginPath();ctx.ellipse(x,y,.7+random()*2.3,.9+random()*2.1,random()*6.3,0,Math.PI*2);ctx.fill();
    }
    const map=new T.CanvasTexture(cn);
    map.colorSpace=T.SRGBColorSpace;
    map.anisotropy=2;
    set(fill,new T.MeshStandardMaterial({map,roughness:.79}),selected,"Bagged and dried stock");
    set(cap,new T.MeshStandardMaterial({
      color:["#7e2b2c","#c4ab65","#9a3828","#637045","#b7a89a"][index],
      roughness:.34, metalness:.06,
    }),selected,"Screw caps");
  }
  root.add(group);
}
