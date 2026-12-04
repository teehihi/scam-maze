import type { City, CityRect, CityStreet } from "./cityGen";
import { CITY_STREET_SURFACE_CAP_M, sidewalkWidthOf } from "./roadSpec";

export const THI_NGHE_BRIDGE_ID = "st-x-560";
const THI_NGHE_CANAL_ID = "thi-nghe";
export const THI_NGHE_DECK = { x0:547.8, x1:572.2, z0:-313.6, z1:-286.4 } as const;
export const THI_NGHE_MEDIAN = { x0:559.68, x1:560.32, z0:THI_NGHE_DECK.z0, z1:THI_NGHE_DECK.z1 } as const;
const ABUTMENT_M = 1.6;
const EPS = .001;

type BridgeInput = Pick<City,"streets"|"water"|"decks">;
const same=(a: number,b: number)=>Math.abs(a-b)<EPS;
const equal=(a:CityRect,b:CityRect)=>
  same(a.x0,b.x0)&&same(a.x1,b.x1)&&same(a.z0,b.z0)&&same(a.z1,b.z1);
const overlaps = (a:CityRect,b:CityRect) =>
  Math.min(a.x1,b.x1)-Math.max(a.x0,b.x0)>EPS && Math.min(a.z1,b.z1)-Math.max(a.z0,b.z0)>EPS;

/** Do not put a fixed median on other bridges or where a future route crosses the deck. */
export function planThiNgheBridgeMedian(city:Pick<City,"streets"|"decks">) {
  const bridge=city.streets.find(street=>street.id===THI_NGHE_BRIDGE_ID);
  if(bridge?.klass!=="bridge" || !same(bridge.widthM,21.2) || bridge.points.length!==2 ||
      !bridge.points.every(([x])=>same(x,560)) ||
      !city.decks.some(deck=>equal(deck,THI_NGHE_DECK)))return;
  const [[,a],[,b]]=bridge.points;
  if(Math.min(a,b)>THI_NGHE_DECK.z0 || Math.max(a,b)<THI_NGHE_DECK.z1)return;
  const approach={...THI_NGHE_MEDIAN,x0:550,x1:570,z0:-317,z1:-283};
  const crosses=city.streets.some(street=>street!==bridge &&
    street.points.slice(1).some(([x,z],i)=>{
      const [ax,az]=street.points[i];
      return overlaps(approach,{x0:Math.min(x,ax)-.01,x1:Math.max(x,ax)+.01,
        z0:Math.min(z,az)-.01,z1:Math.max(z,az)+.01});
    }));
  if(!crosses)return THI_NGHE_MEDIAN;
}

/**
 * This street includes a long dry approach, but only its actual canal crossing
 * needs a deck. Keep that deck as wide as the rendered sidewalk-to-sidewalk span.
 * Deliberately don't connect the northern service end through existing lots.
 */
export function planThiNgheBridgeCleanup(city:BridgeInput,blockers:readonly CityRect[],
  hasFixture?:(rect:CityRect)=>boolean) {
  const bridge=city.streets.find(s=>s.id===THI_NGHE_BRIDGE_ID);
  const canal=city.water.find(w=>w.id===THI_NGHE_CANAL_ID);
  if(!bridge || !canal || bridge.klass!=="bridge" || bridge.points.length!==2) return;
  const [[x,north],[endX,south]]=bridge.points;
  if(!same(endX,x) || north>=canal.z0-2*ABUTMENT_M || south<=canal.z1+ABUTMENT_M) return;
  const half=bridge.widthM/2, walk=sidewalkWidthOf(bridge);
  const legacy={x0:x-half,x1:x+half,z0:north-half,z1:south+half};
  const deckIndex=city.decks.findIndex(rect=>equal(rect,legacy));
  if(deckIndex<0)return;
  // The boat channel's world rectangle is wider than the bridge; require both
  // sidewalks above the same continuous surveyed water body and dry abutments.
  const deck={x0:x-half-walk,x1:x+half+walk,z0:canal.z0-ABUTMENT_M,z1:canal.z1+ABUTMENT_M};
  if (deck.x0<canal.x0 || deck.x1>canal.x1 || blockers.some(r=>overlaps(r,deck)) ||
      city.water.some(w=>w!==canal&&overlaps(w,deck))) return;
  const cap={x0:deck.x0,x1:deck.x1,z0:north-walk,z1:north-CITY_STREET_SURFACE_CAP_M};
  // Fail safely for a future changed district. The deck correction still works
  // if a new road or building makes this no longer a deliberate north dead end.
  const clearCap=![...blockers,...city.water].some(r=>overlaps(r,cap)) && !hasFixture?.(cap);
  const hasContinuation=city.streets.some(s=>s!==bridge && s.points.slice(1).some(([bx,bz],i)=>{
    const [ax,az]=s.points[i], dx=bx-ax, dz=bz-az;
    const at=Math.max(0,Math.min(1,((x-ax)*dx+(north-az)*dz)/(dx*dx+dz*dz||1)));
    return Math.hypot(x-ax-dx*at,north-az-dz*at)<.8;
  }));
  const updated:CityStreet=clearCap&&!hasContinuation
    ? {...bridge,pavedTermini:[...new Set([...(bridge.pavedTermini??[]),"start" as const])]}
    : bridge;
  return {
    streets:city.streets.map(street=>street===bridge?updated:street),
    decks:city.decks.map((rect,index)=>index===deckIndex?deck:rect),
  };
}
