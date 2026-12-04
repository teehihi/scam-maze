import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Building2, MapPinOff, LocateFixed, MapPin, Minus, Plus, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { BRAND, CINE } from "../theme";
import { useReducedMotion } from "../../../components/ui/useReducedMotion";
import type { CSSProperties, Dispatch, PointerEvent, SetStateAction } from "react";
import type { SaigonRadarData } from "./SaigonMinimap";
import fuelIcon from "./assets/saigon-fuel-pump.webp";
import "./saigonNavigation.css";
import { MAP_INK, roofInk } from "./saigonMapPalette";
import { MINIMAP_LAYERS } from "./saigonMinimapMap";
import { findSaigonRoute, mapStreetName, mapStreetLabels, NAV_PLACES, type NavigationMode, type NavPoint, type SaigonRoute } from "./saigonRoutePlanner";

type PlaceKey=(typeof NAV_PLACES)[number]["key"];

export function useSaigonNavigation(radar: SaigonRadarData | null, enabled: boolean,
  controlled?: readonly [boolean,Dispatch<SetStateAction<boolean>>]) {
  const local=useState(false);
  const [open,setOpen]=controlled??local;
  const [destination,setDestination]=useState<{point:NavPoint;label?:string; labelKey?:PlaceKey}|null>(null);
  const [route,setRoute]=useState<SaigonRoute|null>(null);
  const source=useRef<{point:NavPoint;graph:NonNullable<SaigonRadarData["map"]>["graph"];edgeCount:number;turnCount:number;mode:NavigationMode;walkSurvey:NonNullable<SaigonRadarData["map"]>["walkSurvey"]}|null>(null);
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
  const walkSurvey=radar?.map?.walkSurvey;
  const position=radar?.position;
  const mode=radar?.travelMode??"walk";
  useEffect(()=>{
    if(!graph||!position||!destination) return;
    if(source.current && source.current.graph===graph && source.current.mode===mode && source.current.walkSurvey===walkSurvey &&
      source.current.edgeCount===graph.edges.size && source.current.turnCount===graph.turns.size &&
      Math.hypot(position.x-source.current.point.x,position.z-source.current.point.z)<(mode==="walk"?4:12)) return;
    source.current={point:position,graph,edgeCount:graph.edges.size,turnCount:graph.turns.size,mode,walkSurvey};
    const next=findSaigonRoute(graph,position,destination.point,mode,walkSurvey);
    if(next && Math.hypot(position.x-next.destination.x,position.z-next.destination.z)<7) {
      setDestination(null);setRoute(null);source.current=null;return;
    }
    setRoute(next);
  },[graph,position,destination,mode,walkSurvey]);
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
  "--map-selected":CINE.color.selectedBg, "--map-ground":MAP_INK.ground, "--map-ground-light":MAP_INK.groundLight,
} as CSSProperties;
const marker=(n:number)=>n.toFixed(1);
const MAX_ZOOM=8;
const LABEL_ZOOM=3.5;
const PLAYER_ZOOM=4;
const DEFAULT_FRAME={x0:-240,x1:310,z0:-490,z1:120};
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
type MapFrame=typeof DEFAULT_FRAME;
// Interpolate visible bounds, not zoom factors: a fixed point under the cursor stays fixed.
type Viewport={x:number;z:number;fraction:number};
function viewport(frame:MapFrame,width:number,height:number,zoom:number,anchor:NavPoint):Viewport {
  const fraction=1/zoom,w=width*fraction,h=height*fraction;
  return {x:clamp(anchor.x-w/2,frame.x0,frame.x1-w),z:clamp(anchor.z-h/2,frame.z0,frame.z1-h),fraction};
}
type MapPath={layer:string;fill:string;d:string};
const MapArtwork=memo(function MapArtwork({layers}:{layers:readonly MapPath[]}) {
  return layers.map(({layer,fill,d})=><path key={layer+fill} d={d} fill={fill}
    stroke={layer==="building"?MAP_INK.roofEdge:undefined} strokeWidth=".48" strokeLinejoin="round" />);
});

const PLACE_ICONS={landmark:Building2,vinfast:Building2,fuel:MapPin,quest:MapPin};

