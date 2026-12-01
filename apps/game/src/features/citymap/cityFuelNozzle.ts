import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const FUEL_DISPENSER_WIDTH = 1.11;
export const ACTIVE_FUEL_PUMP = { x:3.72, z:.07, side:-1 } as const;
export type FuelSocketSide = -1 | 1;
type Parts = Record<"red" | "steel" | "black", T.BufferGeometry>;
const v = (x:number,y:number,z=0)=>new T.Vector3(x,y,z);
const tip = v(-.225,.122);
const spigot = v(.218,-.130);
const hoseDirection = v(.60,-.80).normalize();

export function isActivePumpSocket(x:number,z:number,side:FuelSocketSide) {
  return x === ACTIVE_FUEL_PUMP.x && Math.abs(z-ACTIVE_FUEL_PUMP.z) < 1e-5 && side === ACTIVE_FUEL_PUMP.side;
}

function flat(geometry:T.BufferGeometry) {
  if (!geometry.index) return geometry;
  const result=geometry.toNonIndexed();
  geometry.dispose();
  return result;
}

function shape(points: readonly (readonly [number,number])[], hole?: readonly (readonly [number,number])[]) {
  const path=(raw:typeof points,result:T.Path)=>{
    result.moveTo(...raw[0]);
    raw.slice(1).forEach(([x,y])=>result.lineTo(x,y));
    result.closePath();
  };
  const outline=new T.Shape();
  path(points,outline);
  if(hole) {
    const cut=new T.Path();
    path(hole,cut);
    outline.holes.push(cut);
  }
  return outline;
}

function extrusion(outline:T.Shape,depth:number,bevel:number) {
  return new T.ExtrudeGeometry(outline,{ depth, bevelEnabled:true, bevelSegments:2, steps:1, bevelSize:bevel, bevelThickness:bevel })
    .translate(0,0,-depth/2);
}

function tube(points:T.Vector3[],r:number,steps=14) {
  return new T.TubeGeometry(new T.CatmullRomCurve3(points,false,"centripetal"),steps,r,8,false);
}

function fitting(a:T.Vector3,b:T.Vector3,r:number,rEnd=r) {
  const diff=b.clone().sub(a);
  const rotation=new T.Quaternion().setFromUnitVectors(v(0,1),diff.clone().normalize());
  return new T.CylinderGeometry(rEnd,r,diff.length(),10)
    .applyQuaternion(rotation).translate((a.x+b.x)*.5,(a.y+b.y)*.5,(a.z+b.z)*.5);
}

function merge(parts:T.BufferGeometry[]) {
  const flatParts=parts.map(flat);
  const geometry=mergeGeometries(flatParts)!;
  flatParts.forEach(p=>p.dispose());
  return geometry;
}

/** The shaped shell, chrome spout and dark trigger share three small geometry batches per pump island. */
export function makeFuelPistol():Parts {
  const casing=extrusion(shape([
    [-.009,.068],[.020,.101],[.085,.103],[.120,.077],[.131,.015],
    [.099,-.023],[.049,-.027],[.010,-.003],
  ]),.052,.012);
  const grip=extrusion(shape([
    [.107,.056],[.137,.040],[.216,-.104],[.206,-.125],[.174,-.122],[.095,-.006],
  ]),.044,.01);
  const guard=extrusion(shape([
    [.026,-.018],[.050,-.073],[.120,-.139],[.175,-.157],[.214,-.136],
    [.216,-.106],[.184,-.109],[.162,-.133],[.123,-.119],[.064,-.062],[.055,-.018],
  ]),.035,.006);
  const trigger=tube([v(.081,-.030),v(.097,-.057),v(.086,-.080),v(.080,-.091)],.008,8);
  // The first 8 cm are straight, so the pipe crosses the filler ring before it curves.
  const bendStart=v(-.143,.122);
  const spout=new T.CurvePath<T.Vector3>();
  spout.add(new T.LineCurve3(tip,bendStart));
  spout.add(new T.CubicBezierCurve3(bendStart,v(-.095,.122),v(-.055,.071),v(.010,.065)));
  const bend=new T.TubeGeometry(spout,20,.013,8,false);
  const silver=merge([
    bend,fitting(v(-.027,.071),v(.011,.063),.022,.023),
    fitting(v(.190,-.098),spigot,.023,.026),
    fitting(spigot,spigot.clone().addScaledVector(hoseDirection,.009),.023,.023),
  ]);
  return {red:merge([casing,grip]),steel:silver,black:merge([guard,trigger])};
}

export function fuelPumpOutlet(x:number,z:number,side:FuelSocketSide) {
  return v(x+side*.544,1.421,z+.092);
}

export function fuelPistolPose(target:T.Vector3,yaw:number,pitch:number) {
  const q=new T.Quaternion().setFromEuler(new T.Euler(0,yaw,pitch,"YXZ"));
  const center=target.clone().sub(tip.clone().applyQuaternion(q));
  return fuelPoseFromTransform(center,q);
}

