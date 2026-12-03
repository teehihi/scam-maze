import type { SaigonRoadGraph } from "../../testbus/openworld/traffic/roadGraph";
import { PETROLIMEX_LOT } from "../../citymap/cityAuthoredSiteBounds";
import type { RoadEdge } from "../../testbus/openworld/traffic/types";

export type NavPoint = { x: number; z: number };
export type NavigationMode = "walk" | "vehicle";
export type NavGraph = Pick<SaigonRoadGraph, "edges" | "turns">;
export type SaigonRoute = { points: NavPoint[]; meters: number; destination: NavPoint };
type Snap = { edge: RoadEdge; t: number; p: NavPoint; gap: number };
export const NAV_PLACES = [
  { key: "landmark", point: { x: 26, z: -311 } },
  { key: "vinfast", point: { x: 153, z: -74.7 } },
  { key: "fuel", point: { x: (PETROLIMEX_LOT.x0+PETROLIMEX_LOT.x1)/2, z: -79 },
    marker: { x: (PETROLIMEX_LOT.x0+PETROLIMEX_LOT.x1)/2, z: (PETROLIMEX_LOT.z0+PETROLIMEX_LOT.z1)/2 } },
] as const;

const distance = (a: NavPoint,b: NavPoint) => Math.hypot(a.x-b.x,a.z-b.z);
function snap(edge: RoadEdge,p: NavPoint): Snap {
  const dx=edge.end.x-edge.start.x, dz=edge.end.z-edge.start.z;
  const t=Math.max(0,Math.min(1,((p.x-edge.start.x)*dx+(p.z-edge.start.z)*dz)/(dx*dx+dz*dz||1)));
  const q={x:edge.start.x+dx*t,z:edge.start.z+dz*t};
  return {edge,t,p:q,gap:distance(p,q)};
}

function nearest(graph: NavGraph,p: NavPoint,max: number) {
  const candidates: Snap[]=[];
  for (const edge of graph.edges.values()) {
    if (edge.length<=0) continue;
    const hit=snap(edge,p);
    if(hit.gap<=max) candidates.push(hit);
  }
  candidates.sort((a,b)=>a.gap-b.gap);
  // Keep opposite lanes of the same street without jumping to a different bank
  // or routing from a distant street to circumvent a real network disconnect.
  return candidates.filter(a=>a.gap<=candidates[0].gap+4.5).slice(0,8);
}

class Queue {
  private heap: {id:string;cost:number}[]=[];
  add(id:string,cost:number) {
    let i=this.heap.length; this.heap.push({id,cost});
    while(i>0) {
      const p=(i-1)>>1;
      if(this.heap[p].cost<=cost) break;
      this.heap[i]=this.heap[p]; i=p;
    }
    this.heap[i]={id,cost};
  }
  pop() {
    const first=this.heap[0], tail=this.heap.pop();
    if(!tail || !this.heap.length) return first;
    let i=0;
    while(i*2+1<this.heap.length) {
      let child=i*2+1;
      if (child+1<this.heap.length && this.heap[child+1].cost<this.heap[child].cost) child++;
      if (this.heap[child].cost>=tail.cost) break;
      this.heap[i]=this.heap[child]; i=child;
    }
    this.heap[i]=tail;
    return first;
  }
}

