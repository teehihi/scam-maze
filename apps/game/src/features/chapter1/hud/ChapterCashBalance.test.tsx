import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChapterCashBalance } from "./ChapterCashBalance";

const amount = () => Number(screen.getByTestId("chapter-cash-amount").textContent?.replace(/[^0-9-]/g, ""));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Chapter cash reward presentation", () => {
  it("shows initial cash without animation, rolls from the existing balance, then clears the signed gain", () => {
    vi.useFakeTimers();
    const { rerender } = render(<ChapterCashBalance cash={2_500_000}/>);
    expect(amount()).toBe(2_500_000);
    expect(screen.queryByTestId("chapter-cash-gain")).toBeNull();
    rerender(<ChapterCashBalance cash={2_680_000}/>);
    expect(amount()).toBe(2_500_000);
    expect(screen.getByTestId("chapter-cash-gain").textContent?.replace(/[^+0-9]/g, "")).toBe("+180000");
    act(() => vi.advanceTimersByTime(330));
    expect(amount()).toBeGreaterThan(2_500_000);
    expect(amount()).toBeLessThan(2_680_000);
    act(() => vi.advanceTimersByTime(500));
    expect(amount()).toBe(2_680_000);
    act(() => vi.advanceTimersByTime(330));
    expect(screen.queryByTestId("chapter-cash-gain")).toBeNull();
  });

  it("commits a debit immediately and cancels an in-flight credit presentation", () => {
    vi.useFakeTimers();
    const { rerender } = render(<ChapterCashBalance cash={500_000}/>);
    rerender(<ChapterCashBalance cash={630_000}/>);
    act(() => vi.advanceTimersByTime(100));
    rerender(<ChapterCashBalance cash={242_000}/>);
    expect(amount()).toBe(242_000);
    expect(screen.queryByTestId("chapter-cash-gain")).toBeNull();
    act(() => vi.advanceTimersByTime(2000));
    expect(amount()).toBe(242_000);
  });

  it("rolls down on a new dog bite, flashes red and clears the signed loss", () => {
    vi.useFakeTimers();
    const { rerender } = render(<ChapterCashBalance cash={2_500_000} dogDebitSeq={4}/>);
    expect(screen.queryByTestId("chapter-cash-loss")).toBeNull();
    rerender(<ChapterCashBalance cash={2_144_556} dogDebitSeq={5}/>);
    expect(amount()).toBe(2_500_000);
    expect(screen.getByTestId("resource-cash").getAttribute("data-change")).toBe("loss");
    expect(screen.getByTestId("chapter-cash-loss").textContent?.replace(/[^−0-9]/g, "")).toBe("−355444");
    act(() => vi.advanceTimersByTime(200));
    expect(amount()).toBeLessThan(2_500_000);
    expect(amount()).toBeGreaterThan(2_144_556);
    act(() => vi.advanceTimersByTime(1000));
    expect(amount()).toBe(2_144_556);
    expect(screen.queryByTestId("chapter-cash-loss")).toBeNull();
  });

  it("restarts the outline, rolling number and floating reward on a new gain", () => {
    vi.useFakeTimers();
    const { container, rerender } = render(<ChapterCashBalance cash={500_000}/>);
    rerender(<ChapterCashBalance cash={630_000}/>);
    const firstOutline = container.querySelector(".chapter-cash-gain-outline");
    const firstNumber = screen.getByTestId("chapter-cash-amount");
    const firstDelta = screen.getByTestId("chapter-cash-gain");
    rerender(<ChapterCashBalance cash={750_000}/>);
    expect(firstOutline).not.toBeNull();
    expect(firstOutline?.isConnected).toBe(false);
    expect(firstNumber.isConnected).toBe(false);
    expect(firstDelta.isConnected).toBe(false);
    expect(container.querySelectorAll(".chapter-cash-gain-outline")).toHaveLength(1);
    expect(screen.getByTestId("chapter-cash-gain").textContent?.replace(/[^+0-9]/g, "")).toBe("+120000");
  });

  it("keeps the reward text but skips rolling numbers with reduced motion", () => {
    vi.useFakeTimers();
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true })));
    const { rerender } = render(<ChapterCashBalance cash={500_000}/>);
    rerender(<ChapterCashBalance cash={630_000}/>);
    expect(amount()).toBe(630_000);
    expect(screen.getByTestId("chapter-cash-gain").textContent?.replace(/[^+0-9]/g, "")).toBe("+130000");
  });
});
