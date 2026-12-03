import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { StreetCartScanner } from "./StreetCartScanner";

it("uses game aiming controls without stealing the player's walking keys", () => {
  const onAim = vi.fn();
  const onClose = vi.fn();
  const walk = vi.fn();
  window.addEventListener("keydown", walk);
  try {
    const view = render(<StreetCartScanner vi aligned={false} onAim={onAim} onClose={onClose} />);
    expect(screen.getByText("Đưa mã vào giữa khung")).toBeTruthy();
    fireEvent.keyDown(window, { key: "w", code: "KeyW" });
    expect(walk).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: "ArrowRight", code: "ArrowRight" });
    expect(onAim).toHaveBeenCalledWith(12, 0);
    expect(walk).toHaveBeenCalledTimes(1);
    view.rerender(<StreetCartScanner vi aligned onAim={onAim} onClose={onClose} />);
    expect(screen.getByText("Đang nhận diện mã…")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  } finally { window.removeEventListener("keydown", walk); }
});
