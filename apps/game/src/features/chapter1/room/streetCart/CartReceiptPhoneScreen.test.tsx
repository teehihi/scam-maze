import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { applyLocale } from "../../../../i18n";
import { createPhoneScreenSink } from "../../call/phoneScreenSink";
import { CartReceiptPhoneScreen } from "./CartReceiptPhoneScreen";

it("projects the localized read-only receipt only once the held phone publishes a screen position", () => {
  act(() => applyLocale("en"));
  const sink = createPhoneScreenSink();
  const { rerender } = render(<CartReceiptPhoneScreen screenSink={sink} modelAllowed />);
  const receipt = screen.getByTestId("cart-held-receipt");
  expect(receipt.className).toContain("pointer-events-none");
  const host = within(receipt).getByTestId("phone-screen-host");
  expect(host.dataset.mode).toBe("pending");

  act(() => sink.publish({ left: 780, top: 80, width: 110, height: 230 }));
  expect(host.dataset.mode).toBe("model");
  expect(host.style.transform).toBe("translate(780px, 80px)");
  expect(screen.getByRole("group", { name: "Recipient details" })).toBe(receipt);
  expect(within(host).getByText("Transfer complete")).toBeTruthy();
  expect(within(host).queryByRole("button", { hidden: true })).toBeNull();

  act(() => applyLocale("vi"));
  fireEvent.resize(window);
  expect(within(host).getByText("Chuyển tiền thành công")).toBeTruthy();
  rerender(<CartReceiptPhoneScreen screenSink={sink} modelAllowed={false} />);
  expect(host.dataset.mode).toBe("fallback");
});
