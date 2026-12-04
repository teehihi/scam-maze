/** Surveyed Lý Thái Tổ pedestrian crossing between 3/2 and the Chợ Lớn stop. */
export const LTT_MIDBLOCK = {
  z:-96, halfWidth:1.7, paintHalfWidth:1.39, stopM:4.6, rampDepth:1.65, rampWing:.78,
} as const;

type CurbRamp = {halfWidth:number; rampDepth:number; rampWing:number};
type RampPoint = readonly [inset:number, lateral:number];

/** One topology for both a street-side ramp and an east junction landing. */
export function curbRampTriangles({halfWidth:w,rampDepth:d,rampWing:wing}:CurbRamp): readonly (readonly [RampPoint,RampPoint,RampPoint])[] {
  const lo=-w, hi=w, farLo=lo-wing, farHi=hi+wing;
  return [
    [[0,lo],[d,lo],[0,farLo]], [[d,lo],[d,farLo],[0,farLo]],
    [[0,lo],[d,lo],[d,hi]], [[0,lo],[d,hi],[0,hi]],
    [[0,hi],[d,hi],[0,farHi]], [[d,hi],[d,farHi],[0,farHi]],
  ];
}

function curbHeightFraction(inset:number,lateral:number,ramp:CurbRamp) {
  if(inset<0||inset>ramp.rampDepth||Math.abs(lateral)>ramp.halfWidth+ramp.rampWing+1e-9)return;
  return Math.min(1,inset/ramp.rampDepth +
    Math.max(0,Math.abs(lateral)-ramp.halfWidth)/ramp.rampWing);
}

// The actual existing T-junction zebra centers and native boulevard plane dimensions.
export const LTT_EAST_ZEBRAS = [
  {id:'3-2',z:-76,endX:128}, {id:'dien-bien-phu',z:-147,endX:132},
] as const;
export const LTT_EAST_LANDING = {
  x:5.6, halfWidth:.4, rampDepth:1.65, rampWing:.2,
  roadHalfWidth:6, stripeHalfWidth:1.6, stripeSpacing:1.05, stripeDepth:.48,
} as const;
export const LTT_EAST_RAMP_HALF = LTT_EAST_LANDING.halfWidth + LTT_EAST_LANDING.rampWing;

/** Feet match the authored road planes and lowered landings instead of the
 * legacy all-positive-x sidewalk fallback. Existing structure floors win. */
export function lttEastJunctionHeightFraction(x:number,z:number):number|undefined {
  if(x<0)return;
  for(const junction of LTT_EAST_ZEBRAS){
    const along=Math.abs(z-junction.z);
    if(along<LTT_EAST_LANDING.roadHalfWidth && x<=junction.endX)return 0;
    if(along>=LTT_EAST_LANDING.roadHalfWidth){
      const fraction=curbHeightFraction(along-LTT_EAST_LANDING.roadHalfWidth,x-LTT_EAST_LANDING.x,LTT_EAST_LANDING);
      if(fraction!==undefined)return fraction;
    }
  }
}

export const LTT_MIDBLOCK_RAMP_HALF = LTT_MIDBLOCK.halfWidth + LTT_MIDBLOCK.rampWing;

/** The fraction of full curb height. The two wing triangles use this same
 * piecewise height profile, so movement and the actual pavement agree. */
export function lttMidblockHeightFraction(x:number,z:number,roadWidth:number):number|undefined {
  const inset = x>=0 ? x : x<=-roadWidth ? -roadWidth-x : -1;
  return curbHeightFraction(inset,z-LTT_MIDBLOCK.z,LTT_MIDBLOCK);
}

/** A generated tree pit cannot occupy the lowered pedestrian landing. */
export function lttMidblockTreeX(x:number,z:number,roadWidth:number):number {
  if(x>=-roadWidth || x<-roadWidth-LTT_MIDBLOCK.rampDepth-.65 ||
      Math.abs(z-LTT_MIDBLOCK.z)>LTT_MIDBLOCK_RAMP_HALF+.65)return x;
  return -roadWidth-LTT_MIDBLOCK.rampDepth-.90;
}