/** Follow the live traffic graph and its legal turns. Never draw a straight shortcut across blocks. */
export function findSaigonRoute(graph: NavGraph,start: NavPoint,goal: NavPoint,mode: NavigationMode = "vehicle"): SaigonRoute | null {
  const starts=nearest(graph,start,65), goals=nearest(graph,goal,42);
  if(!starts.length||!goals.length) return null;
  if(mode==="walk") return findWalkingRoute(graph,starts,goals);
  const targets=new Map(goals.map(s=>[s.edge.id,s]));
  const costs=new Map<string,number>(), prev=new Map<string,{from:string;turn:string}>();
  const seed=new Map<string,Snap>();
  const queue=new Queue();
  let best: {cost:number;last:Snap;direct?:Snap}|undefined;
  let arrival: {from:string;turn:string}|undefined;
  const consider=(cost:number,last:Snap,direct?:Snap)=>{
    if(!best||cost<best.cost) best={cost,last,direct};
  };
  for (const s of starts) {
    const d=targets.get(s.edge.id);
    if(d && d.t>=s.t) consider(s.gap+d.gap+(d.t-s.t)*s.edge.length,d,s);
    const cost=s.gap+(1-s.t)*s.edge.length;
    seed.set(s.edge.id,s);costs.set(s.edge.id,cost);queue.add(s.edge.id,cost);
  }
  for(let q=queue.pop();q&&q.cost<(best?.cost??Infinity);q=queue.pop()) {
    if(q.cost!==costs.get(q.id))continue;
    const edge=graph.edges.get(q.id)!;
    for (const turnId of edge.outgoingTurns) {
      const turn=graph.turns.get(turnId);
      const next=turn&&graph.edges.get(turn.toEdgeId);
      if(!turn||!next)continue;
      const before=q.cost+turn.length, target=targets.get(next.id);
      if(target) {
        const cost=before+target.t*next.length+target.gap;
        if(!best || cost<best.cost) {
          // The arrival can be cheaper before traversing the full destination edge.
          best={cost,last:target};
          arrival={from:edge.id,turn:turnId};
        }
      }
      const cost=before+next.length;
      if(cost<(costs.get(next.id)??Infinity)) {
        costs.set(next.id,cost);prev.set(next.id,{from:edge.id,turn:turnId});queue.add(next.id,cost);
      }
    }
  }
  if(!best)return null;
  if(best.direct) return {points:[best.direct.p,best.last.p],meters:distance(best.direct.p,best.last.p),destination:best.last.p};
  if(!arrival)return null;
  const turns=[arrival.turn];
  let id=arrival.from;
  for(let p=prev.get(id);p;p=prev.get(id)) {turns.push(p.turn);id=p.from;}
  const origin=seed.get(id);
  if(!origin)return null;
  const points:NavPoint[]=[origin.p,origin.edge.end];
  const ordered=turns.reverse();
  ordered.forEach((turnId,i)=>{
    const turn=graph.turns.get(turnId)!;
    points.push(...turn.lut.map(({x,z})=>({x,z})));
    points.push(i===ordered.length-1?best!.last.p:graph.edges.get(turn.toEdgeId)!.end);
  });
  return {points,meters:points.slice(1).reduce((sum,p,i)=>sum+distance(p,points[i]),0),destination:best.last.p};
}

type WalkLink = { to:string; cost:number; points:readonly NavPoint[]; reverse?:boolean };
type WalkNetwork = { edgeCount:number; turnCount:number; links:Map<string,WalkLink[]> };
const walkingNetworks=new WeakMap<NavGraph,WalkNetwork>();
const endpoint=(edge:RoadEdge,end:boolean)=>`${edge.id}:${end?"end":"start"}`;

function walkingLinks(graph:NavGraph) {
  const cached=walkingNetworks.get(graph);
  if(cached && cached.edgeCount===graph.edges.size && cached.turnCount===graph.turns.size) return cached.links;
  const links=new Map<string,WalkLink[]>();
  const add=(from:string,link:WalkLink)=>{
    const adjacent=links.get(from);
    if(adjacent) adjacent.push(link);
    else links.set(from,[link]);
  };
  const connect=(a:string,b:string,cost:number,points:readonly NavPoint[])=>{
    add(a,{to:b,cost,points});
    add(b,{to:a,cost,points,reverse:true});
  };
  for(const edge of graph.edges.values()) {
    if(edge.length>0) connect(endpoint(edge,false),endpoint(edge,true),edge.length,[edge.start,edge.end]);
  }
  for(const turn of graph.turns.values()) {
    const from=graph.edges.get(turn.fromEdgeId),to=graph.edges.get(turn.toEdgeId);
    if(from&&to&&from.length>0&&to.length>0) connect(endpoint(from,true),endpoint(to,false),turn.length,turn.lut);
  }
  walkingNetworks.set(graph,{edgeCount:graph.edges.size,turnCount:graph.turns.size,links});
  return links;
}