export function SaigonNavigation({radar,nav}:{radar:SaigonRadarData;nav:ReturnType<typeof useSaigonNavigation>}) {
  const {t,i18n}=useTranslation("chapter1");
  const closeRef=useRef<HTMLButtonElement>(null);
  const mapRef=useRef<SVGSVGElement>(null);
  const p=radar.position;
  const frame=radar.map?.frame??DEFAULT_FRAME;
  const width=frame.x1-frame.x0,height=frame.z1-frame.z0;
  const cx=(frame.x0+frame.x1)/2,cz=(frame.z0+frame.z1)/2;
  const reducedMotion=useReducedMotion();
  const [camera,setCamera]=useState(()=>viewport(frame,width,height,PLAYER_ZOOM,p));
  const [settled,setSettled]=useState(camera);
  const [requestedZoom,setRequestedZoom]=useState(PLAYER_ZOOM);
  const rendered=useRef(camera);
  // Both a wheel burst and a pointer gesture publish at most once per RAF.
  // Keep the input camera current even when React batches the next paint.
  const paint=useCallback((next:Viewport)=>{
    rendered.current=next;
    setCamera(next);
  },[]);
  const zoomAnchor=useRef<NavPoint>(p);
  const target=useRef(camera);
  const animation=useRef<number|null>(null);
  const lastZoomInput=useRef(0);
  const wheelFrame=useRef<DOMRect|null>(null);
  const panFrame=useRef<number|null>(null);
  const [size,setSize]=useState({width:1024,height:700});
  const drag=useRef<{id:number;x:number;y:number;anchor:NavPoint;zoom:number;scale:number;moved:boolean}|null>(null);
  const cancelZoom=useCallback(()=>{
    if(animation.current!==null) cancelAnimationFrame(animation.current);
    animation.current=null;
    wheelFrame.current=null;
  },[]);
  const cancelPan=useCallback(()=>{
    if(panFrame.current!==null) cancelAnimationFrame(panFrame.current);
    panFrame.current=null;
  },[]);
  useEffect(()=>()=>{cancelZoom();cancelPan();},[cancelZoom,cancelPan]);
  const setView=useCallback((next:Viewport,animate:boolean)=>{
    target.current=next;
    if(!animate||reducedMotion) {
      cancelZoom();
      setRequestedZoom(1/next.fraction);
      paint(next);
      setSettled(next);
      return;
    }
    lastZoomInput.current=performance.now();
    if(animation.current!==null)return;
    let lastFrame=lastZoomInput.current-8;
    function step(now:number) {
      const goal=target.current;
      setRequestedZoom(1/goal.fraction);
      if(now-lastZoomInput.current>=150) {
        animation.current=null;
        wheelFrame.current=null;
        paint(goal);
        setSettled(goal);
        return;
      }
      const from=rendered.current;
      const ease=1-Math.exp(-Math.max(0,now-lastFrame)/30);
      lastFrame=now;
      paint({
        x:from.x+(goal.x-from.x)*ease,z:from.z+(goal.z-from.z)*ease,
        fraction:from.fraction+(goal.fraction-from.fraction)*ease,
      });
      animation.current=requestAnimationFrame(step);
    }
    animation.current=requestAnimationFrame(step);
  },[cancelZoom,paint,reducedMotion]);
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
      wheelFrame.current=null;
      if(width>0 && height>0) setSize({width,height});
    });
    ro.observe(el);
    return ()=>ro.disconnect();
  },[]);
  const zoom=1/camera.fraction,w=width*camera.fraction,h=height*camera.fraction;
  const {x:x0,z:z0}=camera;
  const scale=Math.max(w/size.width,h/size.height);
  useEffect(()=>{
    const el=mapRef.current;
    if(!el)return;
    const wheel=(e:WheelEvent)=>{
      e.preventDefault();e.stopPropagation();
      if(drag.current?.moved)return;
      const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?size.height:1);
      if(!Number.isFinite(delta)||delta===0)return;
      const goal=target.current;
      const next=clamp(Math.exp(-clamp(delta,-300,300)*.0025)/goal.fraction,1,MAX_ZOOM);
      if(next===1/goal.fraction)return;
      // viewBox always has the world's aspect ratio (SVG default xMidYMid meet).
      // Read layout only once per burst, not via an SVG matrix on every wheel event.
      const rect=wheelFrame.current??=el.getBoundingClientRect();
      const pixelsPerMeter=Math.min(rect.width/width,rect.height/height);
      const contentW=width*pixelsPerMeter,contentH=height*pixelsPerMeter;
      const rx=contentW>0 ? clamp((e.clientX-rect.left-(rect.width-contentW)/2)/contentW,0,1) : .5;
      const rz=contentH>0 ? clamp((e.clientY-rect.top-(rect.height-contentH)/2)/contentH,0,1) : .5;
      const change=goal.fraction-1/next;
      zoomAnchor.current={
        x:goal.x+width*(rx*change+.5/next),
        z:goal.z+height*(rz*change+.5/next),
      };
      setView(viewport(frame,width,height,next,zoomAnchor.current),true);
    };
    el.addEventListener("wheel",wheel,{passive:false});
    return()=>el.removeEventListener("wheel",wheel);
  },[size.height,width,height,frame,setView]);
  const graph=radar.map?.graph;
  const streetScale=Math.max(width/size.width,height/size.height)*settled.fraction;
  // Street names require a graph pass and overlap checks, not work on every zoom frame.
  const labels=useMemo(()=>1/settled.fraction<LABEL_ZOOM ? [] : mapStreetLabels(graph,{
    x0:settled.x,z0:settled.z,x1:settled.x+width*settled.fraction,z1:settled.z+height*settled.fraction,
  },streetScale),[graph,graph?.edges.size,settled,width,height,streetScale]);
  const pin=nav.route?.destination??nav.destination?.point;
  const routePoints=nav.route?.points.map(a=>a.x+","+a.z).join(" ");
  const places:readonly {key:PlaceKey|"quest";point:NavPoint;marker?:NavPoint;label:string}[]=[
    ...NAV_PLACES.filter(place=>place.key!=="fuel"||radar.map?.frame).map(place=>({...place,label:t(`map.${place.key}`)})),
    ...(radar.questPin ? [{key:"quest" as const,point:radar.questPin,label:radar.questPin.label}] : []),
  ];
  const placeLabel=nav.destination?.labelKey?t(`map.${nav.destination.labelKey}`):nav.destination?.label??t("map.waypoint");
  const choosePlace=(place:(typeof places)[number])=>nav.select(place.point,place.key==="quest"?place.label:undefined,
    place.key==="quest"?undefined:place.key);
  const recenter=()=>{
    zoomAnchor.current=p;
    setView(viewport(frame,width,height,Math.max(PLAYER_ZOOM,requestedZoom),p),true);
  };
  function start(e:PointerEvent<SVGSVGElement>) {
    const mat=e.currentTarget.getScreenCTM?.();
    if(e.button!==0 || !mat || mat.a<=0)return;
    if(animation.current!==null) {
      zoomAnchor.current={x:x0+w/2,z:z0+h/2};
      setView(camera,false);
    }
    drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,anchor:{x:x0+w/2,z:z0+h/2},zoom,scale:mat.a,moved:false};
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }
  function move(e:PointerEvent<SVGSVGElement>) {
    const d=drag.current;
    if(!d || d.id!==e.pointerId)return;
    const dx=e.clientX-d.x,dz=e.clientY-d.y;
    if(!d.moved && Math.hypot(dx,dz)<5)return;
    d.moved=true;
    const next=viewport(frame,width,height,d.zoom,{x:d.anchor.x-dx/d.scale,z:d.anchor.z-dz/d.scale});
    zoomAnchor.current={x:next.x+width*next.fraction/2,z:next.z+height*next.fraction/2};
    target.current=next;
    if(panFrame.current===null) panFrame.current=requestAnimationFrame(()=>{
      panFrame.current=null;
      paint(target.current);
    });
  }
  function end(e:PointerEvent<SVGSVGElement>) {
    const d=drag.current;
    if(!d || d.id!==e.pointerId)return;
    drag.current=null;
    if(d.moved) {
      cancelPan();
      paint(target.current);
      setSettled(target.current);
      return;
    }
    const mat=e.currentTarget.getScreenCTM?.();
    if(!mat)return;
    const {x,y:z}=new DOMPoint(e.clientX,e.clientY).matrixTransform(mat.inverse());
    if(x<x0 || x>x0+w || z<z0 || z>z0+h)return;
    if(pin && Math.hypot(pin.x-x,pin.z-z)<15*scale) { nav.clear();return; }
    nav.select({x,z},mapStreetName(graph,{x,z},18));
  }
  function cancelDrag(e:PointerEvent<SVGSVGElement>) {
    if(drag.current?.id!==e.pointerId)return;
    drag.current=null;
    cancelPan();
    paint(target.current);
    setSettled(target.current);
  }
  const zoomFormat=useMemo(()=>new Intl.NumberFormat(i18n.resolvedLanguage,{maximumFractionDigits:1}),[i18n.resolvedLanguage]);
  return <section role="dialog" aria-modal="true" aria-label={t("map.title")} className="saigon-map" style={theme}
    onMouseDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}>
    <svg ref={mapRef} aria-label={t("map.canvas")}
      viewBox={[x0,z0,w,h].join(" ")} className="saigon-map__canvas"
      onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={cancelDrag}>
      <MapArtwork layers={layers} />
      {routePoints && <g fill="none" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none">
        {[{color:BRAND.graphite,width:5.5},{color:BRAND.lavender,width:3.5}].map(({color,width})=>
          <polyline key={color} points={routePoints}
            stroke={color} strokeWidth={width} vectorEffect="non-scaling-stroke" />)}
      </g>}
      {zoom>=LABEL_ZOOM && labels.length>0 && <g data-testid="street-labels" className="saigon-map__street-labels" fontSize={12*scale}>
        {labels.map(({name,x,z,angle})=><text key={name} x={x} y={z} transform={`rotate(${angle} ${x} ${z})`}
          textAnchor="middle" dominantBaseline="central" strokeWidth={3.5*scale}>{name}</text>)}
      </g>}
      <g className="saigon-map__area-labels" fontSize={13*scale}>
        {radar.map?.areaLabels?.filter(q=>q.x>x0+w*.06&&q.x<x0+w*.94&&q.z>z0+h*.05&&q.z<z0+h*.95).map(q=>
          <text key={q.key} x={q.x} y={q.z} textAnchor="middle" dominantBaseline="central" strokeWidth={5*scale}>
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
          <title>{label}</title><circle r="15" fill="transparent"/>
          <circle className="saigon-map__poi-badge" r="11" />
          {key==="fuel" ? <image href={fuelIcon} x={-8.5} y={-8.5} width={17} height={17} aria-hidden="true"/>
            : <Icon x={-6} y={-6} size={12} strokeWidth={1.8} aria-hidden="true" />}
        </g>;
      })}
      {pin && <g transform={`translate(${pin.x},${pin.z}) scale(${scale})`}>
        <path d="M0 0C-2-4-7-8-7-13a7 7 0 0 1 14 0C7-8 2-4 0 0Z" fill={BRAND.lavender} stroke={BRAND.graphite} strokeWidth="1.5"/>
        <circle cy="-13" r="2.1" fill={BRAND.graphite} />
      </g>}
      <g transform={`translate(${p.x},${p.z}) rotate(${radar.headingDeg}) scale(${scale})`} pointerEvents="none">
        <circle r="17" fill={BRAND.lavender} opacity=".15"/>
        <circle r="12" fill={BRAND.graphite} stroke={BRAND.lavender} strokeWidth="1.25" />
        <path d="M0,-8 L5.6,5 L0,2.8 L-5.6,5 Z" fill={BRAND.ivory} />
      </g>
    </svg>
    <div className="saigon-map__actions">
      {nav.destination && <button type="button" className="saigon-map__icon-button" aria-label={t("map.clear")} title={t("map.clear")} onClick={nav.clear}>
        <MapPinOff size={18} aria-hidden="true"/>
      </button>}
      <button type="button" className="saigon-map__icon-button" aria-label={t("map.recenter")} title={t("map.recenter")} onClick={recenter}>
        <LocateFixed size={18} aria-hidden="true"/>
      </button>
      <button type="button" ref={closeRef} className="saigon-map__icon-button" aria-label={t("map.close")} title={t("map.close")} onClick={nav.close}>
        <X size={19} aria-hidden="true"/>
      </button>
    </div>
    <div className="saigon-map__zoom">
      <Plus size={14} aria-hidden="true"/>
      <input type="range" aria-label={t("map.zoom")} aria-valuetext={t("map.zoomValue",{value:zoomFormat.format(requestedZoom)})}
        min={1} max={MAX_ZOOM} step={.1} value={requestedZoom} onChange={e=>setView(viewport(frame,width,height,Number(e.currentTarget.value),zoomAnchor.current),true)} />
      <Minus size={14} aria-hidden="true"/>
    </div>
    <span className="saigon-map__hint">{t("map.dropHint")}</span>
    <span className={nav.destination?"saigon-map__route-status":"sr-only"} aria-live="polite">{nav.destination ? nav.route
      ? t("map.distance",{place:placeLabel,distance:Math.round(nav.route.meters)})
      : t("map.unreachable") : ""}</span>
  </section>;
}
