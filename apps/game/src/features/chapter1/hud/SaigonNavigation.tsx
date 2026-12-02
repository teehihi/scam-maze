import { useEffect, useMemo, useRef, useState } from "react";
import type { Dispatch, PointerEvent, SetStateAction } from "react";
import type { SaigonRadarData } from "./SaigonMinimap";
import "./saigonNavigation.css";
import { MINIMAP_LAYERS } from "./saigonMinimapMap";
import { findSaigonRoute, mapStreetName, mapStreetLabels, NAV_PLACES, type NavPoint, type SaigonRoute } from "./saigonRoutePlanner";

export function useSaigonNavigation(radar: SaigonRadarData | null, enabled: boolean,
  controlled?: readonly [boolean,Dispatch<SetStateAction<boolean>>]) {
  const local=useState(false);
  const [open,setOpen]=controlled??local;
  const [destination,setDestination]=useState<{point:NavPoint;label?:string}|null>(null);
  const [route,setRoute]=useState<SaigonRoute|null>(null);
  const source=useRef<{point:NavPoint;edgeCount:number}|null>(null);
  useEffect(()=>{
    if(!enabled) setOpen(false);
  },[enabled,setOpen]);
  useEffect(()=>{
    if(!enabled)return;
    const onKey=(event: KeyboardEvent)=>{
      const editable=event.target instanceof HTMLElement && (event.target.matches("input:not([type=range]),textarea,select")||event.target.isContentEditable);
      if(event.code==="KeyM"&&!editable&&!event.ctrlKey&&!event.metaKey&&!event.altKey) {
        event.preventDefault(); event.stopImmediatePropagation();
        if(!event.repeat) {
          if(!open && document.pointerLockElement) document.exitPointerLock();
          setOpen(!open);
        }
      } else if(open && event.code==="Escape") {
        event.preventDefault(); event.stopImmediatePropagation(); setOpen(false);
      } else if(open && !editable && event.code!=="Tab" && event.code!=="Enter" && event.code!=="Space" && !(event.target instanceof HTMLInputElement && event.target.type==="range" && /^(Arrow|Page|Home|End)/.test(event.code))) {
        event.preventDefault(); event.stopImmediatePropagation();
      }
    };
    window.addEventListener("keydown",onKey,true);
    return ()=>window.removeEventListener("keydown",onKey,true);
  },[enabled,open,setOpen]);
  const graph=radar?.map?.graph;
  const position=radar?.position;
  useEffect(()=>{
    if(!graph||!position||!destination) return;
    if(source.current && source.current.edgeCount===graph.edges.size &&
      Math.hypot(position.x-source.current.point.x,position.z-source.current.point.z)<12) return;
    source.current={point:position,edgeCount:graph.edges.size};
    const next=findSaigonRoute(graph,position,destination.point);
    if(next && Math.hypot(position.x-next.destination.x,position.z-next.destination.z)<7) {
      setDestination(null);setRoute(null);source.current=null;return;
    }
    setRoute(next);
  },[graph,position,destination]);
  const select=(point:NavPoint,label?:string)=>{
    source.current=null;
    setDestination({point,label});setRoute(null);
  };
  const clear=()=>{setDestination(null);setRoute(null);source.current=null;};
  return {open:open&&enabled,close:()=>setOpen(false),destination,select,clear,route};
}

const colors={park:"#203933",water:"#18394a",island:"#3e5546",sidewalk:"#3c4450",road:"#576572",building:"#232e3d"};
const marker=(n:number)=>n.toFixed(1);
const MAX_ZOOM=8;
const LABEL_ZOOM=3.5;

