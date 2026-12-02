import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyLocale } from "../../../i18n";
import { ComfortContext } from "../comfort/ComfortProvider";
import { ChapterCashBalance } from "./ChapterCashBalance";

const amount = () => Number(screen.getByTestId("chapter-cash-amount").dataset.amount);
const deltaText = (sign: "gain" | "loss") =>
  screen.getByTestId(`chapter-cash-${sign}`).textContent?.replace(/[^+−0-9]/g, "");
const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Chapter cash reels", () => {
  it("shows the initial exact total, then rolls the changing digits upward on a gain", () => {
    vi.useFakeTimers();
    const { container, rerender } = render(<ChapterCashBalance cash={2_500_000} />);
    expect(amount()).toBe(2_500_000);
    expect(container.querySelector("[data-cash-reel]")).toBeNull();
    expect(screen.queryByTestId("chapter-cash-gain")).toBeNull();
    rerender(<ChapterCashBalance cash={2_680_000} />);
    expect(amount()).toBe(2_500_000);
    expect(deltaText("gain")).toBe("+180000");
    expect(within(screen.getByTestId("resource-cash")).getByRole("status").textContent).toBe("2,680,000 VND");
    advance(330);
    expect(amount()).toBeGreaterThan(2_500_000);
    expect(amount()).toBeLessThan(2_680_000);
    expect(container.querySelector("[data-cash-reel=up]")).not.toBeNull();
    expect(within(screen.getByTestId("resource-cash")).getByRole("status").textContent).toBe("2,680,000 VND");
    advance(610);
    expect(amount()).toBe(2_680_000);
    advance(350);
    expect(screen.queryByTestId("chapter-cash-gain")).toBeNull();
    expect(container.querySelector("[data-cash-reel]")).toBeNull();
  });

  it("rolls normal fare and payment losses downward, not just a dog bite", () => {
    vi.useFakeTimers();
    const { container, rerender } = render(<ChapterCashBalance cash={500_000} />);
    rerender(<ChapterCashBalance cash={242_000} />);
    expect(amount()).toBe(500_000);
    expect(screen.getByTestId("resource-cash").getAttribute("data-change")).toBe("loss");
    expect(deltaText("loss")).toBe("−258000");
    advance(200);
    expect(amount()).toBeGreaterThan(242_000);
    expect(amount()).toBeLessThan(500_000);
    expect(container.querySelector("[data-cash-reel=down]")).not.toBeNull();
    advance(1100);
    expect(amount()).toBe(242_000);
    expect(screen.queryByTestId("chapter-cash-loss")).toBeNull();
  });

  it("interrupts a credit without replaying its delayed updates or counting upward on a loss", () => {
    vi.useFakeTimers();
    const { rerender } = render(<ChapterCashBalance cash={500_000} />);
    rerender(<ChapterCashBalance cash={660_000} />);
    // Settle a loss before the first credit frame paints; both transactions already hit the ledger.
    rerender(<ChapterCashBalance cash={620_000} />);
    expect(amount()).toBe(660_000);
    expect(screen.queryByTestId("chapter-cash-gain")).toBeNull();
    expect(deltaText("loss")).toBe("−40000");
    advance(160);
    expect(amount()).toBeLessThan(660_000);
    expect(amount()).toBeGreaterThan(620_000);
    advance(2000);
    expect(amount()).toBe(620_000);
  });

  it("continues from the visible balance on a second gain and restarts signed feedback", () => {
    vi.useFakeTimers();
    const { container, rerender } = render(<ChapterCashBalance cash={500_000} />);
    rerender(<ChapterCashBalance cash={630_000} />);
    advance(110);
    const before = amount();
    const firstOutline = container.querySelector(".chapter-cash-outline");
    const firstDelta = screen.getByTestId("chapter-cash-gain");
    rerender(<ChapterCashBalance cash={750_000} />);
    expect(amount()).toBe(before);
    expect(firstOutline?.isConnected).toBe(false);
    expect(firstDelta.isConnected).toBe(false);
    expect(container.querySelectorAll(".chapter-cash-outline")).toHaveLength(1);
    expect(deltaText("gain")).toBe("+120000");
    advance(1000);
    expect(amount()).toBe(750_000);
  });

  it("handles a negative balance with Vietnamese digit grouping and unit", () => {
    vi.useFakeTimers();
    applyLocale("vi");
    const { rerender } = render(<ChapterCashBalance cash={2_000} />);
    rerender(<ChapterCashBalance cash={-17_000} />);
    advance(1000);
    expect(amount()).toBe(-17_000);
    expect(within(screen.getByTestId("resource-cash")).getByRole("status").textContent).toBe("-17.000 VNĐ");
  });

  it("settles immediately and keeps signed feedback when the OS requests reduced motion", () => {
    vi.useFakeTimers();
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true, addEventListener() {}, removeEventListener() {} })));
    const { container, rerender } = render(<ChapterCashBalance cash={500_000} />);
    rerender(<ChapterCashBalance cash={630_000} />);
    expect(amount()).toBe(630_000);
    expect(deltaText("gain")).toBe("+130000");
    expect(container.querySelector("[data-cash-reel]")).toBeNull();
    expect(screen.getByTestId("resource-cash").dataset.reducedMotion).toBe("true");
  });

  it("respects the game motion preference even when it is enabled during a reel", () => {
    vi.useFakeTimers();
    const renderWallet = (cash: number, reducedMotion: boolean) => (
      <ComfortContext.Provider value={{ reducedMotion, reducedStress: false, subtitlesEnabled: true }}>
        <ChapterCashBalance cash={cash} />
      </ComfortContext.Provider>
    );
    const { container, rerender } = render(renderWallet(500_000, false));
    rerender(renderWallet(330_000, false));
    advance(220);
    expect(container.querySelector("[data-cash-reel=down]")).not.toBeNull();
    rerender(renderWallet(330_000, true));
    expect(amount()).toBe(330_000);
    expect(deltaText("loss")).toBe("−170000");
    expect(container.querySelector("[data-cash-reel]")).toBeNull();
  });
});
