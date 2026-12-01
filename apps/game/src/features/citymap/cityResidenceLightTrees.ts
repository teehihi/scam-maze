import * as T from "three";

/** Authored world position and dimensions in meters. The planter footprint is collision-authoritative. */
export interface ResidenceLightTreeSite {
  x:number; z:number; height:number;
  radius?:number; baseRadius?:number; y?:number; yaw?:number; palette?:number;
}

export function residenceLightTreeFootprint(site:ResidenceLightTreeSite) {
  const height=Math.max(3,site.height);
  return {height,radius:site.radius??height*.39,baseRadius:site.baseRadius??height*.20};
}

export const RESIDENCE_TREE_NIGHT_PALETTES=[
  {led:"#ff4e25",paving:"#c540c8",secondary:3,gradient:"#ffc485"},
  {led:"#0a6bff",paving:"#327eff",secondary:4,gradient:"#46e7ff"},
  {led:"#842fff",paving:"#7b59ff",secondary:5,gradient:"#ff71cf"},
  {led:"#ffab42",paving:"#e67477",secondary:5,gradient:"#fff4d7"},
  {led:"#2195ff",paving:"#4bb8ff",secondary:1,gradient:"#edfaff"},
  {led:"#d644ad",paving:"#bc51d9",secondary:2,gradient:"#9d82ff"},
] as const;

type Level=0|1|2;
type V=T.Vector3;
type Profile={sides:number;upright:number;brace:number;crown:number;mesh:number;dense:boolean;dots:number};
const PROFILES:Record<Level,Profile>={
  0:{sides:3,upright:6,brace:3,crown:4,mesh:4,dense:false,dots:0},
  1:{sides:4,upright:9,brace:5,crown:6,mesh:6,dense:false,dots:.44},
  2:{sides:5,upright:14,brace:8,crown:9,mesh:8,dense:true,dots:.21},
};
const TAU=Math.PI*2;
const point=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const clamp=T.MathUtils.clamp;
const mix=T.MathUtils.lerp;
const zAxis=point(0,0,1),yAxis=point(0,1,0);
const steelRed=new T.Color("#a83958"),steelBlue=new T.Color("#278cba"),
  steelBronze=new T.Color("#c89b59"),steelPurple=new T.Color("#775393");

export function residenceTreeDetail(distance:number,current:Level,software:boolean):Level {
  // Effective bands overlap a little; a player moving by a boundary does not thrash geometry.
  const close=software?12:31, mid=software?44:74;
  if(!software && distance<(current===2?close+5:close-3))return 2;
  if(distance<(current>=1?mid+8:mid-5))return 1;
  return 0;
}

type Paint=(t:number)=>T.Color;
class TubeBatch {
  private pos:number[]=[];
  private normals:number[]=[];
  private colors:number[]=[];
  private aux:number[]=[];
  private indices:number[]=[];
  private sides:number;
  constructor(sides:number) {this.sides=sides;}
  add(curve:readonly V[],dia:number,paint:Paint,height:number,baseY:number,channel=0) {
    const preceding=this.pos.length/3,r=dia*.5,sides=this.sides;
    const t=point(), n=point(), b=point(), out=point();
    for(let i=0;i<curve.length;i++){
      const p=curve[i];
      t.subVectors(curve[Math.min(i+1,curve.length-1)],curve[Math.max(i-1,0)]).normalize();
      const anchor=Math.abs(t.y)>.83?zAxis:yAxis;
      n.crossVectors(t,anchor).normalize();b.crossVectors(t,n).normalize();
      const v=i/(curve.length-1), color=paint(v);
      for(let j=0;j<sides;j++){
        const a=TAU*j/sides;
        out.copy(n).multiplyScalar(Math.cos(a)).addScaledVector(b,Math.sin(a));
        this.pos.push(p.x+r*out.x,p.y+r*out.y,p.z+r*out.z);
        this.normals.push(out.x,out.y,out.z);this.colors.push(color.r,color.g,color.b);
        this.aux.push(clamp((p.y-baseY)/height,0,1),channel);
        if(i){
          const k=preceding+i*sides+j, f=preceding+i*sides+(j+1)%sides;
          this.indices.push(k-sides,f-sides,k,k,f-sides,f);
        }
      }
    }
  }
  geometry() {
    const g=new T.BufferGeometry();
    g.setAttribute("position",new T.Float32BufferAttribute(this.pos,3));
    g.setAttribute("normal",new T.Float32BufferAttribute(this.normals,3));
    g.setAttribute("color",new T.Float32BufferAttribute(this.colors,3));
    g.setAttribute("aCircuit",new T.Float32BufferAttribute(this.aux,2));
    g.setIndex(this.indices);g.computeBoundingSphere();return g;
  }
}
const samples=(n:number,p:(u:number)=>V)=>Array.from({length:n+1},(_,i)=>p(i/n));
const section=(p:(u:number)=>V,a:number,b:number,n:number)=>samples(n,u=>p(mix(a,b,u)));
const flat=(c:T.Color):Paint=>()=>c;

