import { afterEach, describe, expect, it, vi } from "vitest";
import { openResidenceLiftSelector } from "./cityResidenceLiftSelector";
import { RESIDENCE_LEVELS } from "./cityResidencePlan";

const [ground, middle, top, roof] = RESIDENCE_LEVELS;
const key = (code:string, repeat=false) => {
  const event = new KeyboardEvent("keydown", {code, repeat, cancelable:true, bubbles:true});
  document.activeElement?.dispatchEvent(event);
  return event;
};
function open() {
  const onSelect = vi.fn(()=>true), onClose = vi.fn();
  const close = openResidenceLiftSelector({current:ground,title:"Select a floor",hint:"Arrow keys",
    currentLabel:"Current",label:level=>level.label,onSelect,onClose});
  return {close,onSelect,onClose};
}

afterEach(()=>key("Escape"));

describe("in-cabin floor selector",()=>{
  it("starts on the current floor, captures only controls, and confirms the highlighted floor",()=>{
    const {onSelect,onClose}=open();
    const dialog=document.querySelector('[role="dialog"]')!;
    expect(dialog.querySelector('[aria-current="location"]')).toBe(document.activeElement);
    expect(key("ArrowUp").defaultPrevented).toBe(true);
    expect(document.activeElement?.textContent).toBe(middle.label);
    expect(key("ArrowUp").defaultPrevented).toBe(true);
    expect(document.activeElement?.textContent).toBe(top.label);
    key("Enter", true);
    expect(onSelect).not.toHaveBeenCalled();
    key("Enter");
    expect(onSelect).toHaveBeenCalledOnce();
    expect(onSelect).toHaveBeenCalledWith(top);
    expect(onClose).toHaveBeenCalledOnce();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(key("ArrowDown").defaultPrevented).toBe(false);
  });
  it("supports pointer fallback and Escape closes without requesting a ride",()=>{
    const dismissed=open();
    key("ArrowUp");key("ArrowUp");key("ArrowUp");
    expect(document.activeElement?.textContent).toBe(roof.label);
    key("Escape");
    expect(dismissed.onSelect).not.toHaveBeenCalled();
    const mouse=open();
    const buttons=document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button');
    buttons[0].click();
    expect(mouse.onSelect).toHaveBeenCalledWith(roof);
    mouse.close();
    expect(mouse.onClose).toHaveBeenCalledOnce();
  });
});
