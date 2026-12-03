import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { StreetCartDialogue } from "./StreetCartDialogue";

it("uses the chapter reply list with keyboard and click, preserving the receipt and wallet outcome", () => {
  const choose = vi.fn();
  const view = render(<StreetCartDialogue locale="vi" turn="order" insufficient={false} choose={choose} />);
  const order = within(screen.getByRole("list", { name: "Câu trả lời" })).getAllByRole("button");
  expect(order).toHaveLength(3);
  expect(order.every((button) => button.textContent?.includes("15.000"))).toBe(true);
  expect(order[0].textContent).toContain("Cà phê sữa đá");
  fireEvent.keyDown(window, { code: "Enter", repeat: true });
  expect(choose).not.toHaveBeenCalled();
  fireEvent.keyDown(window, { code: "Digit1" });
  expect(choose).toHaveBeenLastCalledWith("order", "milk");
  fireEvent.keyDown(window, { code: "Digit3" });
  expect(choose).toHaveBeenLastCalledWith("order", "bac-xiu");
  fireEvent.keyDown(window, { code: "ArrowDown" });
  fireEvent.keyDown(window, { code: "Enter" });
  expect(choose).toHaveBeenLastCalledWith("order", "black");
  view.rerender(<StreetCartDialogue locale="en" turn="serve" drink="black" insufficient={false} choose={choose} />);
  expect(screen.getByText(/One iced black coffee, please/)).toBeTruthy();
  view.rerender(<StreetCartDialogue locale="vi" turn="check-payment" insufficient choose={choose} />);
  expect(screen.getByTestId("street-cart-receipt").textContent).toContain("Biên lai trong game");
  expect(screen.getByRole("alert").textContent).toContain("Không đủ tiền");
  fireEvent.click(within(screen.getByRole("list", { name: "Câu trả lời" })).getByRole("button"));
  expect(choose).toHaveBeenLastCalledWith("check-payment", undefined);
  view.rerender(<StreetCartDialogue locale="vi" turn="cash-twice" insufficient={false} choose={choose} />);
  expect(screen.queryByRole("list")).toBeNull();
  expect(screen.queryByText(/Tổng trừ trong ví game|Total from in-game wallet/)).toBeNull();
  fireEvent.keyDown(window, { code: "KeyE" });
  expect(choose).toHaveBeenLastCalledWith("cash-twice", undefined);
});

it("lets the vendor inspect the placard before putting up the cash choice", () => {
  const choose = vi.fn();
  const view = render(<StreetCartDialogue locale="en" turn="question" inspectionPending insufficient={false} choose={choose} />);
  expect(screen.queryByText(/another sticker over my code/)).toBeNull();
  expect(screen.queryByRole("button", { name: /pay cash/i })).toBeNull();
  fireEvent.keyDown(window, { code: "Digit1" });
  expect(choose).not.toHaveBeenCalled();
  view.rerender(<StreetCartDialogue locale="en" turn="question" insufficient={false} choose={choose} />);
  expect(screen.getByText(/another sticker over my code/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /pay cash/i }));
  expect(choose).toHaveBeenCalledWith("question", undefined);
});
