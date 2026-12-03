import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { applyLocale } from "../../../i18n";
import type { PhoneRecordsView } from "../../../game/narrative/selectors";
import type { CartBankContext } from "./CartBankApp";
import { PhoneOverlay } from "./PhoneOverlay";

const RECORDS: PhoneRecordsView = {
  calls: [],
  voicemail: null,
  summaries: [],
  savedContact: null,
  deviceActions: [],
};

function phone(cartBank?: CartBankContext, onClose = vi.fn()) {
  return (
    <PhoneOverlay
      records={RECORDS}
      messages={[]}
      onInspectEvidence={() => undefined}
      onDeviceAction={() => undefined}
      onCallSavedContact={() => undefined}
      onClose={onClose}
      startLocked={false}
      cartBank={cartBank}
    />
  );
}
const button = (name: string) => screen.getByRole("button", { name });
const heading = (name: string) => screen.getByRole("heading", { name });
const openBank = () => fireEvent.click(button("Bank QR"));

describe("the fictional cart bank inside the in-game phone", () => {
  it("launches only the game scanner; shows the recipient only after the world reports a scan", () => {
    const onOpenScanner = vi.fn();
    const onTransfer = vi.fn(() => true);
    const onClose = vi.fn();
    const context = { scanned: false, paid: false, price: 15_000, onOpenScanner, onTransfer };
    const { rerender } = render(phone(context, onClose));
    openBank();
    expect(screen.getByText("ALEX NGUYEN")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Put phone away" })).toBeNull();
    fireEvent.click(button("Scan QR"));
    expect(onOpenScanner).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("LE QUOC KHANH")).toBeNull();
    expect(onTransfer).not.toHaveBeenCalled();

    rerender(phone({ ...context, scanned: true }, onClose));
    expect(document.activeElement).toBe(heading("Review transfer"));
    expect(screen.getByText("LE QUOC KHANH")).toBeTruthy();
    expect(screen.getByText("VCB")).toBeTruthy();
    expect(screen.getByText(/15,000/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Put phone away" })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(onTransfer).not.toHaveBeenCalled();
  });

  it("requires a deliberate demo OTP step before any debit; uses no credentials entry", () => {
    const onTransfer = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
    render(phone({ scanned: true, paid: false, price: 15_000, onOpenScanner: vi.fn(), onTransfer }));
    openBank();
    fireEvent.click(button("Confirm transfer"));
    const otp = heading("Verify transaction");
    expect(document.activeElement).toBe(otp);
    expect(onTransfer).not.toHaveBeenCalled();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Verify transfer" })).toBeNull();

    fireEvent.keyDown(otp, { key: " ", repeat: true });
    expect(screen.queryByRole("button", { name: "Verify transfer" })).toBeNull();
    fireEvent.keyDown(otp, { key: " " });
    const verify = button("Verify transfer");
    expect(document.activeElement).toBe(verify);
    expect(fireEvent.keyDown(verify, { key: "Enter", repeat: true })).toBe(false);
    expect(onTransfer).not.toHaveBeenCalled();

    fireEvent.click(verify);
    expect(screen.getByRole("alert").textContent).toContain("Transfer was not made");
    expect(screen.queryByRole("heading", { name: "Transfer complete" })).toBeNull();
    fireEvent.click(verify);
    expect(heading("Transfer complete")).toBeTruthy();
    expect(screen.getByText("In-game transaction")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Put phone away" })).toBeNull();
    fireEvent.click(verify);
    expect(onTransfer).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("backs out of OTP with no debit and requires a fresh explicit code action", () => {
    const onTransfer = vi.fn(() => true);
    render(phone({ scanned: true, paid: false, price: 15_000, onOpenScanner: vi.fn(), onTransfer }));
    openBank();
    fireEvent.click(button("Confirm transfer"));
    fireEvent.click(button("Use demo code"));
    fireEvent.click(button("Back to transfer"));
    expect(heading("Review transfer")).toBeTruthy();
    fireEvent.click(button("Confirm transfer"));
    expect(button("Use demo code")).toBeTruthy();
    expect(onTransfer).not.toHaveBeenCalled();
  });

  it("uses Vietnamese copy and local currency formatting", () => {
    applyLocale("vi");
    render(phone({ scanned: true, paid: false, price: 15_000, onOpenScanner: vi.fn(), onTransfer: vi.fn() }));
    fireEvent.click(button("Ngân hàng QR"));
    expect(screen.getByText(/15\.000/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Cất điện thoại" })).toBeNull();
    fireEvent.click(button("Xác nhận chuyển tiền"));
    expect(heading("Xác thực giao dịch")).toBeTruthy();
  });

  it("shows the authoritative receipt after reopening and removes the app outside the errand", () => {
    const context = { scanned: true, paid: true, price: 15_000, onOpenScanner: vi.fn(), onTransfer: vi.fn(() => false) };
    const { rerender } = render(phone(context));
    openBank();
    expect(heading("Transfer complete")).toBeTruthy();
    rerender(phone());
    expect(screen.queryByRole("button", { name: "Bank QR" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Transfer complete" })).toBeNull();
    expect(within(screen.getByRole("dialog", { name: "Phone" })).getByRole("button", { name: "Calls" })).toBeTruthy();
    rerender(phone(context));
    expect(button("Bank QR")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Transfer complete" })).toBeNull();
  });
});
