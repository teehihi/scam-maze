import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RESIDENCE_POOL_ISLANDS, RESIDENCE_POOL_SURFACE_Y } from "./cityResidenceAmenitiesPlan";
import { poolOutlineRing, roundPoolPlanter } from "./cityResidencePoolShape";

const ASSETS=`${import.meta.env.BASE_URL}assets/saigon/residences/pool/`;
export function mountPoolIslands(root:T.Object3D,shell:T.MeshPhysicalMaterial,software:boolean){
  const stone=shell.clone();
  stone.color.set("#eeeae1");stone.roughness=.77;stone.clearcoat=.0;
  const loader=new T.TextureLoader();
  const map=(name:string,color:boolean)=>{
    const t=loader.load(ASSETS+name);
    t.wrapS=t.wrapT=T.RepeatWrapping;
    t.colorSpace=color?T.SRGBColorSpace:T.NoColorSpace;
    t.anisotropy=4;
    return t;
  };
  stone.map=map("island-stone-color.webp",true);
  if(!software){stone.normalMap=map("island-stone-normal.webp",false);stone.normalScale.set(.23,.23);}
  else stone.normalMap=null;
  const lip=shell.clone();lip.color.set("#f1ede4");lip.roughness=.77;
  const loam=new T.MeshStandardMaterial({color:"#4c4b3d",roughness:.96});
  const foliage=new T.MeshStandardMaterial({vertexColors:true,roughness:.92,side:T.DoubleSide});
  const leaves:T.BufferGeometry[]=[];
  const walls:T.BufferGeometry[]=[];
  const rims:T.BufferGeometry[]=[];
  const soil:T.BufferGeometry[]=[];
  const lawn=[new T.Color("#344633"),new T.Color("#596c51"),new T.Color("#718064"),new T.Color("#4e6747")];
  for(const [id,p] of RESIDENCE_POOL_ISLANDS.entries()){
    const {x,z,radius:r,soilY,copingY}=p;
    const bodyBottom=RESIDENCE_POOL_SURFACE_Y-.11;
    const h=copingY-bodyBottom-.047;
    const cylinder=new T.CylinderGeometry(r-.02,r-.055,h,40,1,true);
    // Stone skirts use repeating physical UVs instead of stretched top unwraps.
    const uv=cylinder.getAttribute("uv");
    for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*2.2,uv.getY(i)*.49);
    walls.push(cylinder.translate(x,bodyBottom+h*.5,z));
    const ring=poolOutlineRing(roundPoolPlanter(0,0,r),roundPoolPlanter(0,0,r-.23));
    rims.push(new T.ExtrudeGeometry(ring,{depth:.053,bevelEnabled:true,bevelThickness:.019,
      bevelSize:.018,bevelSegments:2,curveSegments:8}).rotateX(-Math.PI/2).translate(x,copingY-.063,z));
    soil.push(new T.CircleGeometry(r-.216,38).rotateX(-Math.PI/2).translate(x,soilY,z));
    const pos:number[]=[],col:number[]=[];
    // Low, tightly planted groundcover, not another layer of tall palm crowns.
    const clumps=software?26:40;
    for(let c=0;c<clumps;c++){
      const ang=c*2.39996+id*.61;
      const radial=.40+(.33+.49*(c%3)/2.0)*(r-.65)+.10*Math.sin(c*2.19);
      const gx=x+Math.cos(ang)*radial,gz=z+Math.sin(ang)*radial;
      const st=soilY+.006;
      for(let j=0;j<6;j++){
        const a=j*1.047+c*.84;
        const dx=Math.cos(a),dz=Math.sin(a);
        const len=.14+.085*(1+Math.sin(c*3.16+j*1.74));
        const wide=.025+.022*(1+Math.sin(j*.72+c*1.45));
        const hx=gx+dx*len*.53,hz=gz+dz*len*.53;
        const height=.17+.19*(.5+.49*Math.sin(j*2.65+c*1.76));
        const p0=[gx,st,gz],p1=[hx+dz*wide,st+height*.63,hz-dx*wide],p2=[hx-dz*wide,st+height*.63,hz+dx*wide];
        const p3=[gx+dx*len,st+height,gz+dz*len],center=[hx,st+height*.64+.016,hz];
        const tint=lawn[(c+j+id)%lawn.length];
        for(const [v,shade] of [[p0,.55],[p1,.82],[center,1],[p0,.55],[center,1],[p2,.89],
          [p1,.82],[p3,.97],[center,1],[center,1],[p3,.97],[p2,.89]] as const){
          pos.push(...v);col.push(tint.r*shade,tint.g*shade,tint.b*shade);
        }
      }
    }
    const geo=new T.BufferGeometry().setAttribute("position",new T.Float32BufferAttribute(pos,3))
      .setAttribute("color",new T.Float32BufferAttribute(col,3));
    geo.computeVertexNormals();leaves.push(geo);
  }
  const add=(parts:T.BufferGeometry[],material:T.Material,name:string,cast=false)=>{
    const geo=mergeGeometries(parts);parts.forEach(g=>g.dispose());
    if(!geo)return;
    const mesh=new T.Mesh(geo,material);mesh.name="residence-pool-island-"+name;
    mesh.receiveShadow=!software;mesh.castShadow=!software&&cast;root.add(mesh);
  };
  add(walls,stone,"stone",true);add(rims,lip,"rounded-coping",true);add(soil,loam,"soil");add(leaves,foliage,"underplanting");
}
