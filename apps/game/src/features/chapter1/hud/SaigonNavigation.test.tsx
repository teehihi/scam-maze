import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyLocale } from "../../../i18n";
import { SaigonNavigation, useSaigonNavigation } from "./SaigonNavigation";
import type { SaigonRadarData } from "./SaigonMinimap";
import { createSaigonMinimapMap } from "./saigonMinimapMap";
import { findSaigonRoute } from "./saigonRoutePlanner";
import * as routePlanner from "./saigonRoutePlanner";
import { SaigonRoadGraph } from "../../testbus/openworld/traffic/roadGraph";
import type { RoadEdge, TurnArc } from "../../testbus/openworld/traffic/types";

const east = {id:"e", streetName:"Đường 3/2 (Tây → Đông)", start:{x:0,z:-60},end:{x:168,z:-60},length:168,outgoingTurns:[]} as unknown as RoadEdge;
const disconnected = {id:"other",streetName:"Pasteur",start:{x:-100,z:80},end:{x:100,z:80},length:200,outgoingTurns:[]} as unknown as RoadEdge;
const graph={edges:new Map([[east.id,east],[disconnected.id,disconnected]]),turns:new Map()};
const radar:SaigonRadarData={position:{x:2,z:-60},headingDeg:90,
  map:{...createSaigonMinimapMap(undefined,null,[],false,graph),frame:{x0:-300,x1:360,z0:-490,z1:120}}};

function StreetMap() {
  const nav=useSaigonNavigation(radar,true);
  return <>{nav.open&&<SaigonNavigation radar={radar} nav={nav} />}
    {nav.route&&<output data-testid="active-route">{Math.round(nav.route.meters)}</output>}</>;
}

const motion=vi.hoisted(()=>({reduced:true}));
vi.mock("../../../components/ui/useReducedMotion",()=>({useReducedMotion:()=>motion.reduced}));
beforeEach(()=>{motion.reduced=true;applyLocale("vi");});
afterEach(()=>{vi.restoreAllMocks();applyLocale("en");});