type Clock={uNight:{value:number};uTime:{value:number}};
const waveShader=`
 uniform float uNight,uTime;
 varying vec3 vColor;
 varying vec2 vCircuit;
 float architecturalWave(){
   float rise=.74+.26*cos(vCircuit.x*7.5-uTime*.73);
   float fill=.87+.13*cos(vCircuit.y*3.14159+vCircuit.x*2.6-uTime*.48);
   return mix(.75,1.23,rise*fill);
 }
`;
function stripMaterial(clock:Clock) {
  return new T.ShaderMaterial({
    uniforms:clock,vertexColors:true,side:T.FrontSide,toneMapped:false,
    vertexShader:`
      attribute vec2 aCircuit;
      varying vec3 vColor;
      varying vec2 vCircuit;
      void main(){
        vColor=color;vCircuit=aCircuit;
        gl_Position=projectionMatrix * modelViewMatrix * vec4(position,1.0);
      }`,
    fragmentShader:waveShader+`
      void main(){
        vec3 hot=vColor*architecturalWave()*(.15+uNight*1.86);
        #ifdef TONE_MAPPING
          hot=toneMapping(hot);
        #endif
        gl_FragColor=vec4(hot,1.0);
        #include <colorspace_fragment>
      }`,
  });
}
function pixelMaterial(clock:Clock) {
  return new T.ShaderMaterial({
    uniforms:clock,vertexColors:true,depthWrite:false,transparent:true,
    blending:T.AdditiveBlending,toneMapped:false,
    vertexShader:`
      attribute vec2 aCircuit;
      varying vec3 vColor;
      varying vec2 vCircuit;
      varying float vDistance;
      void main(){
        vec4 eye=modelViewMatrix*vec4(position,1.0);
        gl_Position=projectionMatrix*eye;
        vDistance=-eye.z;
        gl_PointSize=clamp(112.0/max(8.0,vDistance),1.27,6.4);
        vColor=color;vCircuit=aCircuit;
      }`,
    fragmentShader:waveShader+`
      varying float vDistance;
      void main(){
        float dist=length(gl_PointCoord-vec2(.5))*2.0;
        if(dist>1.0)discard;
        float center=1.0-smoothstep(.015,.49,dist);
        float halo=1.0-smoothstep(.15,1.0,dist);
        float visible=1.0-smoothstep(46.0,86.0,vDistance);
        float pulse=architecturalWave();
        gl_FragColor=vec4(vColor*(.89+.38*center), (.26*halo+.48*center)*visible*uNight*pulse);
        #include <colorspace_fragment>
      }`,
  });
}

