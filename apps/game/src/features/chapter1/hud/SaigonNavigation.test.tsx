import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyLocale } from "../../../i18n";
import { SaigonNavigation, useSaigonNavigation } from "./SaigonNavigation";
import type { SaigonRadarData } from "./SaigonMinimap";
import { createSaigonMinimapMap } from "./saigonMinimapMap";
import { findSaigonRoute } from "./saigonRoutePlanner";
import type { RoadEdge } from "../../testbus/openworld/traffic/types";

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
    vi.stubGlobal("DOMPoint",class {matrixTransform(){return {x:cursor.x,y:cursor.z};}});
    try {
      Object.defineProperty(svg,"getScreenCTM",{value:()=>({inverse:()=>({})})});
      fireEvent.wheel(svg,{deltaY:-50});
      fireEvent.wheel(svg,{deltaY:-50});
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

  it("does not route against a one-way road or bridge disconnected roads",()=>{
    expect(findSaigonRoute(graph,{x:125,z:-60},{x:2,z:-60})).toBeNull();
    expect(findSaigonRoute(graph,{x:2,z:-60},{x:2,z:80})).toBeNull();
  });
});
