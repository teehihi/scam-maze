import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RESIDENCE_POOL_BUBBLERS, RESIDENCE_POOL_MAIN_AERATORS, RESIDENCE_POOL_SURFACE_Y as SURFACE } from "./cityResidenceAmenitiesPlan";

const vertex=/* glsl */`
varying vec2 waterUv;
varying vec3 waterNormal;
varying vec3 viewDir;
void main(){
  waterUv=uv;
  waterNormal=normalize(normalMatrix*normal);
  vec4 mv=modelViewMatrix*vec4(position,1.0);
  viewDir=-mv.xyz;
  gl_Position=projectionMatrix*mv;
}
`;
const jetFragment=/* glsl */`
uniform float waterAge;
uniform float night;
varying vec2 waterUv;
varying vec3 waterNormal;
varying vec3 viewDir;
void main(){
  float arc=waterUv.x;
  float edge=pow(1.0-abs(dot(normalize(viewDir),normalize(waterNormal))),1.8);
  float waves=.4+.6*pow(.5+.5*sin((arc*4.0-waterAge*.91)*6.28318531),5.0);
  float alpha=(.46+edge*.19+waves*.23)*smoothstep(.01,.13,arc)*(1.0-smoothstep(.93,1.0,arc));
  vec3 col=mix(vec3(.49,.73,.75),vec3(.96,.995,.98),waves*.64+edge*.25);
  col=mix(col,vec3(.30,.60,.67),night);
  gl_FragColor=vec4(col,alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
const rippleFragment=/* glsl */`
uniform float waterAge;
uniform float night;
varying vec2 waterUv;
void main(){
  vec2 p=waterUv-.5;
  float d=length(p);
  float flowA=fract(waterAge*.90+p.y*.22);
  float flowB=fract(waterAge*.90+.48-p.x*.19);
  float rim1=(1.0-smoothstep(.011,.032,abs(d-flowA*.44)))*(1.0-flowA);
  float rim2=(1.0-smoothstep(.007,.028,abs(d-flowB*.43)))*(1.0-flowB);
  float spray=(1.0-smoothstep(.025,.19,d))*(.18+.36*sin(waterAge*12.57)*sin(waterAge*12.57));
  float aa=.60+.40*sin(p.x*22.+p.y*58.+waterAge*6.28318531);
  gl_FragColor=vec4(mix(vec3(.78,.94,.91),vec3(.43,.75,.81),night),(rim1*.34+rim2*.27+spray*.67)*aa);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// A flush aerator produces an irregular crown of bubbles, rather than
// the curved jets on the children's shelf. All three use a single draw.
const foamFragment=/* glsl */`
uniform float waterAge;
uniform float night;
varying vec2 waterUv;
varying vec3 waterNormal;
varying vec3 viewDir;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
void main(){
  float id=floor(waterUv.x);
  vec2 p=vec2(fract(waterUv.x),waterUv.y)-.5;
  float t=waterAge+id*.47;
  if(waterUv.y>1.5){
    float vertical=waterUv.y-2.0;
    float fizz=pow(.5+.5*sin(t*26.+waterUv.x*25.+vertical*11.),2.0);
    float falloff=smoothstep(.00,.25,vertical)*(1.-smoothstep(.52,1.,vertical));
    float light=pow(abs(dot(normalize(viewDir),normalize(waterNormal))),.7);
    gl_FragColor=vec4(mix(vec3(.77,.94,.93),vec3(.43,.76,.84),night),falloff*(.16+fizz*.55)*light);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;
  }
  float d=length(p);
  float spin=atan(p.y,p.x+.00001);
  float crown=exp(-17.0*d*d)*(1.0-smoothstep(.20,.47,d));
  vec2 cell=floor(p*34.0);
  float rnd=hash(cell);
  float life=fract(t*(1.04+rnd*.44)+rnd*7.3);
  vec2 local=fract(p*34.0)-vec2(.5)+(vec2(hash(cell+18.),hash(cell-12.))-.5)*.45;
  float bead=length(local);
  float edge=smoothstep(.07,.15,bead)*(1.0-smoothstep(.19,.32,bead));
  float dots=edge*smoothstep(.22,.84,rnd)*sin(life*3.14159)*crown;
  float wash=crown*crown*(.58+.42*sin(p.x*63.+p.y*86.+1.8*sin(spin*5.)-t*10.));
  float phase=fract(t*1.10);
  float rim=(1.0-smoothstep(.009,.031,abs(d-phase*.43)))*(1.-phase)*(.54+.46*sin(spin*4.+t*3.));
  vec3 col=mix(vec3(.85,.96,.96),vec3(.41,.75,.84),night*.67);
  gl_FragColor=vec4(col,clamp(dots*1.25+wash*.68+rim*.41,0.,.88));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function mountPoolSplash(root:T.Object3D,software:boolean){
  const group=new T.Group();group.name="residence-pool-water-features";root.add(group);
  const strokes:T.BufferGeometry[]=[],surfaces:T.BufferGeometry[]=[],heads:T.BufferGeometry[]=[];
  for(const {x,z,dx,dz,height} of RESIDENCE_POOL_BUBBLERS){
    const direction=new T.Vector2(dx,dz).normalize();
    const width=software?.029:.036;
    for(const fan of software?[0]:[-1,0,1]){
      const side=fan*.15;
      const launch=new T.Vector3(x+fan*.027,SURFACE+.014,z+fan*.014);
      const end=new T.Vector3(x+dx+side*direction.y,SURFACE+.010,z+dz-side*direction.x);
      const center=launch.clone().lerp(end,.46);
      center.y+=height*(fan===0?1.76:1.41);
      const trajectory=new T.QuadraticBezierCurve3(launch,center,end);
      strokes.push(new T.TubeGeometry(trajectory,14,fan===0?width:width*.50,5,false));
    }
    surfaces.push(new T.PlaneGeometry(.88,.88).rotateX(-Math.PI/2).translate(x+dx,SURFACE+.009,z+dz));
    heads.push(new T.CylinderGeometry(.078,.094,.024,16).translate(x,SURFACE+.005,z));
    heads.push(new T.TorusGeometry(.071,.014,4,14).rotateX(-Math.PI/2).translate(x,SURFACE+.023,z));
  }
  const foam=RESIDENCE_POOL_MAIN_AERATORS.flatMap(({x,z},i)=>{
    const g=new T.PlaneGeometry(1.14,1.14).rotateX(-Math.PI/2).translate(x,SURFACE+.010,z);
    const uv=g.getAttribute("uv");
    for(let j=0;j<uv.count;j++)uv.setXY(j,uv.getX(j)*.9998+i,uv.getY(j));
    const beads=Array.from({length:software?3:6},(_,j)=>{
      const angle=j*2.39996+i*.7,radius=.046+j*.024;
      const bead=new T.SphereGeometry(.032,6,5).scale(1,.83+(j%3)*.28,1)
        .translate(x+Math.cos(angle)*radius,SURFACE+.024+(j%3)*.016,z+Math.sin(angle)*radius);
      const buv=bead.getAttribute("uv");
      for(let k=0;k<buv.count;k++)buv.setXY(k,(j+.35)/8+i,buv.getY(k)+2);
      return bead;
    });
    return [g,...beads];
  });
  const age={value:0},dark={value:0};
  const material=(fragmentShader:string)=>new T.ShaderMaterial({vertexShader:vertex,fragmentShader,
    transparent:true,depthWrite:false,uniforms:{waterAge:age,night:dark}});
  const add=(parts:T.BufferGeometry[],m:T.Material,order=0)=>{
    // Cylinders, toruses and tubes are indexed; their materials share one vertex layout.
    const geometry=mergeGeometries(parts);
    parts.forEach(p=>p.dispose());
    if(!geometry){m.dispose();return;}
    const node=new T.Mesh(geometry,m);node.renderOrder=order;group.add(node);return node;
  };
  add(heads,new T.MeshStandardMaterial({color:"#9aafad",roughness:.34,metalness:.58}));
  add(strokes,material(jetFragment),5);
  add(surfaces,material(rippleFragment),4);
  const aerators=add(foam,material(foamFragment),4);
  if(aerators)aerators.name="residence-pool-main-aerators";
  return (t:number,n:number,distance:number)=>{
    group.visible=distance<(software?34:58);
    if(group.visible){age.value=t;dark.value=n;}
  };
}
