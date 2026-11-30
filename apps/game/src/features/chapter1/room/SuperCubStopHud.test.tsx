import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { createSuperCubStopDialogue } from "./chapterSuperCubDialogue";
import { SuperCubStopHud } from "./SuperCubStopHud";

it("shows complete unquoted direct speech before making the cash choice available", () => {
  const commit = vi.fn(() => true);
  const scene = createSuperCubStopDialogue(() => true, () => true, commit);
  scene.open();
  const draw = () => <SuperCubStopHud language="vi" dialogue={scene.dialogue!} onSelectReply={scene.choose} />;
  const view = render(draw());
  const fullLine = "Tới đây thôi em. Hẻm nhỏ quá, xe vô không được. Đưa anh thêm ba chục, anh chạy vòng ra cổng chợ cho.";
  expect(screen.getByTestId("super-cub-direct-subtitle").textContent).toBe(fullLine);
  expect(screen.queryByRole("button", { name: /Trả thêm/ })).toBeNull();
  scene.step(4.3);
  view.rerender(draw());
  expect(screen.getByTestId("super-cub-direct-subtitle").textContent).toBe(fullLine);
  fireEvent.click(screen.getByRole("button", { name: /Trả thêm/ }));
  expect(commit).toHaveBeenCalledExactlyOnceWith("pay-extra");
  view.rerender(draw());
  expect(screen.getByTestId("super-cub-direct-subtitle").textContent).toBe("Rồi, để anh đưa em đi nốt đoạn còn lại.");
});

it("uses unnumbered replies and preserves ArrowDown + Enter selection", () => {
  const commit = vi.fn(() => true);
  const scene = createSuperCubStopDialogue(() => true, () => true, commit);
  scene.open();
  scene.step(4.3);
  render(<SuperCubStopHud language="vi" dialogue={scene.dialogue!} onSelectReply={scene.choose} />);
  expect(screen.getByTestId("cinema-reply-list").querySelector("kbd")).toBeNull();
  fireEvent.keyDown(window, { code: "ArrowDown" });
  fireEvent.keyDown(window, { code: "Enter" });
  expect(commit).toHaveBeenCalledExactlyOnceWith("pay-extra");
});
