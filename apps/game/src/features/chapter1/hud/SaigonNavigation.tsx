import { useEffect, useMemo, useRef, useState } from "react";
import { Building2, LocateFixed, MapPin, Minus, Plus, Wrench, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { BRAND, CINE } from "../theme";
import type { CSSProperties, Dispatch, PointerEvent, SetStateAction } from "react";
import type { SaigonRadarData } from "./SaigonMinimap";
import { MAP_INK, MAP_POI_ART, roofInk, type ArtPlace } from "./saigonMapPalette";
import "./saigonNavigation.css";
import { MINIMAP_LAYERS } from "./saigonMinimapMap";
import { findSaigonRoute, mapStreetName, mapStreetLabels, NAV_PLACES, type NavPoint, type SaigonRoute } from "./saigonRoutePlanner";

type PlaceKey=(typeof NAV_PLACES)[number]["key"]|ArtPlace;
const hasArt=(key:string):key is ArtPlace=>Object.hasOwn(MAP_POI_ART,key);

export function useSaigonNavigation(radar: SaigonRadarData | null, enabled: boolean,
  controlled?: readonly [boolean,Dispatch<SetStateAction<boolean>>]) {
  const local=useState(false);
  const [open,setOpen]=controlled??local;
  const [destination,setDestination]=useState<{point:NavPoint;label?:string; labelKey?:PlaceKey}|null>(null);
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
  const select=(point:NavPoint,label?:string,labelKey?:PlaceKey)=>{
    source.current=null;
    setDestination({point,label,labelKey});setRoute(null);
  };
  const clear=()=>{setDestination(null);setRoute(null);source.current=null;};
  return {open:open&&enabled,close:()=>setOpen(false),destination,select,clear,route};
}


const theme={
  "--map-bg":BRAND.graphite,"--map-panel":CINE.color.panelRgb,
  "--map-border":CINE.color.borderStrong,"--map-text":CINE.color.text,
  "--map-muted":CINE.color.textMuted,"--map-accent":CINE.color.accentText,
  "--map-selected":CINE.color.selectedBg,"--map-ground":MAP_INK.ground,
} as CSSProperties;
const marker=(n:number)=>n.toFixed(1);
const MAX_ZOOM=8;
const LABEL_ZOOM=3.5;
const PLAYER_ZOOM=4;
const PLACE_ICONS={long:Wrench,landmark:Building2,vinfast:Building2,fuel:MapPin,residence:MapPin,market:MapPin,quest:MapPin};

export function SaigonNavigation({radar,nav}:{radar:SaigonRadarData;nav:ReturnType<typeof useSaigonNavigation>}) {
  const {t,i18n}=useTranslation("chapter1");
  const closeRef=useRef<HTMLButtonElement>(null);
  const mapRef=useRef<SVGSVGElement>(null);
  const p=radar.position;
  const frame=radar.map?.frame??{x0:-240,x1:310,z0:-490,z1:120};
  const width=frame.x1-frame.x0,height=frame.z1-frame.z0;
  const cx=(frame.x0+frame.x1)/2,cz=(frame.z0+frame.z1)/2;
  const [zoom,setZoom]=useState(PLAYER_ZOOM);
  const [anchor,setAnchor]=useState(p);
  const [size,setSize]=useState({width:1024,height:700});
  const drag=useRef<{id:number;x:number;y:number;anchor:NavPoint;scale:number;moved:boolean}|null>(null);
  const layers=useMemo(()=>{
    const view=radar.map?.neighborhood(cx,cz,Math.max(width,height)*.55);
    return MINIMAP_LAYERS.flatMap(layer=>{
      const paths=new Map<string,string>();
      for(const poly of view?.[layer]??[]) {
        if(poly.length<3)continue;
        const fill=layer==="building"?roofInk(poly[0][0],poly[0][1]):MAP_INK[layer];
        const path="M"+poly.map(([x,z])=>marker(x)+","+marker(z)).join("L")+"Z";
        paths.set(fill,(paths.get(fill)??"")+path);
      }
      return [...paths].map(([fill,d])=>({layer,fill,d}));
    });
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
  useEffect(()=>{
    const el=mapRef.current;
    if(!el)return;
    const wheel=(e:WheelEvent)=>{
      e.preventDefault();e.stopPropagation();
      const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?size.height:1);
      const next=Math.max(1,Math.min(MAX_ZOOM,zoom*Math.exp(-Math.max(-300,Math.min(300,delta))*.0025)));
      if(next===zoom)return;
      const mat=el.getScreenCTM?.();
      if(mat) {
        const q=new DOMPoint(e.clientX,e.clientY).matrixTransform(mat.inverse());
        const rx=Math.max(0,Math.min(1,(q.x-x0)/w)),rz=Math.max(0,Math.min(1,(q.y-z0)/h));
        setAnchor({x:q.x+(.5-rx)*width/next,z:q.y+(.5-rz)*height/next});
      }
      setZoom(next);
    };
    el.addEventListener("wheel",wheel,{passive:false});
    return()=>el.removeEventListener("wheel",wheel);
  },[zoom,size.height,x0,z0,w,h,width,height]);
  const graph=radar.map?.graph;
  const street=useMemo(()=>radar.map?.findRenderedStreet?.(p)??mapStreetName(graph,p),[radar.map,graph,p.x,p.z]);
  const labels=useMemo(()=>zoom<LABEL_ZOOM ? [] : mapStreetLabels(graph,{x0,z0,x1:x0+w,z1:z0+h},scale),
    [graph,graph?.edges.size,zoom,x0,z0,w,h,scale]);
  const pin=nav.route?.destination??nav.destination?.point;
  const places:readonly {key:PlaceKey|"quest";point:NavPoint;marker?:NavPoint;label:string}[]=[
    ...NAV_PLACES.map(place=>({...place,label:t(`map.${place.key}`)})),
    ...(radar.map?.artworkPlaces??[]).map(place=>({...place,label:t(`map.${place.key}`)})),
    ...(radar.questPin ? [{key:"quest" as const,point:radar.questPin,label:radar.questPin.label}] : []),
  ];
  const placeLabel=nav.destination?.labelKey?t(`map.${nav.destination.labelKey}`):nav.destination?.label??t("map.waypoint");
  const choosePlace=(place:(typeof places)[number])=>nav.select(place.point,place.key==="quest"?place.label:undefined,
    place.key==="quest"?undefined:place.key);
  const recenter=()=>{setAnchor(p);setZoom(z=>Math.max(PLAYER_ZOOM,z));};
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
    nav.select({x,z},mapStreetName(graph,{x,z},18));
  }
  return <section role="dialog" aria-modal="true" aria-label={t("map.title")} className="saigon-map" style={theme}
    onMouseDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}>
    <svg ref={mapRef} aria-label={t("map.canvas")}
      viewBox={[x0,z0,w,h].join(" ")} className="saigon-map__canvas"
      onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={()=>{drag.current=null;}}>
      {layers.map(({layer,fill,d})=><path key={layer+fill} d={d} fill={fill}
        stroke={layer==="building"?MAP_INK.roofEdge:undefined} strokeWidth={.48} strokeLinejoin="round" />)}
      {nav.route && <g fill="none" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none">
        <polyline points={nav.route.points.map(a=>a.x+","+a.z).join(" ")}
          stroke={MAP_INK.routeOutline} strokeWidth="7" vectorEffect="non-scaling-stroke" />
        <polyline points={nav.route.points.map(a=>a.x+","+a.z).join(" ")}
          stroke={MAP_INK.route} strokeWidth="4" vectorEffect="non-scaling-stroke" />
      </g>}
      {labels.length>0 && <g data-testid="street-labels" className="saigon-map__street-labels" fontSize={11.5*scale}>
        {labels.map(({name,x,z,angle})=><text key={name} x={x} y={z} transform={`rotate(${angle} ${x} ${z})`}
          textAnchor="middle" dominantBaseline="central" strokeWidth={2.6*scale}>{name}</text>)}
      </g>}
      <g className="saigon-map__area-labels" fontSize={13*scale}>
        {radar.map?.areaLabels?.filter(q=>q.x>x0+w*.06&&q.x<x0+w*.94&&q.z>z0+h*.05&&q.z<z0+h*.95).map(q=>
          <text key={q.key} x={q.x} y={q.z+((q.key==="market"||q.key==="residence")&&zoom>=2?13*scale:0)} textAnchor="middle" dominantBaseline="central" strokeWidth={5*scale}>
            {t(`map.area.${q.key}`)}
          </text>)}
      </g>
      {zoom>=2 && places.filter(({point,marker=point})=>marker.x>x0+16*scale&&marker.x<x0+w-16*scale&&
        marker.z>z0+16*scale&&marker.z<z0+h-16*scale).map(place=>{
        const {key,label,point,marker=point}=place,Icon=PLACE_ICONS[key];
        return <g key={key} role="button" tabIndex={0} aria-label={t("map.routeTo",{place:label})}
          className="saigon-map__poi" transform={`translate(${marker.x},${marker.z}) scale(${scale})`}
          onPointerDown={e=>e.stopPropagation()} onPointerUp={e=>e.stopPropagation()}
          onClick={e=>{e.stopPropagation();choosePlace(place);}}
          onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.stopPropagation();e.preventDefault();choosePlace(place);}}}>
          <title>{label}</title>
          {hasArt(key)? <>
            <rect x={-20} y={-39} width={40} height={42} fill="transparent"/>
            <image className="saigon-map__poi-art" href={MAP_POI_ART[key]} x={-20} y={-37} width={40} height={40} aria-hidden="true"/>
          </>:<>
            <circle r="14" fill="transparent"/><circle className="saigon-map__poi-badge" r="10"/>
            <Icon x={-6} y={-6} size={12} strokeWidth={1.8} aria-hidden="true"/>
          </>}
        </g>;
      })}
      {pin && <g transform={`translate(${pin.x},${pin.z}) scale(${scale})`}>
        <path d="M0 0C-2-4-7-8-7-13a7 7 0 0 1 14 0C7-8 2-4 0 0Z" fill={BRAND.lavender} stroke={MAP_INK.route} strokeWidth="1.5"/>
        <circle cy="-13" r="2.1" fill={BRAND.graphite} />
      </g>}
      <g transform={`translate(${p.x},${p.z}) rotate(${radar.headingDeg}) scale(${scale})`} pointerEvents="none">
        <circle r="18" fill={MAP_INK.player} opacity=".35"/>
        <circle r="12" fill="#17334c" stroke="#e4f4ff" strokeWidth="1.4" />
        <path d="M0,-8 L5.6,5 L0,2.8 L-5.6,5 Z" fill="#bcecff" />
      </g>
    </svg>
    <div className="saigon-map__actions">
      <button type="button" className="saigon-map__icon-button" aria-label={t("map.recenter")} title={t("map.recenter")} onClick={recenter}>
        <LocateFixed size={18} aria-hidden="true"/>
      </button>
      <button type="button" ref={closeRef} className="saigon-map__icon-button" aria-label={t("map.close")} title={t("map.close")} onClick={nav.close}>
        <X size={19} aria-hidden="true"/>
      </button>
    </div>
    <div className="saigon-map__zoom">
      <Plus size={14} aria-hidden="true"/>
      <input type="range" aria-label={t("map.zoom")} aria-valuetext={t("map.zoomValue",{value:new Intl.NumberFormat(i18n.resolvedLanguage,{maximumFractionDigits:1}).format(zoom)})}
        min={1} max={MAX_ZOOM} step={.1} value={zoom} onChange={e=>setZoom(Number(e.currentTarget.value))} />
      <Minus size={14} aria-hidden="true"/>
    </div>
    <footer className="saigon-map__location">
      <span className="saigon-map__region"><span aria-hidden="true" />{t("map.region")}</span>
      <h2>{street??t("map.offStreet")}</h2>
      <p aria-live="polite">{nav.destination ? nav.route
        ? t("map.distance",{place:placeLabel,distance:Math.round(nav.route.meters)})
        : t("map.unreachable") : t("map.currentPosition")}</p>
      {nav.destination && <button type="button" aria-label={t("map.clear")} title={t("map.clear")} className="saigon-map__clear" onClick={nav.clear}>
        <X size={12} aria-hidden="true"/>
      </button>}
    </footer>
    <span className="saigon-map__hint">{t("map.dropHint")}</span>
  </section>;
}
