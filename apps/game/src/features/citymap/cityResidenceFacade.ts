import * as T from "three";
import { residenceDeckOutsideShaft } from "./cityResidencePlan";
import { addSongXanhFacadeBounce, residenceWindowLight } from "./citySongXanhNight";

/** Shared palettes keep shadow pass/export compatible with the rest of the residence. */
export interface ResidenceExteriorPaints {
  facade: T.MeshStandardMaterial;
  mortar: T.MeshStandardMaterial;
  glass: T.MeshStandardMaterial;
  clear: T.MeshPhysicalMaterial;
  bronze: T.MeshStandardMaterial;
  dark: T.MeshStandardMaterial;
  porcelain: T.MeshStandardMaterial;
}

type Piece = { x: number; y: number; z: number; dx: number; dy: number; dz: number; yaw: number; rx: number; rz: number };
type Side = { axis: "x" | "z"; sign: -1 | 1; edge: number };
const SIDES: Side[] = [
  { axis: "z", sign: 1, edge: 17.44 },
  { axis: "z", sign: -1, edge: 17.44 },
  { axis: "x", sign: 1, edge: 15.94 },
  { axis: "x", sign: -1, edge: 15.94 },
];
const sampleLevel = (id: number) => id === 12 || id === 24;
const width = (from: number, to: number) => to - from;
const middle = (from: number, to: number) => (to + from) * .5;

function balconyShape() {
  const s = new T.Shape();
  // Chamfered noses, with a second shorter segment softening each front corner.
  // Rotate to a horizontal slab; the faceted nosing remains visible rather than baked into glass.
  s.moveTo(-.5,.5);
  s.lineTo(.5,.5);
  s.lineTo(.5,-.235);
  s.lineTo(.46,-.39);
  s.lineTo(.395,-.484);
  s.lineTo(.34,-.5);
  s.lineTo(-.34,-.5);
  s.lineTo(-.395,-.484);
  s.lineTo(-.46,-.39);
  s.lineTo(-.5,-.235);
  s.closePath();
  return new T.ExtrudeGeometry(s,{ depth:1, bevelEnabled:false })
    .rotateX(-Math.PI/2).translate(0,-.5,0);
}

class FacadeParts {
  private boxes = new Map<T.Material, Piece[]>();
  private nosings = new Map<T.Material, Piece[]>();

  put(m: T.Material,x: number,y: number,z: number,dx: number,dy: number,dz: number,yaw = 0, nosing = false, rx=0, rz=0) {
    if (dx <= 0 || dy <= 0 || dz <= 0) return;
    const store = nosing ? this.nosings : this.boxes;
    let row = store.get(m);
    if (!row) store.set(m, row = []);
    row.push({x,y,z,dx,dy,dz,yaw,rx,rz});
  }

  face(m: T.Material, side: Side, u: number, y: number, v: number, w: number, h: number, d: number) {
    if (side.axis==="z") this.put(m,u,y,side.sign*v,w,h,d);
    else this.put(m,side.sign*v,y,u,d,h,w);
  }

  lip(m: T.Material, side: Side, u: number, y: number, v: number, w: number, h: number, d: number) {
    if (side.axis==="z") this.put(m,u,y,side.sign*v,w,h,d,side.sign>0?0:Math.PI,true);
    else this.put(m,side.sign*v,y,u,w,h,d,side.sign*Math.PI/2,true);
  }

  slope(m: T.Material, side: Side, lo: number, hi: number, y0: number, y1: number, v: number, thickness: number, depth: number) {
    const run = hi-lo, rise = y1-y0, angle = Math.atan2(rise,run);
    const len = Math.hypot(run,rise), y=(y0+y1)*.5, u=(lo+hi)*.5;
    if(side.axis==="z") this.put(m,u,y,side.sign*v,len,thickness,depth,0,false,0,angle);
    else this.put(m,side.sign*v,y,u,depth,thickness,len,0,false,-angle,0);
  }

