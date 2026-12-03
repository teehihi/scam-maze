import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LayeredMenuBackdrop, shouldUseMenuCapture } from "./LayeredMenuBackdrop";

describe("menu-only lightweight capture", () => {
  it("matches primary-touch or low; keeps desktop medium/high 3D", () => {
    for (const quality of ["low","medium","high"] as const) expect(shouldUseMenuCapture(quality,true)).toBe(true);
    expect(shouldUseMenuCapture("low",false)).toBe(true);
    expect(shouldUseMenuCapture("medium",false)).toBe(false);
    expect(shouldUseMenuCapture("high",false)).toBe(false);
  });
  it("waits for both unique layers, never holds the menu on a failed image", () => {
    const ready=vi.fn();
    const {container}=render(<LayeredMenuBackdrop paused={false} motion="on" onReady={ready}/>);
    const [far,near]=container.querySelectorAll("img");
    fireEvent.load(near);fireEvent.load(near);expect(ready).not.toHaveBeenCalled();
    fireEvent.error(far);fireEvent.load(far);expect(ready).toHaveBeenCalledTimes(1);
  });
});