export function fuelPoseFromTransform(center:T.Vector3,q:T.Quaternion) {
  const matrix=new T.Matrix4().compose(center,q,v(1,1,1));
  const hoseEnd=spigot.clone().applyMatrix4(matrix);
  return { matrix, tip:tip.clone().applyMatrix4(matrix), hoseEnd, hoseTail:hoseDirection.clone().applyQuaternion(q),
    grip:v(.155,-.050).applyMatrix4(matrix) };
}

export function stowedFuelPistol(x:number,z:number,side:FuelSocketSide) {
  const socket=v(x+side*.539,1.335,z-.115);
  return fuelPistolPose(socket,side>0?0:Math.PI,-.93);
}

export function fuelHosePath(outlet:T.Vector3, nozzle: ReturnType<typeof fuelPistolPose>, normal:T.Vector3, active:boolean) {
  const nearPump=outlet.clone().addScaledVector(normal,active?.09:.07);
  nearPump.y-=active?.13:.095;
  const last=nozzle.hoseEnd.clone().addScaledVector(nozzle.hoseTail,active?.19:.13);
  const loop=nearPump.clone().lerp(last,.57);
  loop.y=active?.37:.48;
  if(!active) loop.z+=.07;
  const shoulder=nearPump.clone().lerp(loop,.46);
  shoulder.y=Math.max(loop.y+.065,active?.58:.67);
  return [outlet.clone(),nearPump,shoulder,loop,last,nozzle.hoseEnd.clone()];
}

export function makeFuelHose(path:T.Vector3[],low:boolean) {
  return tube(path,.021,low?18:26);
}

/** The PCX filler points straight up. Give its hose a continuous hanging arc
 * with a short, tangent-matched lead-in at the grip instead of a reversing knot. */
export function pcxFuelHoseCurve(outlet:T.Vector3, nozzle: ReturnType<typeof fuelPistolPose>, activeWeight:number) {
  const end=nozzle.hoseEnd;
  const weight=T.MathUtils.clamp(activeWeight,0,1);
  const span=end.clone().sub(outlet).setY(0);
  const across=span.clone().normalize();
  const low=outlet.clone().lerp(end,.39+.04*(1-weight));
  low.y=.48+.12*weight;
  const joinHandle=Math.min(.26,span.length()*.19);
  const relax=Math.min(.20,Math.max(.11,span.length()*.18));
  const socketLead=end.clone().addScaledVector(nozzle.hoseTail,relax);
  const entry=outlet.clone().add(v(.085,-.27));
  const curve=new T.CurvePath<T.Vector3>();
  curve.add(new T.CubicBezierCurve3(outlet,entry,low.clone().addScaledVector(across,-joinHandle),low));
  curve.add(new T.CubicBezierCurve3(low,low.clone().addScaledVector(across,joinHandle),socketLead,end));
  return curve;
}

export function makePcxFuelHose(outlet:T.Vector3, nozzle: ReturnType<typeof fuelPistolPose>, activeWeight:number, low:boolean) {
  return new T.TubeGeometry(pcxFuelHoseCurve(outlet,nozzle,activeWeight),low?24:36,.021,8,false);
}

/** Keep the hose's GPU buffers and indices alive as the nozzle moves. */
export function refitFuelHose(geometry:T.TubeGeometry, path:T.Curve<T.Vector3>) {
  const { tubularSegments:steps, radialSegments:ring, radius }=geometry.parameters;
  const { normals, binormals }=path.computeFrenetFrames(steps,false);
  const positions=geometry.getAttribute("position") as T.BufferAttribute;
  const surface=geometry.getAttribute("normal") as T.BufferAttribute;
  if(positions.usage!==T.DynamicDrawUsage) {
    positions.setUsage(T.DynamicDrawUsage);
    surface.setUsage(T.DynamicDrawUsage);
  }
  const sample=new T.Vector3(), normal=new T.Vector3();
  let index=0;
  for(let i=0;i<=steps;i++){
    const center=path.getPointAt(i/steps,sample);
    for(let j=0;j<=ring;j++){
      const angle=j/ring*2*Math.PI;
      normal.copy(normals[i]).multiplyScalar(-Math.cos(angle)).addScaledVector(binormals[i],Math.sin(angle)).normalize();
      surface.setXYZ(index,normal.x,normal.y,normal.z);
      positions.setXYZ(index++,center.x+radius*normal.x,center.y+radius*normal.y,center.z+radius*normal.z);
    }
  }
  positions.needsUpdate=surface.needsUpdate=true;
  geometry.computeBoundingSphere();
}

