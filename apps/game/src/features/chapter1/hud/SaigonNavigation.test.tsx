import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SaigonNavigation, useSaigonNavigation } from "./SaigonNavigation";
import type { SaigonRadarData } from "./SaigonMinimap";
import { createSaigonMinimapMap } from "./saigonMinimapMap";
import { findSaigonRoute } from "./saigonRoutePlanner";
import type { RoadEdge } from "../../testbus/openworld/traffic/types";

const east = {id:"e", streetName:"Đường 3/2 (Tây → Đông)", start:{x:0,z:-60},end:{x:148,z:-60},length:148,outgoingTurns:[]} as unknown as RoadEdge;
const disconnected = {id:"other",streetName:"Pasteur",start:{x:-100,z:80},end:{x:100,z:80},length:200,outgoingTurns:[]} as unknown as RoadEdge;
const graph={edges:new Map([[east.id,east],[disconnected.id,disconnected]]),turns:new Map()};
const radar:SaigonRadarData={position:{x:2,z:-60},headingDeg:90,
  map:createSaigonMinimapMap(undefined,null,[],false,graph)};

function StreetMap() {
  const nav=useSaigonNavigation(radar,true);
  return <>{nav.open&&<SaigonNavigation radar={radar} nav={nav} />}
    {nav.route&&<output data-testid="active-route">{Math.round(nav.route.meters)}</output>}</>;
}

describe("Saigon map waypoint",()=>{
  it("opens with M, marks the named destination, keeps the route when closed, and clears it",()=>{
    render(<StreetMap />);
    fireEvent.keyDown(window,{code:"KeyR"});
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.keyDown(window,{code:"KeyM"});
    expect(screen.getByRole("dialog",{name:"Bản đồ Sài Gòn"})).toBeTruthy();
    expect(screen.getByRole("heading",{name:"Đường 3/2"})).toBeTruthy();
    expect(screen.queryByTestId("street-labels")).toBeNull();
    const svg=screen.getByLabelText(/Đường phố, vị trí người chơi/) as unknown as SVGSVGElement;
    Object.defineProperty(svg,"getScreenCTM",{value:()=>({a:1,inverse:()=>({})})});
    const old=globalThis.DOMPoint;
    globalThis.DOMPoint=class { constructor(public x:number,public y:number){} matrixTransform(){return this;} } as unknown as typeof DOMPoint;
    const pointer=(type:string)=>fireEvent(svg,new MouseEvent(type,{clientX:120,clientY:-60,button:0,bubbles:true}));
    pointer("pointerdown");pointer("pointerup");
    expect(screen.getByTestId("active-route").textContent).toBe("118");
    fireEvent.keyDown(window,{code:"Escape"});
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("active-route")).toBeTruthy();
    fireEvent.keyDown(window,{code:"KeyM"});
    const reopen=screen.getByLabelText(/Đường phố, vị trí người chơi/);
    Object.defineProperty(reopen,"getScreenCTM",{value:()=>({a:1,inverse:()=>({})})});
    for (const type of ["pointerdown","pointerup"]) fireEvent(reopen,new MouseEvent(type,{clientX:120,clientY:-60,button:0,bubbles:true}));
    globalThis.DOMPoint=old;
    expect(screen.queryByTestId("active-route")).toBeNull();
  });

  it("shows nearby named streets only after zooming in",()=>{
    render(<StreetMap/>);
    fireEvent.keyDown(window,{code:"KeyM"});
    expect(screen.queryByTestId("street-labels")).toBeNull();
    fireEvent.change(screen.getByRole("slider"),{target:{value:"5"}});
    expect(screen.getByTestId("street-labels").textContent).toContain("Đường 3/2");
    fireEvent.click(screen.getByRole("button",{name:"Đóng bản đồ"}));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("does not route against a one-way road or bridge disconnected roads",()=>{
    expect(findSaigonRoute(graph,{x:125,z:-60},{x:2,z:-60})).toBeNull();
    expect(findSaigonRoute(graph,{x:2,z:-60},{x:2,z:80})).toBeNull();
  });
});