/** Walk both ways on the same connected road surface, without changing simulation turns/lanes. */
function findWalkingRoute(graph:NavGraph,starts:Snap[],goals:Snap[]):SaigonRoute|null {
  const queue=new Queue(),costs=new Map<string,number>();
  const links=walkingLinks(graph);
  const parent=new Map<string,{from:string;link:WalkLink}>();
  const seeds=new Map<string,Snap>();
  const targets=new Map<string,{goal:Snap;cost:number}>();
  let bestCost=Infinity,bestEnd:string|undefined,bestGoal:Snap|undefined,bestDirect:Snap|undefined;
  const push=(id:string,cost:number)=>{
    if(cost>=(costs.get(id)??Infinity)) return false;
    costs.set(id,cost);
    queue.add(id,cost);
    return true;
  };
  for(const start of starts) {
    for(const goal of goals) {
      if(goal.edge.id!==start.edge.id)continue;
      const cost=start.gap+goal.gap+Math.abs(goal.t-start.t)*start.edge.length;
      if(cost<bestCost){bestCost=cost;bestGoal=goal;bestDirect=start;}
    }
    for(const end of [false,true]) {
      const id=endpoint(start.edge,end);
      const cost=start.gap+(end?1-start.t:start.t)*start.edge.length;
      if(push(id,cost)) seeds.set(id,start);
    }
  }
  for(const goal of goals) {
    for(const end of [false,true]) targets.set(endpoint(goal.edge,end),{
      goal,cost:goal.gap+(end?1-goal.t:goal.t)*goal.edge.length,
    });
  }
  for(let q=queue.pop();q&&q.cost<bestCost;q=queue.pop()) {
    if(q.cost!==costs.get(q.id))continue;
    const target=targets.get(q.id);
    if(target && q.cost+target.cost<bestCost) {
      bestCost=q.cost+target.cost;bestEnd=q.id;bestGoal=target.goal;bestDirect=undefined;
    }
    for(const link of links.get(q.id)??[]) {
      if(push(link.to,q.cost+link.cost)) parent.set(link.to,{from:q.id,link});
    }
  }
  if(!bestGoal)return null;
  let points:NavPoint[];
  if(bestDirect) points=[bestDirect.p,bestGoal.p];
  else {
    if(!bestEnd)return null;
    const route:WalkLink[]=[];
    let id=bestEnd;
    for(let arc=parent.get(id);arc;arc=parent.get(id)) {route.push(arc.link);id=arc.from;}
    const start=seeds.get(id);
    if(!start)return null;
    const startAt=id===endpoint(start.edge,true)?start.edge.end:start.edge.start;
    const endAt=bestEnd===endpoint(bestGoal.edge,true)?bestGoal.edge.end:bestGoal.edge.start;
    points=[start.p,startAt];
    for(const link of route.reverse()) points.push(...(link.reverse?[...link.points].reverse():link.points));
    points.push(endAt,bestGoal.p);
  }
  const distinct=points.filter((p,i)=>i===0||distance(p,points[i-1])>1e-6);
  return {points:distinct,meters:distinct.slice(1).reduce((sum,p,i)=>sum+distance(p,distinct[i]),0),destination:bestGoal.p};
}

function streetName(edge:RoadEdge):string | undefined {
  return edge.streetName?.split(" · ")[0]?.replace(/\s*\((?:[^)]*→[^)]*|Hướng [^)]*|Bắc|Nam|Đông|Tây)\)\s*$/u,"").trim() || undefined;
}

/** Use the nearest actual lane, not the district's name or an arbitrary distant road. */
export function mapStreetName(graph:NavGraph|undefined,p:NavPoint,maxGap=22):string|undefined {
  let best=maxGap, name:string|undefined;
  for(const edge of graph?.edges.values()??[]) {
    const candidate=streetName(edge);
    if(!candidate)continue;
    const {gap}=snap(edge,p);
    if(gap<best){best=gap;name=candidate;}
  }
  return name;
}

