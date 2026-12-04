import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LayeredMenuBackdrop } from "./LayeredMenuBackdrop";

describe("menu-only lightweight capture", () => {
  it("renders two animated image layers, never a canvas", () => {
    const {container} = render(<LayeredMenuBackdrop paused={false} motion="off" onReady={vi.fn()} />);
    expect(container.querySelectorAll("img")).toHaveLength(2);
    expect(container.querySelector("canvas")).toBeNull();
  });
  it("waits for both unique layers, never holds the menu on a failed image", () => {
    const ready=vi.fn();
    const {container}=render(<LayeredMenuBackdrop paused={false} motion="on" onReady={ready}/>);
    const [far,near]=container.querySelectorAll("img");
    fireEvent.load(near);fireEvent.load(near);expect(ready).not.toHaveBeenCalled();
    fireEvent.error(far);fireEvent.load(far);expect(ready).toHaveBeenCalledTimes(1);
  });
});