describe("Saigon map waypoint",()=>{
  it("opens with M, marks the named destination, keeps the route when closed, and clears it",()=>{
    render(<StreetMap />);
    fireEvent.keyDown(window,{code:"KeyR"});
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.keyDown(window,{code:"KeyM"});
    expect(screen.getByRole("dialog",{name:"Bản đồ Sài Gòn"})).toBeTruthy();
    expect(screen.queryByRole("heading",{name:"Đường 3/2"})).toBeNull();
    expect(screen.queryByText("Vị trí hiện tại")).toBeNull();
    expect(screen.getByTestId("street-labels").textContent).toContain("Đường 3/2");
    fireEvent.change(screen.getByRole("slider"),{target:{value:"1"}});
    expect(screen.queryByTestId("street-labels")).toBeNull();
    const svg=screen.getByLabelText(/Đường phố, vị trí người chơi/) as unknown as SVGSVGElement;
    Object.defineProperty(svg,"getScreenCTM",{value:()=>({a:1,inverse:()=>({})})});
    const old=globalThis.DOMPoint;
    globalThis.DOMPoint=class { x:number; y:number; constructor(x:number,y:number){this.x=x;this.y=y;} matrixTransform(){return this;} } as unknown as typeof DOMPoint;
    const pointer=(type:string)=>fireEvent(svg,new MouseEvent(type,{clientX:120,clientY:-60,button:0,bubbles:true}));
    pointer("pointerdown");pointer("pointerup");
    expect(screen.getByTestId("active-route").textContent).toBe("118");
    fireEvent.keyDown(window,{code:"Escape"});
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("active-route")).toBeTruthy();
    fireEvent.keyDown(window,{code:"KeyM"});
    fireEvent.change(screen.getByRole("slider"),{target:{value:"1"}});
    const reopen=screen.getByLabelText(/Đường phố, vị trí người chơi/);
    Object.defineProperty(reopen,"getScreenCTM",{value:()=>({a:1,inverse:()=>({})})});
    for (const type of ["pointerdown","pointerup"]) fireEvent(reopen,new MouseEvent(type,{clientX:120,clientY:-60,button:0,bubbles:true}));
    globalThis.DOMPoint=old;
    expect(screen.queryByTestId("active-route")).toBeNull();
  });

  it("shows nearby named streets only after zooming in",()=>{
    render(<StreetMap/>);
    fireEvent.keyDown(window,{code:"KeyM"});
    expect(screen.getByRole("slider")).toHaveProperty("value","4");
    fireEvent.change(screen.getByRole("slider"),{target:{value:"1"}});
    expect(screen.queryByTestId("street-labels")).toBeNull();
    fireEvent.change(screen.getByRole("slider"),{target:{value:"5"}});
    expect(screen.getByTestId("street-labels").textContent).toContain("Đường 3/2");
    fireEvent.click(screen.getByRole("button",{name:"Đóng bản đồ"}));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("localizes controls and routes to a preset without changing proper street names",()=>{
    applyLocale("en");
    render(<StreetMap/>);
    fireEvent.keyDown(window,{code:"KeyM"});
    expect(screen.getByRole("dialog",{name:"Saigon map"})).toBeTruthy();
    expect(screen.getByTestId("street-labels").textContent).toContain("Đường 3/2");
    fireEvent.change(screen.getByRole("slider",{name:"Map zoom"}),{target:{value:"2"}});
    expect(screen.queryByRole("button",{name:/Uncle Long/})).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"Route to VinFast"}));
    expect(screen.getByTestId("active-route").textContent).toBe("151");
    expect(screen.getByText("VinFast · 151 m")).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:"Remove pin"}));
    expect(screen.queryByTestId("active-route")).toBeNull();
  });

  it("zooms both ways with the wheel",()=>{
    render(<StreetMap/>);
    fireEvent.keyDown(window,{code:"KeyM"});
    const slider=screen.getByRole("slider") as HTMLInputElement;
    const svg=screen.getByLabelText(/Đường phố, vị trí người chơi/);
    fireEvent.wheel(svg,{deltaY:-100});
    expect(Number(slider.value)).toBeGreaterThan(4);
    fireEvent.wheel(svg,{deltaY:200});
    expect(Number(slider.value)).toBeLessThan(4);
  });

  it("eases bursts of trackpad input without losing wheel deltas or moving the cursor anchor",()=>{
    motion.reduced=false;
    let nextFrame:FrameRequestCallback|undefined;
    const request=vi.spyOn(window,"requestAnimationFrame").mockImplementation(callback=>{nextFrame=callback;return 1;});
    const cancel=vi.spyOn(window,"cancelAnimationFrame").mockImplementation(()=>{nextFrame=undefined;});
    vi.spyOn(performance,"now").mockReturnValue(1000);
    render(<StreetMap/>);
    fireEvent.keyDown(window,{code:"KeyM"});
    const svg=screen.getByLabelText(/Đường phố, vị trí người chơi/);
    const box=()=>svg.getAttribute("viewBox")!.split(" ").map(Number);
    const [x,z,w,h]=box();
    const rx=.33,rz=.65;
    const cursor={x:x+rx*w,z:z+rz*h};
    const rect=vi.spyOn(svg,"getBoundingClientRect").mockReturnValue(new DOMRect(20,30,660,610));
    const atCursor={clientX:20+660*rx,clientY:30+610*rz};
    const svgMatrix=vi.fn(()=>({inverse:()=>({})}));
    try {
      Object.defineProperty(svg,"getScreenCTM",{value:svgMatrix});
      fireEvent.wheel(svg,{deltaY:-50,...atCursor});
      fireEvent.wheel(svg,{deltaY:-50,...atCursor});
      expect(rect).toHaveBeenCalledTimes(1);
      expect(svgMatrix).not.toHaveBeenCalled();
      expect(request).toHaveBeenCalledTimes(1);
      expect(box()[2]).toEqual(w);
      const tick=(time:number)=>act(()=>{const callback=nextFrame;nextFrame=undefined;callback!(time);});
      tick(1040);
      const [xMid,zMid,wMid,hMid]=box();
      expect(wMid).toBeLessThan(w);
      expect(wMid).toBeGreaterThan(w*Math.exp(-.25));
      expect(xMid+wMid*rx).toBeCloseTo(cursor.x);
      expect(zMid+hMid*rz).toBeCloseTo(cursor.z);
      tick(1150);
      const [xEnd,zEnd,wEnd,hEnd]=box();
      expect(wEnd).toBeCloseTo(w*Math.exp(-.25));
      expect(xEnd+wEnd*rx).toBeCloseTo(cursor.x);
      expect(zEnd+hEnd*rz).toBeCloseTo(cursor.z);
      fireEvent.wheel(svg,{deltaY:50});
      fireEvent.keyDown(window,{code:"Escape"});
      expect(cancel).toHaveBeenCalled();
      expect(nextFrame).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("coalesces pan events and only settles street labels on release",()=>{
    const calculate=vi.spyOn(routePlanner,"mapStreetLabels");
    let frame:FrameRequestCallback|undefined;
    const request=vi.spyOn(window,"requestAnimationFrame").mockImplementation(callback=>{frame=callback;return 1;});
    render(<StreetMap/>);
    fireEvent.keyDown(window,{code:"KeyM"});
    const svg=screen.getByLabelText(/Đường phố, vị trí người chơi/);
    Object.defineProperty(svg,"getScreenCTM",{value:()=>({a:1})});
    const box=()=>svg.getAttribute("viewBox")!.split(" ").map(Number);
    const [x]=box();
    const before=calculate.mock.calls.length;
    const pointer=(type:string,clientX:number)=>fireEvent(svg,new MouseEvent(type,{clientX,clientY:30,button:0,bubbles:true}));
    pointer("pointerdown",120);
    pointer("pointermove",128);
    pointer("pointermove",140);
    expect(request).toHaveBeenCalledTimes(1);
    expect(box()[0]).toBe(x);
    act(()=>frame!(1000));
    expect(box()[0]).toBeCloseTo(x-20);
    expect(calculate).toHaveBeenCalledTimes(before);
    pointer("pointerup",140);
    expect(calculate).toHaveBeenCalledTimes(before+1);
    expect(screen.queryByTestId("active-route")).toBeNull();
  });

  it("uses the short Lý Thái Tổ connection on foot at Chợ Lớn without changing the vehicle route",()=>{
    const roads=new SaigonRoadGraph();
    const start={x:2,z:-139}, goal={x:-4.4,z:-83.6};
    const walk=findSaigonRoute(roads,start,goal,"walk");
    const vehicle=findSaigonRoute(roads,start,goal,"vehicle");
    expect(vehicle?.meters).toBeCloseTo(164.4,1);
    expect(walk?.meters).toBeCloseTo(53.4,1);
    expect(walk?.points.length).toBeGreaterThan(2);
    expect(walk?.points.every(({x})=>Math.abs(x+3.2)<.01)).toBe(true);
    expect(walk?.points[0].z).toBeCloseTo(-138.2);
    expect(walk?.destination.z).toBeCloseTo(-84.8);
  });

  it("walks an authored turn backwards then takes an outgoing connection",()=>{
    const a={id:"a",start:{x:0,z:0},end:{x:100,z:0},length:100,outgoingTurns:["ab","ac"]} as unknown as RoadEdge;
    const b={id:"b",start:{x:105,z:5},end:{x:205,z:5},length:100,outgoingTurns:[]} as unknown as RoadEdge;
    const c={id:"c",start:{x:100,z:-5},end:{x:100,z:-105},length:100,outgoingTurns:[]} as unknown as RoadEdge;
    const arc=(to:RoadEdge,mid:RoadEdge["start"],length:number)=>({
      fromEdgeId:a.id,toEdgeId:to.id,length,lut:[a.end,mid,to.start],
    }) as TurnArc;
    const roads={edges:new Map([a,b,c].map(e=>[e.id,e])),turns:new Map([
      ["ab",arc(b,{x:104,z:1},Math.SQRT2*Math.sqrt(17))],["ac",arc(c,{x:100,z:-2},5)],
    ])};
    const start={x:185,z:5},goal={x:100,z:-90};
    expect(findSaigonRoute(roads,start,goal,"vehicle")).toBeNull();
    const walk=findSaigonRoute(roads,start,goal,"walk");
    expect(walk?.points).toContainEqual({x:104,z:1});
    expect(walk?.points).toContainEqual({x:100,z:-2});
    expect(walk?.meters).toBeCloseTo(170+2*Math.sqrt(17));
  });

  it("does not route against a one-way road or bridge disconnected roads",()=>{
    expect(findSaigonRoute(graph,{x:125,z:-60},{x:2,z:-60})).toBeNull();
    expect(findSaigonRoute(graph,{x:2,z:-60},{x:2,z:80})).toBeNull();
    expect(findSaigonRoute(graph,{x:125,z:-60},{x:2,z:-60},"walk")?.meters).toBe(123);
    expect(findSaigonRoute(graph,{x:2,z:-60},{x:2,z:80},"walk")).toBeNull();
  });
});
