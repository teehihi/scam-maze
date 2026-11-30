import * as T from "three";

const PIVOT = new T.Vector3(0,.587,.102);
const GRIP = new T.Vector3(.108,.767,-.527);
const FILL = new T.Vector3(-.055,.684,-.326);
const OPEN_ANGLE = 1.15;

type VisionFuelSeat = {
  /** Chassis-local landmark on the side of the moving saddle; updated by setOpen. */
  grip: T.Vector3;
  /** Chassis-local nozzle target inside the exposed bin; no filler hardware is added. */
  fill: T.Vector3;
  setOpen(fraction: number): void;
};

/** Extract the original upholstered shell at the station. The source mesh is atlas-batched,
 * but the saddle is a distinct connected component once coincident UV/normal seams are welded.
 * Keep the factory seat material, black bin, rear grab rail and all wheels unchanged. */
export function mountVisionFuelSeat(scene:T.Object3D, chassis:T.Object3D):VisionFuelSeat|null {
  const body=scene.getObjectByName("Body_draw");
  if(!(body instanceof T.Mesh)||!body.parent)return null;
  const host=body.parent;
  const geometry: T.BufferGeometry=body.geometry;
  const index=geometry.getIndex(),position=geometry.getAttribute("position");
  if(!index||!position||index.count%3!==0||Array.isArray(body.material))return null;

  // Work in the contributor's source frame rather than in the scaled/positioned station bay.
  scene.updateWorldMatrix(true,true);
  const toSource=scene.matrixWorld.clone().invert().multiply(body.matrixWorld);
  const points=Array.from({length:position.count},(_,i)=>new T.Vector3().fromBufferAttribute(position,i).applyMatrix4(toSource));
  const positionKeys=points.map(p=>`${Math.round(p.x*1e4)}:${Math.round(p.y*1e4)}:${Math.round(p.z*1e4)}`);
  const n=index.count/3, parents=Int32Array.from({length:n},(_,i)=>i);
  const root=(start:number)=>{
    let i=start;
    while(parents[i]!==i){parents[i]=parents[parents[i]];i=parents[i];}
    return i;
  };
  const owners=new Map<string,number>();
  let seed=-1,highest=.71;
  for(let i=0;i<n;i++){
    for(let j=0;j<3;j++){
      const vertex=index.getX(3*i+j),key=positionKeys[vertex],point=points[vertex];
      const previous=owners.get(key);
      if(previous===undefined)owners.set(key,i);
      else parents[root(previous)]=root(i);
      if(Math.abs(point.x)<.08&&point.z>-.34&&point.z<-.24&&point.y>highest){
        highest=point.y;seed=i;
      }
    }
  }
  if(seed<0)return null;

  const target=root(seed), saddleIndices:number[]=[], bodyIndices:number[]=[];
  const box=new T.Box3();
  for(let i=0;i<n;i++){
    const isSaddle=root(i)===target, list=isSaddle?saddleIndices:bodyIndices;
    for(let j=0;j<3;j++){
      const vertex=index.getX(3*i+j);
      list.push(vertex);
      if(isSaddle)box.expandByPoint(points[vertex]);
    }
  }
  // A newly fused or different asset must remain intact instead of opening part of its body.
  if(saddleIndices.length<1200||saddleIndices.length>1800||
      box.min.x<-.17||box.max.x>.17||box.min.y<.53||box.max.y>.82||
      box.min.z<-.63||box.max.z>.15)return null;

  const selected=new T.BufferGeometry();
  for(const [name,attribute] of Object.entries(geometry.attributes))selected.setAttribute(name,attribute);
  selected.setIndex(saddleIndices);
  const saddleGeometry=selected.toNonIndexed();
  const saddle=new T.Mesh(saddleGeometry,body.material);
  const replacement=geometry.clone().setIndex(bodyIndices);
  body.geometry=replacement;
  let stillUsed=false;
  scene.traverse(object=>{if(object instanceof T.Mesh&&object.geometry===geometry)stillUsed=true;});
  if(!stillUsed)geometry.dispose();
  saddle.name="pechonimex-vision-open-saddle";
  saddle.castShadow=body.castShadow;
  saddle.receiveShadow=body.receiveShadow;
  saddle.position.copy(body.position);
  saddle.quaternion.copy(body.quaternion);
  saddle.scale.copy(body.scale);

  const sourceToHost=host.matrixWorld.clone().invert().multiply(scene.matrixWorld);
  const hinge=new T.Group();
  hinge.name="pechonimex-vision-saddle-hinge";
  hinge.position.copy(PIVOT).applyMatrix4(sourceToHost);
  saddle.position.sub(hinge.position);
  host.add(hinge);
  hinge.add(saddle);

  const gripOffset=GRIP.clone().applyMatrix4(sourceToHost).sub(hinge.position);
  const hostToChassis=chassis.matrixWorld.clone().invert().multiply(host.matrixWorld);
  const grip=new T.Vector3();
  const fill=FILL.clone().applyMatrix4(sourceToHost).applyMatrix4(hostToChassis);
  function setOpen(fraction:number){
    const f=T.MathUtils.clamp(fraction,0,1);
    hinge.rotation.x=OPEN_ANGLE*f;
    grip.copy(gripOffset).applyQuaternion(hinge.quaternion).add(hinge.position).applyMatrix4(hostToChassis);
    hinge.userData.openFraction=f;
  }
  setOpen(0);
  return {grip,fill,setOpen};
}
