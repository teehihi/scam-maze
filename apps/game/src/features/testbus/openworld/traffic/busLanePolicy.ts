import type { RoadEdge } from "./types";

export type BusLaneManeuver = "cruise" | "dock" | "merge" | "stand";
export interface BusLaneIntent { lat: number; maneuver: BusLaneManeuver }
export const BUS_LANE_HALF_WIDTH_M=1.32;
export const BUS_LANE_HALF_LENGTH_M=5.55;

export function busLaneLayout(edge: RoadEdge, halfWidth: number, curbInset=.85, fixedStopLat?:number) {
  const room=Math.max(0,edge.width/2-halfWidth-.12);
  const fit=(lat:number)=>Math.max(-room,Math.min(room,lat));
  let inner=0,outer=0;
  const lanes=edge.carLaneOffsets;
  if(lanes.length){
    inner=lanes[0];outer=lanes[0];
    for(const lane of lanes){
      inner=Math.min(inner,lane);outer=Math.max(outer,lane);
    }
  }
  const cruise=fit(inner);
  const curb=lanes.length>1 ? fit(fixedStopLat??(outer+curbInset)) : cruise;
  return {cruise,curb,multiple:lanes.length>1&&curb-cruise>.15,room};
}
