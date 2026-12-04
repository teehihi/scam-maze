import type { City, CityProp, CityRect, CityStreet } from "./cityGen";

export const NGUYEN_HUE_NORTH_WALK="foot-nguyen-hue-hem-216";
export const NGUYEN_HUE_SOUTH_WALK="foot-nguyen-hue-hem-385";
export const THI_NGHE_WEST_WALK="foot-thi-nghe-hem-415";
const WIDTH=2.1;
const MARGIN=.08;
const overlap=(a:CityRect,b:CityRect)=>
  Math.min(a.x1,b.x1)-Math.max(a.x0,b.x0)>1e-5 &&
  Math.min(a.z1,b.z1)-Math.max(a.z0,b.z0)>1e-5;
const near=(a:number,b:number)=>Math.abs(a-b)<.01;
const range=(a:number,b:number,p:number)=>p>Math.min(a,b)+1 && p<Math.max(a,b)-1;
type Input=Pick<City,"streets"|"buildings"|"water"|"pois"|"props"> & {
  protectedBounds:readonly CityRect[];
  propBounds:(p:CityProp)=>CityRect;
};

const rect=([ax,az]:readonly [number,number],[bx,bz]:readonly [number,number],margin:number):CityRect=>
  ({x0:Math.min(ax,bx)-margin,x1:Math.max(ax,bx)+margin,z0:Math.min(az,bz)-margin,z1:Math.max(az,bz)+margin});

/** Surveyed public passages. A later occupied lot cancels only that passage rather than
 * bulldozing a venue or pretending that movement crosses the obstruction. */
export function planShortPedestrianLinks({streets,buildings,water,pois,props,protectedBounds,propBounds}:Input) {
  const lookup=(id:string)=>streets.find(s=>s.id===id);
  const nh=lookup("st-x-452"), alleyN=lookup("hem-v-474--184-43"), alleyS=lookup("hem-v-458-22-44");
  const collector=lookup("st-z--279-thi-nghe-south"), alleyW=lookup("hem-v-210--210-35");
  const venuePoints=pois.filter(p=>p.tier==="venue");
  const candidates:CityStreet[]=[];
  const accept=(id:string,name:string,points:CityStreet["points"],pedestrianShoulder?:CityStreet["pedestrianShoulder"])=>{
    if(lookup(id))return;
    const reserve=points.slice(1).map((p,i)=>rect(points[i],p,WIDTH/2+MARGIN));
    const hits=(b:CityRect)=>reserve.some(r=>overlap(b,r));
    if([...buildings,...water,...protectedBounds].some(hits) ||
       venuePoints.some(p=>hits({x0:p.x-.35,x1:p.x+.35,z0:p.z-.35,z1:p.z+.35})))return;
    candidates.push({id,name,points,widthM:WIDTH,klass:"alley",pedestrianOnly:true,...(pedestrianShoulder?{pedestrianShoulder}:{})});
  };
  if(nh?.points.length===2 && nh.points.every(p=>near(p[0],452)) &&
     near(nh.points[0][1],-140) && near(nh.points[1][1],60)){
    if(alleyN?.klass==="alley" && alleyN.points.length===2 && near(alleyN.points[0][0],473.8) &&
       near(alleyN.points[0][0],alleyN.points[1][0]) && range(alleyN.points[0][1],alleyN.points[1][1],-139.5) &&
       nh.widthM/2>7.8+WIDTH/2){
      // At its northern end the east shoulder is paved; the matching centreline apron
      // would overlap the reserved inner court (its runtime east edge is x≈458.17).
      accept(NGUYEN_HUE_NORTH_WALK,"Lối bộ Nguyễn Huệ – Hẻm 216",
        [[459.8,-139.5],[alleyN.points[0][0],-139.5]],{streetId:nh.id,end:"start"});
    }
    if(alleyS?.klass==="alley" && alleyS.points.length===2 && near(alleyS.points[0][0],458.226) &&
       near(alleyS.points[0][0],alleyS.points[1][0]) && range(alleyS.points[0][1],alleyS.points[1][1],60)){
      accept(NGUYEN_HUE_SOUTH_WALK,"Lối bộ Nguyễn Huệ – Hẻm 385",[nh.points[1],[alleyS.points[0][0],60]]);
    }
  }
  if(collector?.klass==="street" && collector.points.length===2 && near(collector.points[0][0],266.69) &&
     collector.points.every(p=>near(p[1],-279)) && alleyW?.klass==="alley" && alleyW.points.length===2 &&
     near(alleyW.points[0][0],209.973) && near(alleyW.points[0][1],-275)){
    const [x]=alleyW.points[0];
    accept(THI_NGHE_WEST_WALK,"Lối bộ bờ nam Thị Nghè – Hẻm 415",[alleyW.points[0],[x,-279],collector.points[0]]);
  }
  if(!candidates.length)return;
  const reserves=candidates.flatMap(s=>s.points.slice(1).map((p,i)=>rect(s.points[i],p,s.widthM/2)));
  return {
    streets:[...streets,...candidates],
    props:props.filter(p=>{
      if(!reserves.some(r=>p.x>=r.x0-2&&p.x<=r.x1+2&&p.z>=r.z0-2&&p.z<=r.z1+2))return true;
      const footprint=propBounds(p);
      return !reserves.some(r=>overlap(footprint,r));
    }),
  };
}