function buildTree(site:ResidenceLightTreeSite,index:number,level:Level,
  metal:T.MeshStandardMaterial,led:T.ShaderMaterial,pixels:T.ShaderMaterial) {
  const style=PROFILES[level];
  const {height:h,radius:R}=residenceLightTreeFootprint(site);
  const baseY=site.y??.066;
  const yaw=site.yaw??index*.24;
  const seed=3.921*(index+1);
  const {led:start,gradient}=RESIDENCE_TREE_NIGHT_PALETTES[Math.abs(site.palette??index)%RESIDENCE_TREE_NIGHT_PALETTES.length];
  const coreColor=new T.Color(start), tipColor=new T.Color(gradient), pearl=new T.Color("#fff3db");
  const colorTemp=new T.Color(), metalTemp=new T.Color();
  const colorAt=(k:number,u:number)=>colorTemp.copy(coreColor).lerp(tipColor,clamp(.10+.60*u+.13*Math.sin(k*.31+seed),0,1)).lerp(pearl,.035*u);
  const paintSteel=(a:number,u:number)=>metalTemp.copy(steelRed).lerp(
    Math.sin(a*2.0+seed)>.19?steelBlue: Math.cos(a*2.0+seed)>.48?steelBronze:steelPurple,u);
  const group=new T.Group();group.name=`residence-light-tree-lod-${level}`;
  const body=new TubeBatch(style.sides), lights=new TubeBatch(level===2?4:3);
  const pts:number[]=[], hues:number[]=[], circuits:number[]=[];
  const add=(curve:V[],w:number,color:Paint)=>body.add(curve,w,color,h,baseY);
  const strip=(curve:V[],w:number,color:Paint,channel:number,withPixels=false)=>{
    lights.add(curve,w,color,h,baseY,channel);
    if(withPixels&&style.dots>0){
      const p=point();
      for(let j=1;j<curve.length;j++){
        const n=Math.max(1,Math.ceil(curve[j].distanceTo(curve[j-1])/style.dots));
        for(let t=0;t<n;t++){
          const u=(t+.5)/n;
          p.copy(curve[j-1]).lerp(curve[j],u);
          const c=color((j-1+u)/(curve.length-1));
          pts.push(p.x,p.y,p.z);hues.push(c.r,c.g,c.b);circuits.push(clamp((p.y-baseY)/h,0,1),channel);
        }
      }
    }
  };
  const w=clamp(.0077*h,.050,.099);
  const highBranches=h>=11?24:h>=9.5?22:20;
  const n=level===2?highBranches:level===1?Math.floor(highBranches*.67):Math.floor(highBranches*.42);
  const trunkN=level===2?highBranches:level===1?Math.floor(highBranches*.67):Math.floor(highBranches*.42);
  const floor=.30;
  const neck=clamp(.057+Math.sin(seed)*.004,.052,.061)*h;
  const neckHeight=h*(.671+.026*Math.cos(seed));
  const trunk=(a:number,t:number,offset=0)=>{
    const r=h*(.039+.053*(1-t)**9)+ (neck-h*.039)*(t**3.2);
    const angle=a+yaw+.046*Math.sin(Math.PI*t)*Math.sin(a+seed);
    const sway=.061*h*Math.sin(seed)*t*t*.42;
    return point(site.x+sway+(r+offset)*Math.cos(angle),baseY+mix(floor,neckHeight,t),
      site.z+(r+offset)*Math.sin(angle));
  };
  const canopy=(a:number,t:number,dy=0)=>{
    const lobes=highBranches/2;
    const petal=(.061*Math.cos(lobes*a+seed*.62)+.018*Math.sin(3*a+seed))*t**4;
    const curve=1-(1-t)**1.65;
    const rr=mix(neck,R,t**.91)*(1+petal);
    const angle=a+yaw+.069*Math.sin(a*2+seed)*t**1.21;
    const yy=neckHeight+(h-neckHeight)*curve+
      h*(.019*Math.cos(lobes*a+seed*.62)+.009*Math.sin(a*2+seed))*t**3.2;
    const sway=.061*h*Math.sin(seed)*.42;
    return point(site.x+sway+rr*Math.cos(angle),baseY+yy+dy,site.z+rr*Math.sin(angle));
  };

  // Primary welded steel, with a curvature-continuous channel mounted just outside each rib.
  for(let k=0;k<trunkN;k++) {
    const a=TAU*k/trunkN;
    add(samples(style.upright,t=>trunk(a,t)),w*1.19,flat(steelRed));
    if(level>0||k%2===0)
      strip(samples(style.upright,t=>trunk(a,t,w*.79)),w*.57,t=>colorAt(k,.08+t*.20),.03);
  }
  const collarHeights=level===2?[.028,.12,.229,.334,.428,.531,.629,.728,.819,.91,.985]
                       :level===1?[.028,.16,.31,.47,.66,.82,.985]:[.028,.26,.53,.77,.985];
  const ringSteps=level===2?trunkN*2:trunkN;
  for(let j=0;j<collarHeights.length;j++){
    const h0=collarHeights[j];
    add(samples(ringSteps,t=>trunk(TAU*t,h0)),w*(j===0||j===collarHeights.length-1?.99:.70),flat(steelRed));
    if(j%2===0 || (level===2&&j%3===0)){
      strip(samples(ringSteps,t=>trunk(TAU*t,h0,w*.43)),w*.32,()=>colorAt(j,.31+h0*.32),.26,false);
    }
    if(j>0&&level>0){
      const prev=collarHeights[j-1];
      for(let k=0;k<trunkN;k+=(style.dense?1:2)){
        const aa=TAU*k/trunkN, ab=TAU*(k+(j%2===0?1:-1))/trunkN;
        const end=trunk(ab,h0),begin=trunk(aa,prev);
        add([begin,end],w*.49,flat(steelRed));
      }
    }
  }
  // Radial branches carry the crown. Secondary Y-shaped branches start nearer the middle,
  // and get successively tighter ties toward the edge rather than oversized basket triangles.
  for(let k=0;k<n;k++){
    const a=TAU*k/n, b=TAU*(k+1)/n, mid=(a+b)*.5;
    add(samples(style.crown,t=>canopy(a,t)),w*1.05,u=>paintSteel(a,u*.89));
    strip(samples(style.crown,t=>canopy(a,t,-w*.62)),w*.43,u=>colorAt(k,.24+.66*u),.45,true);
    if(level>0||k%2===0){
      const fork=(t:number,dir:number)=>{
        const f=.33+.67*t;
        return canopy(mix(dir<0?a:b,mid,.32+.68*t),f);
      };
      for(const dir of (style.dense?[-1,1]:[-1])){
        add(samples(level===2?6:4,u=>fork(u,dir)),w*.60,u=>paintSteel(mid,.35+.6*u));
        if((k+(dir===1?1:0))%2===0){
          strip(section(u=>fork(u,dir).add(point(0,-w*.44,0)),.23,1,level===2?5:3),
            w*.28,u=>colorAt(k,.59+u*.26),.68,true);
        }
      }
    }
  }
  const radialBands=level===2?[.07,.22,.36,.48,.59,.69,.77,.85,.925,1]
                     :level===1?[.08,.26,.44,.58,.73,.86,1]:[.08,.33,.60,.81,1];
  for(let j=0;j<radialBands.length;j++){
    const r=radialBands[j], outer=j===radialBands.length-1;
    const divisions=style.dense&&r>.53?n*3:n*2;
    add(samples(divisions,u=>canopy(TAU*u,r)),w*(outer?.83:.54),u=>paintSteel(TAU*u,r));
    if(outer|| (level>0&&j%3===1)){
      strip(samples(divisions,u=>canopy(TAU*u,r,-w*.50)),w*(outer?.35:.245),
        u=>colorAt(9*u,.73+r*.25),.86,outer);
    }
    if(j&&level>0){
      const prior=radialBands[j-1], dense=style.dense&&r>.51, cells=dense?n*2:n;
      for(let k=0;k<cells;k+=(dense?1:2)){
        const a=TAU*k/cells, b=TAU*(k+1)/cells, mid=(a+b)/2, rr=(prior+r)*.5;
        const diamond=canopy(mid,rr);
        add([canopy(a,prior),diamond,canopy(b,r)],w*(dense?.365:.43),()=>paintSteel(a,r*.83));
        if(dense&&(k+j)%2===0){
          add([canopy(b,prior),diamond,canopy(a,r)],w*.325,()=>paintSteel(b,r));
          if(r>.76&&(k+j)%4===0){
            strip([diamond.clone().add(point(0,-w*.39,0)),canopy(a,r,-w*.38)],
              w*.24,()=>colorAt(k,.86),.97,true);
          }
        }
      }
    }
  }
  const frame=new T.Mesh(body.geometry(),metal);
  frame.name="residence-light-tree-open-structure";
  const ribbons=new T.Mesh(lights.geometry(),led);ribbons.name="residence-light-tree-light-circuits";
  ribbons.visible=false;
  group.add(frame,ribbons);
  let points:T.Points|undefined;
  if(pts.length){
    const pg=new T.BufferGeometry();
    pg.setAttribute("position",new T.Float32BufferAttribute(pts,3));
    pg.setAttribute("color",new T.Float32BufferAttribute(hues,3));
    pg.setAttribute("aCircuit",new T.Float32BufferAttribute(circuits,2));
    pg.computeBoundingSphere();
    points=new T.Points(pg,pixels);
    points.name="residence-light-tree-pixel-diodes";
    points.visible=false;points.renderOrder=5;group.add(points);
  }
  return {group,ribbons,points};
}