const comparableStreet=(name:string)=>name.replace(/^Đường\s+/u,"");

type View={x0:number;z0:number;x1:number;z1:number};
type StreetLabel={name:string;x:number;z:number;angle:number;span:number};
export function mapStreetLabels(graph:NavGraph|undefined,view:View,worldPerPixel:number):StreetLabel[] {
  const byName=new Map<string,StreetLabel>();
  const namedEdges=new Map<string,RoadEdge[]>();
  for(const edge of graph?.edges.values()??[]) {
    const name=streetName(edge);
    if(!name)continue;
    const key=comparableStreet(name),list=namedEdges.get(key)??[];
    if(!namedEdges.has(key))namedEdges.set(key,list);
    list.push(edge);
  }
  const pad=22*worldPerPixel;
  for(const edge of graph?.edges.values()??[]) {
    const name=streetName(edge);
    if(!name)continue;
    const dx=edge.end.x-edge.start.x,dz=edge.end.z-edge.start.z;
    let lo=0,hi=1;
    for(const [start,delta,min,max] of [
      [edge.start.x,dx,view.x0+pad,view.x1-pad],
      [edge.start.z,dz,view.z0+pad,view.z1-pad],
    ]) {
      if(Math.abs(delta)<1e-4) {
        if(start<min||start>max)hi=-1;
      } else {
        const a=(min-start)/delta,b=(max-start)/delta;
        lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));
      }
    }
    if(hi<=lo)continue;
    const span=(hi-lo)*Math.hypot(dx,dz);
    const key=comparableStreet(name);
    if(span<(name.length*6.6+12)*worldPerPixel||span<=(byName.get(key)?.span??0))continue;
    const t=(lo+hi)/2;
    const raw=Math.atan2(dz,dx)*180/Math.PI;
    const center={x:edge.start.x+t*dx,z:edge.start.z+t*dz};
    // The graph tracks lanes; center lettering between matching opposite lanes.
    let peer:NavPoint|undefined,bestGap=Math.min(24,(edge.width??7)*1.8);
    for(const other of namedEdges.get(key)??[]) {
      if(other===edge)continue;
      const ox=other.end.x-other.start.x,oz=other.end.z-other.start.z;
      if(dx*ox+dz*oz>=-.97*Math.hypot(dx,dz)*Math.hypot(ox,oz))continue;
      const hit=snap(other,center);
      if(hit.t>0 && hit.t<1 && hit.gap<bestGap){bestGap=hit.gap;peer=hit.p;}
    }
    byName.set(key,{name,span,x:peer?(peer.x+center.x)/2:center.x,z:peer?(peer.z+center.z)/2:center.z,
      angle:raw>90?raw-180:raw<-90?raw+180:raw});
  }
  const placed:StreetLabel[]=[];
  const bounds=({name,x,z,angle}:StreetLabel)=>{
    const r=angle*Math.PI/180,w=(name.length*3.3+7)*worldPerPixel,h=10*worldPerPixel;
    const dx=Math.abs(Math.cos(r))*w+Math.abs(Math.sin(r))*h;
    const dz=Math.abs(Math.sin(r))*w+Math.abs(Math.cos(r))*h;
    return {x0:x-dx,x1:x+dx,z0:z-dz,z1:z+dz};
  };
  const occupied:View[]=[];
  for(const label of [...byName.values()].sort((a,b)=>b.span-a.span)) {
    const a=bounds(label);
    if(a.x0<view.x0||a.x1>view.x1||a.z0<view.z0||a.z1>view.z1 ||
       occupied.some(b=>a.x0<b.x1&&a.x1>b.x0&&a.z0<b.z1&&a.z1>b.z0)) continue;
    placed.push(label);occupied.push(a);
    if(placed.length===28)break;
  }
  return placed;
}