export function SaigonNavigation({radar,nav}:{radar:SaigonRadarData;nav:ReturnType<typeof useSaigonNavigation>}) {
  const closeRef=useRef<HTMLButtonElement>(null);
  const mapRef=useRef<SVGSVGElement>(null);
  const p=radar.position;
  const frame=radar.map?.frame??{x0:-240,x1:310,z0:-490,z1:120};
  const width=frame.x1-frame.x0,height=frame.z1-frame.z0;
  const cx=(frame.x0+frame.x1)/2,cz=(frame.z0+frame.z1)/2;
  const [zoom,setZoom]=useState(1);
  const [anchor,setAnchor]=useState(p);
  const [size,setSize]=useState({width:1024,height:700});
  const drag=useRef<{id:number;x:number;y:number;anchor:NavPoint;scale:number;moved:boolean}|null>(null);
  const layers=useMemo(()=>{
    const view=radar.map?.neighborhood(cx,cz,Math.max(width,height)*.55);
    return MINIMAP_LAYERS.map(layer=>({layer,d:[...(view?.[layer]??[])].map(poly=>
      poly.length>2?"M"+poly.map(([x,z])=>marker(x)+","+marker(z)).join("L")+"Z":"").join("")}));
  },[radar.map,cx,cz,width,height]);
  useEffect(()=>{
    closeRef.current?.focus();
    const el=mapRef.current;
    if(!el || typeof ResizeObserver==="undefined") return;
    const ro=new ResizeObserver(([entry])=>{
      const {width,height}=entry.contentRect;
      if(width>0 && height>0) setSize({width,height});
    });
    ro.observe(el);
    return ()=>ro.disconnect();
  },[]);
  const w=width/zoom,h=height/zoom;
  const x0=Math.max(frame.x0,Math.min(frame.x1-w,anchor.x-w/2));
  const z0=Math.max(frame.z0,Math.min(frame.z1-h,anchor.z-h/2));
  const scale=Math.max(w/size.width,h/size.height);
  const graph=radar.map?.graph;
  const street=useMemo(()=>mapStreetName(graph,p),[graph,p.x,p.z]);
  const labels=useMemo(()=>zoom<LABEL_ZOOM ? [] : mapStreetLabels(graph,{x0,z0,x1:x0+w,z1:z0+h},scale),
    [graph,graph?.edges.size,zoom,x0,z0,w,h,scale]);
  const pin=nav.route?.destination??nav.destination?.point;
  const places=radar.questPin ? [...NAV_PLACES,{label:radar.questPin.label,point:radar.questPin}] : NAV_PLACES;
  function start(e:PointerEvent<SVGSVGElement>) {
    const mat=e.currentTarget.getScreenCTM?.();
    if(e.button!==0 || !mat || mat.a<=0)return;
    drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,anchor:{x:x0+w/2,z:z0+h/2},scale:mat.a,moved:false};
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }
  function move(e:PointerEvent<SVGSVGElement>) {
    const d=drag.current;
    if(!d || d.id!==e.pointerId)return;
    const dx=e.clientX-d.x,dz=e.clientY-d.y;
    if(!d.moved && Math.hypot(dx,dz)<5)return;
    d.moved=true;
    setAnchor({
      x:Math.max(frame.x0+w/2,Math.min(frame.x1-w/2,d.anchor.x-dx/d.scale)),
      z:Math.max(frame.z0+h/2,Math.min(frame.z1-h/2,d.anchor.z-dz/d.scale)),
    });
  }
  function end(e:PointerEvent<SVGSVGElement>) {
    const d=drag.current;
    drag.current=null;
    if(!d || d.id!==e.pointerId || d.moved)return;
    const mat=e.currentTarget.getScreenCTM?.();
    if(!mat)return;
    const {x,y:z}=new DOMPoint(e.clientX,e.clientY).matrixTransform(mat.inverse());
    if(x<x0 || x>x0+w || z<z0 || z>z0+h)return;
    if(pin && Math.hypot(pin.x-x,pin.z-z)<15*scale) { nav.clear();return; }
    const place=places.find(({point})=>Math.hypot(point.x-x,point.z-z)<11*scale);
    nav.select(place?.point??{x,z},place?.label??mapStreetName(graph,{x,z},18));
  }
  return <section role="dialog" aria-modal="true" aria-label="Bản đồ Sài Gòn" className="saigon-map"
    onMouseDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}>
    <svg ref={mapRef} aria-label="Đường phố, vị trí người chơi và tuyến dẫn đường"
      viewBox={[x0,z0,w,h].join(" ")} className="saigon-map__canvas"
      onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={()=>{drag.current=null;}}>
      {layers.map(({layer,d})=><path key={layer} d={d} fill={colors[layer]} />)}
      {nav.route && <polyline points={nav.route.points.map(a=>a.x+","+a.z).join(" ")} fill="none" stroke="#65d9f2"
        strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
      {labels.length>0 && <g data-testid="street-labels" className="saigon-map__street-labels" fontSize={12*scale}>
        {labels.map(({name,x,z,angle})=><text key={name} x={x} y={z} transform={`rotate(${angle} ${x} ${z})`}
          textAnchor="middle" dominantBaseline="central" strokeWidth={3.5*scale}>{name}</text>)}
      </g>}
      {zoom>=2 && places.map(({label,point},i)=><rect key={label} x={point.x-3.5*scale} y={point.z-3.5*scale}
        width={7*scale} height={7*scale} rx={scale} fill={i>=NAV_PLACES.length?"#f4c975":"#98aeb9"}
        stroke="#182730" strokeWidth={scale} transform={`rotate(45 ${point.x} ${point.z})`}><title>{label}</title></rect>)}
      {pin && <circle cx={pin.x} cy={pin.z} r={5*scale} fill="#76dcf3" stroke="#0c131d" strokeWidth="2" vectorEffect="non-scaling-stroke" />}
      <g transform={`translate(${p.x},${p.z}) rotate(${radar.headingDeg}) scale(${scale})`}>
        <path d="M0,-10 L6,6 L0,3 L-6,6 Z" fill="#7fe1f9" stroke="#101b26" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      </g>
    </svg>
    <button type="button" ref={closeRef} className="saigon-map__close" aria-label="Đóng bản đồ" onClick={nav.close}>
      <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10m0-10L5 15" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/></svg>
    </button>
    <div className="saigon-map__zoom">
      <span aria-hidden="true">+</span>
      <input type="range" aria-label="Mức phóng bản đồ" aria-valuetext={`${zoom.toFixed(1)} lần`}
        min={1} max={MAX_ZOOM} step={.1} value={zoom} onChange={e=>setZoom(Number(e.currentTarget.value))} />
      <span aria-hidden="true">−</span>
    </div>
    <footer className="saigon-map__location">
      <span className="saigon-map__region">SÀI GÒN</span>
      <h2>{street??"Ngoài mặt đường"}</h2>
      <p aria-live="polite">{nav.destination ? nav.route
        ? `${nav.destination.label??"Điểm đã chọn"} · ${Math.round(nav.route.meters)} m`
        : "Không tìm được đường đến điểm này" : "Vị trí hiện tại"}</p>
    </footer>
  </section>;
}