type Bed={x:number;y:number;z:number;r:number;d:number};
function discs(parent:T.Group,name:string,geo:T.BufferGeometry,material:T.MeshStandardMaterial,beds:readonly Bed[]) {
  const mesh=new T.InstancedMesh(geo,material,beds.length),f=new T.Matrix4();
  beds.forEach(({x,y,z,r,d},i)=>mesh.setMatrixAt(i,f.makeScale(r,d,r).setPosition(x,y,z)));
  mesh.name=name;mesh.computeBoundingSphere();parent.add(mesh);return mesh;
}

export function mountResidenceLightTrees(parent:T.Group,sites:readonly ResidenceLightTreeSite[],software:boolean) {
  const work=prepareResidenceLightTrees(parent,sites,software);
  for(;;){const next=work.next();if(next.done)return next.value;}
}

export function* prepareResidenceLightTrees(parent:T.Group,sites:readonly ResidenceLightTreeSite[],software:boolean) {
  const root=new T.Group();root.name="residence-park-light-tree-grove";parent.add(root);
  const clock:Clock={uNight:{value:0},uTime:{value:0}};
  const metal=new T.MeshStandardMaterial({color:"#ffffff",vertexColors:true,roughness:.39,metalness:.54,envMapIntensity:.84});
  metal.customProgramCacheKey=()=>"song-xanh-steel-led-bounce";
  metal.onBeforeCompile=shader=>{
    shader.uniforms.uTreeSteelNight=clock.uNight;
    shader.fragmentShader=shader.fragmentShader.replace("#include <common>","#include <common>\nuniform float uTreeSteelNight;")
      .replace("#include <opaque_fragment>",`
        // Soft bounce from the nearby strips, not another source light or a painted highlight.
        outgoingLight += diffuseColor.rgb * uTreeSteelNight * .18;
        #include <opaque_fragment>`);
  };
  const ribbonMaterial=stripMaterial(clock), dotMaterial=pixelMaterial(clock);
  const darkSoil=new T.MeshStandardMaterial({color:"#625042",roughness:.95});
  const wall=new T.MeshStandardMaterial({color:"#545653",roughness:.84});
  const top=new T.MeshStandardMaterial({color:"#83837b",metalness:.04,roughness:.70});
  const planterRim=new T.MeshStandardMaterial({color:"#116d80",emissive:"#0db2e8",emissiveIntensity:.025,roughness:.45,toneMapped:false});
  const circle=new T.CylinderGeometry(1,1,1,software?25:48);
  const bed=(dy:number,dr:number,d:number)=>sites.map(site=>({
    x:site.x,z:site.z,y:(site.y??.066)+dy,r:residenceLightTreeFootprint(site).baseRadius+dr,d,
  }));
  discs(root,"residence-light-tree-planter-wall",circle,wall,bed(.133,0,.266)).receiveShadow=!software;
  discs(root,"residence-light-tree-planter-coping",circle,top,bed(.268,.021,.071)).receiveShadow=!software;
  // Keep the true planting elevation used by the shared vegetation packer.
  discs(root,"residence-light-tree-garden-infill",circle,darkSoil,bed(.302,-.09,.03)).receiveShadow=!software;
  // Open vertical diffuser band; no solid luminous disk over the plants.
  const rimGeo=new T.CylinderGeometry(1,1,1,software?28:48,1,true);
  discs(root,"residence-light-tree-cyan-planter-rims",rimGeo,planterRim,bed(.109,.014,.043));
  const variants: {site:ResidenceLightTreeSite;index:number;stand:T.Group;
    cache:Map<Level,ReturnType<typeof buildTree>>;current:Level}[]=[];
  for(const [index,site] of sites.entries()){
    const stand=new T.Group();stand.name=`residence-light-tree-${index}`;root.add(stand);
    const cache=new Map<Level,ReturnType<typeof buildTree>>();
    const far=buildTree(site,index,0,metal,ribbonMaterial,dotMaterial);
    stand.add(far.group);cache.set(0,far);
    variants.push({site,index,stand,cache,current:0});
    if(index%2===1 && index+1<sites.length)yield;
  }
  const start=performance.now();
  return {
    update(nightFactor:number,camera?:V){
      const night=T.MathUtils.smoothstep(nightFactor,.15,.83);
      clock.uNight.value=night;
      clock.uTime.value=(performance.now()-start)*.001;
      planterRim.emissiveIntensity=.025+night*1.55;
      // Assemble at most one previously unseen detailed tree per frame, and only when needed.
      let available=1;
      for(const variant of variants){
        const {site,index,stand,cache}=variant;
        const distance=camera?Math.hypot(site.x-camera.x,site.z-camera.z,(camera.y-site.height*.53)*(camera.y>14?1.48:.7)):0;
        stand.visible=distance<178;
        if(!stand.visible)continue;
        const desired=residenceTreeDetail(distance,variant.current,software);
        if(!cache.has(desired)&&available>0){
          available--;
          const item=buildTree(site,index,desired,metal,ribbonMaterial,dotMaterial);
          stand.add(item.group);cache.set(desired,item);
        }
        if(cache.has(desired))variant.current=desired;
        for(const [detail,part] of cache){
          part.group.visible=detail===variant.current;
          part.ribbons.visible=night>.075;
          if(part.points)part.points.visible=night>.07;
        }
      }
    },
  };
}