  flush(parent: T.Object3D, software: boolean) {
    const dummy = new T.Object3D();
    for (const [kind,bins] of [["cladding",this.boxes],["loggia-nosing",this.nosings]] as const) {
      const geometry = kind==="cladding"?new T.BoxGeometry():balconyShape();
      for (const [material,items] of bins) {
        const mesh = new T.InstancedMesh(geometry,material,items.length);
        items.forEach(({x,y,z,dx,dy,dz,yaw,rx,rz}, i) => {
          dummy.position.set(x,y,z); dummy.scale.set(dx,dy,dz); dummy.rotation.set(rx,yaw,rz);
          dummy.updateMatrix(); mesh.setMatrixAt(i,dummy.matrix);
        });
        mesh.name = `residence-facade-${kind}`;
        mesh.receiveShadow=!software;
        mesh.castShadow=!software && !material.transparent;
        mesh.computeBoundingSphere();
        parent.add(mesh);
      }
    }
  }
}

/**
 * Local envelope only. Inspiration: Vinhomes Grand Park (Glory Heights panorama loggia and real photo
 * supplied with this brief), not the real development's plans. Keep 12/24 open for the playable units.
 */
export function addResidenceFacade(parent: T.Object3D, paints: ResidenceExteriorPaints, software: boolean, towerId = "A"): (night:number)=>void {
  const b = new FacadeParts();
  const alternate = towerId === "B";
  // High-frequency local texture from the city library is retained on masonry up close. Tall profiles
  // use evenly painted concrete instead of stretching one UV tile over 70m. All detail is geometry.
  const ivory = paints.facade.clone();
  ivory.color.set(alternate?"#eae5d9":"#e9e9e3");
  ivory.map=null; ivory.normalMap=null; ivory.roughness=.81;
  const stone = paints.mortar.clone();
  stone.color.set(alternate?"#c7bdaa":"#bbb5a9");
  stone.roughness=.89;
  const dove = new T.MeshStandardMaterial({ color: alternate?"#a7a093":"#a5a6a0", roughness:.88 });
  const recess = new T.MeshStandardMaterial({ color: "#242a2d", roughness:.87 });
  const glazing = paints.glass.clone();
  glazing.color.set("#354650");
  glazing.roughness=.39;
  glazing.metalness=.19;
  const lightGlazing = glazing.clone();
  lightGlazing.color.set("#4f6067");
  const rail = paints.clear.clone();
  rail.color.set("#849ea4"); rail.opacity=.48; rail.roughness=.48;
  const time={value:0};
  for(const m of [ivory,stone,dove,recess])addSongXanhFacadeBounce(m,time);
  const honey=glazing.clone();honey.emissive.set("#ffc272");honey.emissiveIntensity=0;
  const white=glazing.clone();white.emissive.set("#cceafd");white.emissiveIntensity=0;
  const storefrontLight=glazing.clone();
  const wallSconce=new T.MeshStandardMaterial({color:"#82766a",emissive:"#ffcc8b",emissiveIntensity:0,roughness:.57});
  const darkRail = paints.dark;
  const gold = paints.bronze.clone();
  gold.color.set(alternate?"#a89068":"#85785f");
  gold.roughness=.57;
  const caramel = new T.MeshStandardMaterial({ color:alternate?"#b9a07a":"#ae936e", roughness:.78, metalness:.18 });
  const shade = new T.MeshStandardMaterial({ color:"#5b5d59", roughness:.91 });

  /** Ordinary façade bays have a real stepped sill, recessed back and rails. Apartments provide
   * their own glass/partitions at sample levels; mirror the same open bays on both elevations. */
  function loggia(side: Side,id: number,y: number,lo: number,hi: number,pier: "none"|"slim"|"opaque", deep: boolean) {
    const w=width(lo,hi), u=middle(lo,hi);
    const open = sampleLevel(id) && side.axis==="z" && (lo>=4.95 || hi<=-4.95);
    const edge=side.edge;
    const floorOut = deep?edge-.07:edge-.29;
    // On a visitable floor the side glazing is a shallow outer skin. The deep
    // decorative recess would otherwise overlap the painted wall and floor lamp.
    const apertureBack = sampleLevel(id)&&side.axis==="x" ? edge-.24 : deep?edge-1.56:edge-.78;
    b.lip(ivory,side,u,y-.02,floorOut,w+.16,.217,deep?1.57:.91);
    b.face(recess,side,u,y+.19,edge-.27,w-.03,.20,.29);
    if (open) return;
    // Recess silhouette is visible between glass planes, slabs and side cheeks.
    b.face(recess,side,u,y+1.52,apertureBack-.121,w-.08,2.83,.22);
    b.face(glazing,side,u,y+1.38,apertureBack,w-.40,2.19,.089);
    const bias = id%4===0?-.16:id%4===1?.11:.02;
    const window=residenceWindowLight(towerId,side.axis,side.sign,id,u);
    if(window!=="dark"){
      // Keep mullions, floor/ceiling gaps, and a darker neighboring curtain visible.
      const panelWidth=w*(w>3.4?.38:.29);
      const center=u+(window==="honey"?-.22:.19)*w+bias;
      b.face(window==="honey"?honey:white,side,center,y+1.38,apertureBack+.055,panelWidth,1.91,.014);
    }
    for (const f of [-.30,.01,.30]) {
      b.face(darkRail,side,u+f*w+bias,y+1.38,apertureBack+.048,.050,2.22,.084);
    }
    if ((Math.round(Math.abs(u)*10)+id+(alternate?1:0))%5<2) {
      b.face(lightGlazing,side,u+w*.337,y+1.36,apertureBack+.050,w*.23,2.14,.024);
    }
    const apronWidth = w*(deep?.80:.86)-.13;
    if (deep) {
      b.face(rail,side,u,y+.568,edge+.466,apronWidth,.725,.046);
      b.face(darkRail,side,u,y+.948,edge+.478,apronWidth+.11,.057,.067);
      for (const k of [-.45,0,.45]) b.face(darkRail,side,u+k*apronWidth,y+.557,edge+.478,.036,.777,.068);
    } else {
      b.face(dove,side,u,y+.346,edge-.36,w-.105,.302,.207);
    }
    if (pier!=="none") {
      const panelW = pier==="opaque"?.49:.265;
      const u1=hi-panelW/2;
      b.face(pier==="opaque"?dove:ivory,side,u1,y+1.52,edge-.13,panelW,2.89,deep?1.08:.47);
    }
  }

  function blank(side: Side,y: number,lo: number,hi: number,secondary=false, slot = false) {
    const v=side.edge-.54;
    const tone = Math.abs(middle(lo,hi));
    const panel = secondary?dove:side.axis==="z" && tone<5 && y>8?caramel:stone;
    b.face(panel,side,middle(lo,hi),y+1.48,v,width(lo,hi),2.91,.36);
    if (slot) b.face(glazing,side,middle(lo,hi),y+1.59,v+.20,Math.max(.23,width(lo,hi)*.36),1.54,.085);
  }

  function seam(side: Side,id: number,y: number) {
    // Banded podium is carved into lighter and darker layers; upper floor bands break at the
    // recessed middle core rather than looking like one uninterrupted glass curtain.
    const edge = side.edge-(id<7?.03:.12);
    const sideMax=side.axis==="z"?16:17.5;
    if (id===3||id===6||id===7||id===8) {
      const thick = id===7?.28:id===6?.182:.145;
      b.face(id===6?recess:id===7?ivory:stone,side,0,y+.022,edge,sideMax*2+.05,thick,.57);
    }
    const changeAt = alternate?16:18;
    if (id===changeAt||id===changeAt+1) {
      for (const f of [-1,1]) b.face(id===changeAt?gold:ivory,side,f*(sideMax*.55),y+.018,edge,sideMax*.69,.13,.41);
    }
  }

  // The security gate looks onto the rear and sides of the podium, not the
  // playable shopfronts on +Z. Wrap these ground/mezzanine walls in real static
  // glazing, independently of the near-camera budget for interiors.
  const podiumGlass=glazing.clone();
  podiumGlass.color.set(alternate?"#4d6468":"#526973");
  podiumGlass.roughness=.22;podiumGlass.metalness=.29;
  podiumGlass.envMapIntensity=.86;
  storefrontLight.copy(podiumGlass);storefrontLight.emissive.set("#ffd6a0");storefrontLight.emissiveIntensity=0;
  const podiumBright=podiumGlass.clone();
  podiumBright.color.set(alternate?"#758481":"#71838c");
  function podiumBay(side:Side,lo:number,hi:number,offset:number,sequence:number) {
    const u=middle(lo,hi),w=hi-lo-.16;
    const trim=side.axis==="z"?ivory:stone;
    const defaultGlass=[podiumGlass,podiumGlass,podiumBright,podiumGlass];
    b.face(darkRail,side,u,3.10,offset,w+.065,5.52,.125);
    for(const [y,h] of [[1.87,2.93],[4.89,1.97]]) {
      for(let k=0;k<3;k++) {
        const wing=u+w*((k+.5)/3-.5);
        const featured=sequence%3!==1&&k===1&&y<3;
        b.face(featured?storefrontLight:defaultGlass[(sequence+k+(y>3?1:0))%4],side,wing,y,offset+.071,w/3-.050,h,.036);
      }
    }
    b.face(trim,side,u,.40,offset+.11,w+.14,.39,.20);
    b.face(trim,side,u,3.60,offset+.129,w+.14,.23,.28);
    b.face(trim,side,u,5.94,offset+.12,w+.14,.17,.24);
    if(sequence%3===1) b.face(gold,side,lo+.105,3.11,offset+.138,.094,5.45,.17);
    if(sequence%2===0)b.face(wallSconce,side,lo+.16,2.76,offset+.205,.091,.42,.079);
  }
  for(const side of SIDES) {
    if(side.axis==="z" && side.sign<0) {
      for(let k=0;k<8;k++) podiumBay(side,-15.65+k*3.93,-15.65+(k+1)*3.93,17.525,k);
    } else if(side.axis==="x") {
      for(let k=0;k<8;k++) podiumBay(side,-17.20+k*3.57,-17.20+(k+1)*3.57,16.029,k);
    }
  }

  const deck=(material:T.Material,y:number,depth:number,thickness:number,width=31.8,z=0)=>{
    for (const r of residenceDeckOutsideShaft(0,z,width,depth))
      b.put(material,(r.x0+r.x1)/2,y,(r.z0+r.z1)/2,r.x1-r.x0,thickness,r.z1-r.z0);
  };
  for (let id=2;id<=24;id++) {
    const y=5.14+(id-2)*3.1;
    // Existing lobby is double height; do not sheet over the atrium.
    if (id===2) {
      deck(stone,y-.06,17.5,.232,32,-8.75);
      for(const sign of [-1,1]) b.put(stone,sign*14.02,y-.06,8.75,3.96,.232,17.5);
    } else {
      const depthBits = id<8?35.04:34.86;
      deck(dove,y-.129,depthBits,.208);
    }
    for (const side of SIDES) {
      if (id===2 && side.axis==="z" && side.sign===1) {
        blank(side,y,-15.89,-11.84,true);
        blank(side,y,11.84,15.89,true);
        continue;
      }
      seam(side,id,y);
      const sideEdge=side.axis==="z";
      if (sideEdge) {
        // Twin projecting loggia stacks, divided by a darker core and wide concrete mullions.
        for (const sign of [-1,1]) {
          const reverse = (lo: number, hi: number) => sign>0?[lo,hi] as const:[-hi,-lo] as const;
          const wing=reverse(4.95,15.79);
          if (sampleLevel(id)) {
            loggia(side,id,y,...wing,"none",true);
          } else {
            const first=reverse(4.96,8.35), second=reverse(8.38,13.86), wingEnd=reverse(13.9,15.78);
            loggia(side,id,y,...first,id<8?"opaque":"slim",id>=8&&(id+sign)%4!==0);
            loggia(side,id,y,...second,"slim",true);
            blank(side,y,...wingEnd,id<8,true);
          }
          const inner=reverse(2.35,4.80);
          loggia(side,id,y,...inner,"slim",false);
          const post=reverse(4.79,4.94);
          blank(side,y,...post,true);
        }
        blank(side,y,-2.33,2.33,true);
        b.face(recess,side,0,y+1.57,side.edge-.212,1.96,2.72,.111);
        b.face(lightGlazing,side,0,y+1.62,side.edge-.143,1.02,1.81,.069);
        b.face(darkRail,side,0,y+1.62,side.edge-.106,.066,1.84,.064);
      } else {
        loggia(side,id,y,-16.67,-10.18,"slim",id>=8);
        blank(side,y,-10.18,-6.62,id>=8,true);
        loggia(side,id,y,-6.61,-2.47,"opaque",false);
        blank(side,y,-2.47,2.47,true,false);
        b.face(glazing,side,0,y+1.34,side.edge-.300,1.80,1.48,.107);
        loggia(side,id,y,2.48,6.61,"opaque",false);
        blank(side,y,6.62,10.18,id>=8,true);
        loggia(side,id,y,10.18,16.67,"slim",id>=8);
      }
    }
  }

  for (const side of SIDES) {
    // The uninterrupted verticals sit only on exterior solid panel lines, never across an apartment.
    const edge=side.edge;
    const longLimit=side.axis==="z"?15.68:17.18;
    for (const sign of [-1,1]) {
      b.face(ivory,side,sign*longLimit,41.3,edge-.18,.43,69.48,.56);
      b.face(ivory,side,sign*(longLimit-.52),40.7,edge-.39,.151,68.33,.64);
      if (side.axis==="z") {
        b.face(recess,side,sign*2.29,41.2,edge-.57,.331,68.77,.52);
        b.face(caramel,side,sign*1.92,41.1,edge-.304,.30,67.87,.14);
        b.face(shade,side,sign*3.68,41.1,edge-.63,.42,67.87,.18);
        b.face(ivory,side,sign*4.94,42.15,edge-.31,.281,67.87,.73);
      } else {
        b.face(dove,side,sign*2.52,40.2,edge-.275,.21,68.0,.48);
      }
    }

    // Three folded cap profiles on the long elevations, two on each return. White lacquered
    // noses and an uninterrupted row of gold mullions read clearly against the sky at city LOD.
    // Their upright rails sit beyond the roof walk area; no downstands cut through the pool deck.
    const wings: Array<[lo:number,hi:number,h0:number,h1:number]> = side.axis==="z"
      ? [[-15.65,-6.6,3.42,2.47],[-5.95,5.70,2.28,3.46],[6.36,15.63,2.91,3.32]]
      : [[-17.19,-9.36,2.74,3.30],[8.82,17.16,3.32,2.38]];
    for (let j=0;j<wings.length;j++) {
      const [lo,hi,base0,base1] = wings[j];
      const nudge = alternate?(j===1?.18:-.12):0;
      const h0=base0+nudge, h1=base1+nudge;
      const y0=76.44;
      const skin=edge-.081;
      const slabV=edge-.78;
      const screenY = y0+.38;
      const gap = .095;
      const u=middle(lo,hi), w=hi-lo;
      b.face(dove,side,u,y0+.19,skin,w,.29,.336);
      b.slope(shade,side,lo-.095,hi+.096,y0+h0-.195,y0+h1-.195,slabV-.11,.135,2.26);
      b.slope(ivory,side,lo-.24,hi+.27,y0+h0,y0+h1,slabV,.207,2.35);
      b.slope(caramel,side,lo+.03,hi-.03,y0+h0-.44,y0+h1-.44,skin-.206,.089,.123);
      for(let k=0;k<Math.round(w/.46);k++) {
        const f=(k+.5)/Math.round(w/.46);
        const h=h0+(h1-h0)*f-.34;
        const color=k%5===0?gold:caramel;
        b.face(color,side,lo+f*w,screenY+(h-.38)/2,skin+.023,gap,h-.38,.256);
      }
      for(const [uu,h] of [[lo+.10,h0],[hi-.08,h1]]) {
        b.face(ivory,side,uu,y0+h/2,skin-.045,.21,h-.035,.394);
      }
    }
  }
  b.flush(parent,software);
  return night=>{
    const level=T.MathUtils.smoothstep(night,.16,.79);
    time.value=level;
    honey.emissiveIntensity=level*.91;white.emissiveIntensity=level*.52;
    storefrontLight.emissiveIntensity=level*.61;wallSconce.emissiveIntensity=level*1.65;
  };
}