/** Find the installed car's actual wall (or skip, never render a free-floating gun). */
export function findFuelFiller(car:T.Object3D, localFrame:T.Object3D, y:number,z:number) {
  localFrame.updateWorldMatrix(true,true);
  const origin=localFrame.localToWorld(v(3.06,y,z));
  const direction=v(-1,0).transformDirection(localFrame.matrixWorld);
  const ray=new T.Raycaster(origin,direction,0,1.45);
  for(const hit of ray.intersectObject(car,true)) {
    if (!(hit.object instanceof T.Mesh) || !hit.face || hit.faceIndex == null) continue;
    const material=Array.isArray(hit.object.material)?hit.object.material[hit.face.materialIndex]:hit.object.material;
    if (/glass|wheel|tire|shadow|alpha|invisible|plastic/i.test(hit.object.name+" "+material?.name)) continue;
    const toLocal=localFrame.matrixWorld.clone().invert().multiply(hit.object.matrixWorld);
    const normal=hit.face.normal.clone().applyNormalMatrix(new T.Matrix3().getNormalMatrix(toLocal));
    if(normal.x<0)normal.negate();
    if(normal.x<.74)continue;
    return { contact:localFrame.worldToLocal(hit.point.clone()),normal, mesh:hit.object, faceIndex:hit.faceIndex };
  }
  return null;
}

/** Open the fuel flap already modeled in the Corolla asset, preserving its color and exact outline. */
export function openFuelFlap(filler:NonNullable<ReturnType<typeof findFuelFiller>>, localFrame:T.Object3D, pocketMaterial:T.Material) {
  const {mesh,faceIndex,normal} = filler;
  const base = mesh.geometry;
  const index = base.index, position = base.attributes.position;
  if (!index || !position) return null;
  const triangleCount = index.count/3;
  const weld = (vertex:number) =>
    `${Math.round(position.getX(vertex)*1e5)}:${Math.round(position.getY(vertex)*1e5)}:${Math.round(position.getZ(vertex)*1e5)}`;
  const adjacent = new Map<string,number[]>();
  for(let i=0;i<index.count;i++) {
    const k=weld(index.getX(i));
    const connected=adjacent.get(k)??[];
    connected.push(Math.floor(i/3)); adjacent.set(k,connected);
  }
  const queue=[faceIndex], visited=new Set(queue);
  for (const face of queue) for(let i=0;i<3;i++) for(const near of adjacent.get(weld(index.getX(face*3+i)))??[]) {
    if (visited.has(near)) continue;
    // A different LOD may merge the flap into the main body. Never split an entire shell.
    if(visited.size>=48)return null;
    visited.add(near);queue.push(near);
  }
  const doorIndices:number[]=[], rest:number[]=[];
  for(let face=0;face<triangleCount;face++) {
    const triangles=visited.has(face)?doorIndices:rest;
    for(let i=0;i<3;i++) triangles.push(index.getX(face*3+i));
  }
  if (doorIndices.length<6 || !rest.length) return null;
  const selected=base.clone().setIndex(doorIndices);
  const toFrame=localFrame.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
  const flap=selected.toNonIndexed().applyMatrix4(toFrame);
  selected.dispose();
  flap.computeBoundingBox();
  const size=flap.boundingBox!.getSize(v(0,0));
  if (size.x>.13 || size.y<.09 || size.y>.20 || size.z<.10 || size.z>.23) { flap.dispose(); return null; }
  const box=flap.boundingBox!, center=box.getCenter(v(0,0));
  const hinge=v(center.x,center.y,box.min.z+.004);
  const replacement=base.clone().setIndex(rest);
  mesh.geometry=replacement;
  let shared=false;
  localFrame.traverse(node=>{ if(node instanceof T.Mesh && node.geometry===base)shared=true; });
  if(!shared)base.dispose();

  const pocketGeo=flap.clone().translate(normal.x*.002,normal.y*.002,normal.z*.002);
  const pocket=new T.Mesh(pocketGeo,pocketMaterial);
  pocket.name="pechonimex-open-fuel-pocket";
  const eachSide=(source:T.Material)=>{
    const material=source.clone();
    material.side=T.DoubleSide;
    return material;
  };
  const door=new T.Mesh(flap.translate(-hinge.x,-hinge.y,-hinge.z),
    Array.isArray(mesh.material)?mesh.material.map(eachSide):eachSide(mesh.material));
  door.name="pechonimex-open-original-fuel-door";
  door.position.copy(hinge);
  door.rotation.y=1.44;
  door.userData.sourceTriangles=doorIndices.length/3;
  return {door,pocket};
}

export function activeFuelPistol(filler: NonNullable<ReturnType<typeof findFuelFiller>>) {
  // The local +X axis follows the straight spout, pointing back out of the filler.
  // Match the full (sloped) tank normal so the spout clears the ring before it bends.
  const x=filler.normal.clone().normalize();
  const z=x.clone().cross(T.Object3D.DEFAULT_UP).normalize();
  const y=z.clone().cross(x).normalize();
  const q=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z));
  const target=filler.contact.clone().addScaledVector(x,-.055);
  return fuelPoseFromTransform(target.sub(tip.clone().applyQuaternion(q)),q);
}

export function fuelFillerParts(contact:T.Vector3,normal:T.Vector3) {
  const rotation=new T.Quaternion().setFromUnitVectors(v(0,0,1),normal);
  const center=contact.clone().addScaledVector(normal,.006);
  const seat=new T.CircleGeometry(.035,16).applyQuaternion(rotation).translate(center.x,center.y,center.z);
  const rim=new T.TorusGeometry(.034,.004,6,18).applyQuaternion(rotation).translate(center.x,center.y,center.z);
  return {seat,rim};
}
