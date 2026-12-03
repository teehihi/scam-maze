import { useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../../../../app/settingsStorage";
import { LAST_SUBMISSION_SCENARIO } from "../../../../game/narrative/chapter1/lastSubmission";
import { chapterReducer, createInitialState } from "../../../../game/narrative/reducer";
import { CART_PRICE } from "../../../../game/narrative/streetCartLedger";
import { applyLocale } from "../../../../i18n";
import { RoomChapterLayer } from "../RoomChapterLayer";
import { RoomStoryBridge } from "../roomStoryBridge";
import { fakeCommands } from "../testHarness";
import { createCartInteraction } from "./cartInteraction";

vi.mock("../RoomPhoneModelLayer", () => ({
  detectPhoneModelSupport: () => true,
  RoomPhoneModelLayer: ({ active, placement }: { active: boolean; placement: string }) =>
    <div data-testid="room-phone-model-layer" data-active={String(active)} data-placement={placement} />,
}));
vi.mock("../../../../game/narrative/activeScenario", async (importOriginal) => importOriginal());
vi.mock("../../../../i18n/narrative/lastSubmission.vi", async (importOriginal) => importOriginal());

it("lets a street Continue use P and saves the actual phone and cash debits", () => {
  act(() => applyLocale("en"));
  const bridge = new RoomStoryBridge();
  bridge.commands = fakeCommands();
  const cart = createCartInteraction(bridge.streetCart);
  const scene = { near: true, counter: true, scan: true };
  const save = vi.fn(() => true);
  const scenario = LAST_SUBMISSION_SCENARIO;
  const started = chapterReducer(createInitialState(scenario), { type: "START_CHAPTER" }, scenario).state;
  let readCash = () => started.resources.cash;
  let setShowingReceipt: (value: boolean) => void = () => undefined;
  function Layer() {
    const [scanned, setScanned] = useState(false);
    const [scannerActive, setScannerActive] = useState(false);
    const [receipt, setReceipt] = useState(false);
    setShowingReceipt = setReceipt;
    return <RoomChapterLayer bridge={bridge} outdoors settings={DEFAULT_SETTINGS} clockPaused={!receipt} modelAllowed
      session={{ chapterId: "chapter-1", chapterNumber: 1, sceneId: "apartment", origin: "saved-game", restored: { state: started, pose: null } }}
      saveSource={{ read: () => ({ status: "none" }), write: save, clear: () => true }}
      onStoreReady={(store) => { readCash = () => store.getState().resources.cash; }}
      cartScannerActive={scannerActive} onCloseCartScanner={() => setScannerActive(false)}
      cartTalking={receipt} cartReceipt={receipt}
      cartBank={{ scanned, paid: false, onOpenScanner: () => {
        if (scannerActive) return;
        if (scene.scan) setScanned(cart.onScan(scene));
        else setScannerActive(true);
      }, onTransfer: () => cart.transfer(scene) }}
    />;
  }
  render(<Layer />);
  expect(cart.interact(scene)).toBe(true);
  cart.choose("order", "bac-xiu"); cart.finishHandoff();
  expect(cart.view(scene).drink).toBe("bac-xiu");
  fireEvent.keyDown(window, { code: "KeyP", key: "p" });
  const unlock = screen.queryByTestId("phone-unlock");
  if (unlock) fireEvent.click(unlock);
  expect(screen.getAllByRole("button", { name: "Bank" })).toHaveLength(1);
  expect(screen.queryByRole("button", { name: /bank qr/i })).toBeNull();
  expect(screen.getByTestId("held-phone").dataset.heldMode).toBe("model");
  expect(screen.getByTestId("room-phone-model-layer").dataset.active).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Bank" }));
  scene.scan = false;
  fireEvent.click(screen.getByRole("button", { name: /scan qr/i }));
  expect(screen.getByTestId("room-phone-model-layer").dataset.active).toBe("false");
  expect(bridge.overlayOpen()).toBe(true);
  fireEvent.keyDown(window, { code: "KeyP", key: "p", repeat: true });
  expect(bridge.overlayOpen()).toBe(true);
  fireEvent.keyDown(window, { code: "KeyP", key: "p" });
  expect(bridge.overlayOpen()).toBe(false);
  fireEvent.keyDown(window, { code: "KeyP", key: "p" });
  const unlockAgain = screen.queryByTestId("phone-unlock");
  if (unlockAgain) fireEvent.click(unlockAgain);
  expect(screen.getAllByRole("button", { name: "Bank" })).toHaveLength(1);
  expect(screen.queryByRole("button", { name: /bank qr/i })).toBeNull();
  expect(screen.getByTestId("held-phone").dataset.heldMode).toBe("model");
  expect(screen.getByTestId("room-phone-model-layer").dataset.active).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Bank" }));
  scene.scan = true;
  fireEvent.click(screen.getByRole("button", { name: /scan qr/i }));
  expect(screen.getByText("LE QUOC KHANH")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /confirm transfer/i }));
  expect(bridge.streetCart.payment()).toBe("unpaid");
  expect(readCash()).toBe(started.resources.cash);
  fireEvent.click(screen.getByRole("button", { name: /auto fill/i }));
  expect(readCash()).toBe(started.resources.cash);
  fireEvent.click(screen.getByRole("button", { name: /verify transfer/i }));
  expect(bridge.streetCart.payment()).toBe("cash-owed");
  expect(readCash()).toBe(started.resources.cash - CART_PRICE);
  expect(screen.queryByRole("button", { name: /put phone away/i })).toBeNull();
  fireEvent.keyDown(screen.getByRole("heading", { name: /transfer complete/i }), { code: "KeyP", key: "p" });
  expect(screen.queryByRole("dialog", { name: "Phone" })).toBeNull();
  expect(bridge.cartPhoneStopsWalking()).toBe(false);
  expect(cart.hold(scene, true, bridge.overlayOpen())).toBe(true);
  expect(screen.queryByTestId("cart-held-receipt")).toBeNull();
  act(() => { cart.choose("call-back"); setShowingReceipt(cart.view(scene).turn === "check-payment"); });
  expect(readCash()).toBe(started.resources.cash - CART_PRICE);
  expect(screen.getByTestId("room-phone-model-layer").dataset.placement).toBe("receipt");
  expect(screen.getByTestId("room-phone-model-layer").dataset.active).toBe("true");
  expect(screen.getByTestId("cart-held-receipt")).toBeTruthy();
  expect(screen.queryByRole("dialog", { name: "Phone" })).toBeNull();
  act(() => { cart.choose("check-payment"); setShowingReceipt(false); });
  expect(screen.getByTestId("room-phone-model-layer").dataset.active).toBe("false");
  expect(screen.queryByTestId("cart-held-receipt")).toBeNull();
  expect(bridge.streetCart.payment()).toBe("settled");
  expect(readCash()).toBe(started.resources.cash - 2 * CART_PRICE);
  expect(save).toHaveBeenCalled();
});
