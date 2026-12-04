import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { MobileOrientationBoundary, PORTRAIT_QUERY, PRIMARY_TOUCH_QUERY } from "./MobileOrientationBoundary";

function mockViewport(touch: boolean, portrait: boolean) {
  const flags = new Map<string, boolean>([[PRIMARY_TOUCH_QUERY, touch], [PORTRAIT_QUERY, portrait]]);
  const targets = new Map<string, EventTarget>();
  vi.stubGlobal("matchMedia", (query: string) => {
    if (!targets.has(query)) targets.set(query, new EventTarget());
    const target = targets.get(query)!;
    return { get matches() { return flags.get(query) ?? false; },
      addEventListener: target.addEventListener.bind(target), removeEventListener: target.removeEventListener.bind(target) };
  });
  return (isPortrait: boolean) => act(() => {
    flags.set(PORTRAIT_QUERY, isPortrait);
    targets.get(PORTRAIT_QUERY)?.dispatchEvent(new Event("change"));
  });
}
afterEach(() => vi.unstubAllGlobals());

function TestMenu({ touch }: { touch: boolean }) {
  const [count, setCount] = useState(0);
  return <button onClick={() => setCount(n => n + 1)} data-input={touch ? "touch" : "desktop"}>New Game {count}</button>;
}

it("blocks a portrait game link before the menu mounts, then shows the menu without starting gameplay", () => {
  const rotate = mockViewport(true, true);
  const createMenu = vi.fn(({ touchMode }) => <TestMenu touch={touchMode} />);
  render(<MobileOrientationBoundary>{createMenu}</MobileOrientationBoundary>);
  expect(screen.getByTestId("mobile-rotate-gate")).not.toBeNull();
  expect(createMenu).not.toHaveBeenCalled();
  rotate(false);
  expect(screen.queryByTestId("mobile-rotate-gate")).toBeNull();
  expect(screen.getByRole("button", { name: "New Game 0" }).getAttribute("data-input")).toBe("touch");
});

it("keeps the existing game tree inert while portrait and restores it without remount or state loss", () => {
  const rotate = mockViewport(true, false);
  render(<MobileOrientationBoundary>{({ touchMode }) => <TestMenu touch={touchMode} />}</MobileOrientationBoundary>);
  const button = screen.getByRole("button");
  fireEvent.click(button);
  rotate(true);
  expect(button.parentElement?.hasAttribute("inert")).toBe(true);
  expect(screen.getByTestId("mobile-rotate-gate")).not.toBeNull();
  rotate(false);
  expect(screen.getByRole("button", { name: "New Game 1" })).toBe(button);
  expect(button.parentElement?.hasAttribute("inert")).toBe(false);
});

it("leaves narrow desktop windows unrestricted", () => {
  mockViewport(false, true);
  render(<MobileOrientationBoundary>{({ touchMode }) => <TestMenu touch={touchMode} />}</MobileOrientationBoundary>);
  expect(screen.queryByTestId("mobile-rotate-gate")).toBeNull();
  expect(screen.getByRole("button").getAttribute("data-input")).toBe("desktop");
});
