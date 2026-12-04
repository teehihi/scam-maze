import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TouchChapterControls } from "./TouchChapterControls";

function callbacks() {
  return {
    onMove: vi.fn(), onLook: vi.fn(), onInteract: vi.fn(),
    onPhone: vi.fn(), onMap: vi.fn(), onMissions: vi.fn(), onPause: vi.fn(),
  };
}

function captureMock(element: HTMLElement) {
  const captured = new Set<number>();
  const releasePointerCapture = vi.fn((id: number) => captured.delete(id));
  Object.defineProperties(element, {
    clientWidth: { value: 100, configurable: true },
    setPointerCapture: { value: (id: number) => captured.add(id), configurable: true },
    hasPointerCapture: { value: (id: number) => captured.has(id), configurable: true },
    releasePointerCapture: { value: releasePointerCapture, configurable: true },
  });
  return releasePointerCapture;
}

function pointer(element: HTMLElement, type: string, id: number, x = 0, y = 0) {
  const event = new MouseEvent(type, {
    bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0,
  });
  Object.defineProperty(event, "pointerId", { value: id });
  fireEvent(element, event);
}

describe("TouchChapterControls", () => {
  it("normalizes diagonal movement and supports independent look pointers", () => {
    const events = callbacks();
    render(<TouchChapterControls {...events} vi={false} moveEnabled controlsVisible />);
    const stick = screen.getByTestId("touch-joystick");
    const look = screen.getByTestId("touch-look-zone");
    captureMock(stick);
    captureMock(look);

    pointer(stick, "pointerdown", 1, 30, 80);
    pointer(stick, "pointermove", 1, 30, 78);
    expect(events.onMove).toHaveBeenLastCalledWith(0, 0);

    pointer(look, "pointerdown", 2, 300, 210);
    pointer(stick, "pointermove", 2, 400, 190);
    expect(events.onMove).toHaveBeenCalledTimes(1);
    pointer(stick, "pointermove", 1, 62, 48);
    const [forward, strafe] = events.onMove.mock.calls[1];
    expect(Math.hypot(forward, strafe)).toBeCloseTo(1);
    expect(forward).toBeCloseTo(Math.SQRT1_2);
    expect(strafe).toBeCloseTo(Math.SQRT1_2);

    pointer(look, "pointermove", 2, 309, 214);
    pointer(look, "pointermove", 2, 305, 217);
    expect(events.onLook.mock.calls).toEqual([[9, 4], [-4, 3]]);
    pointer(look, "lostpointercapture", 2);
    pointer(look, "pointermove", 2, 400, 240);
    expect(events.onLook).toHaveBeenCalledTimes(2);
    expect(events.onMove).toHaveBeenCalledTimes(2);
  });

  it.each(["pointerup", "pointercancel", "lostpointercapture"])("returns movement to neutral on %s", (eventType) => {
    const events = callbacks();
    render(<TouchChapterControls {...events} vi moveEnabled controlsVisible />);
    const stick = screen.getByTestId("touch-joystick");
    const release = captureMock(stick);

    pointer(stick, "pointerdown", 42);
    pointer(stick, "pointermove", 42, 0, 40);
    expect(events.onMove.mock.lastCall?.[0]).toBe(-1);
    pointer(stick, eventType, 42);
    expect(events.onMove).toHaveBeenLastCalledWith(0, 0);
    expect(stick.style.getPropertyValue("--stick-y")).toBe("");
    expect(release).toHaveBeenCalledExactlyOnceWith(42);
    pointer(stick, "pointermove", 42, 0, 50);
    expect(events.onMove).toHaveBeenCalledTimes(2);
  });

  it.each(["disable", "hide", "unmount"])("clears held movement and look on %s", (reason) => {
    const events = callbacks();
    const { rerender, unmount } = render(<TouchChapterControls {...events} vi moveEnabled controlsVisible />);
    const stick = screen.getByTestId("touch-joystick");
    const look = screen.getByTestId("touch-look-zone");
    const releaseStick = captureMock(stick);
    const releaseLook = captureMock(look);
    pointer(stick, "pointerdown", 1);
    pointer(look, "pointerdown", 2);
    pointer(stick, "pointermove", 1, -40, 0);

    if (reason === "unmount") unmount();
    else rerender(<TouchChapterControls {...events} vi moveEnabled={reason !== "disable"} controlsVisible={reason !== "hide"} />);

    expect(events.onMove).toHaveBeenLastCalledWith(0, 0);
    expect(releaseStick).toHaveBeenCalledExactlyOnceWith(1);
    expect(releaseLook).toHaveBeenCalledExactlyOnceWith(2);
    expect(screen.queryByTestId("touch-joystick")).toBeNull();
    if (reason !== "disable") expect(screen.queryByTestId("touch-chapter-controls")).toBeNull();
  });

  it("uses localized native buttons and permits interaction only when visible", () => {
    const events = callbacks();
    const { rerender } = render(<TouchChapterControls {...events} vi moveEnabled={false} controlsVisible />);
    expect(screen.queryByRole("button", { name: "Tương tác" })).toBeNull();
    expect(screen.queryByText("Di chuyển")).toBeNull();
    for (const [label, callback] of [
      ["Điện thoại", events.onPhone], ["Nhiệm vụ", events.onMissions],
      ["Bản đồ", events.onMap], ["Tạm dừng", events.onPause],
    ] as const) {
      fireEvent.click(screen.getByRole("button", { name: label }));
      expect(callback).toHaveBeenCalledTimes(1);
    }
    rerender(<TouchChapterControls {...events} vi={false} moveEnabled controlsVisible showInteract />);
    const interact = screen.getByRole("button", { name: "Interact" });
    expect(interact).toBeInstanceOf(HTMLButtonElement);
    fireEvent.click(interact);
    expect(events.onInteract).toHaveBeenCalledTimes(1);
  });

  it("omits unavailable tools and exposes only contextual actions with their labels", () => {
    const events = callbacks();
    const onConfirm = vi.fn();
    const onBack = vi.fn();
    const onSecondary = vi.fn();
    render(<TouchChapterControls {...events}
      vi moveEnabled={false} controlsVisible showInteract
      showPhone={false} showMap={false} showMissions={false}
      interactionLabel="Nói chuyện với Cô Ba"
      onConfirm={onConfirm} confirmLabel="Tua nhanh"
      onBack={onBack} backLabel="Thoát"
      onSecondary={onSecondary} secondaryLabel="Xoay chứng cứ"
    />);
    for (const name of ["Điện thoại", "Nhiệm vụ", "Bản đồ"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    for (const [label, callback] of [
      ["Nói chuyện với Cô Ba", events.onInteract], ["Tua nhanh", onConfirm],
      ["Thoát", onBack], ["Xoay chứng cứ", onSecondary],
    ] as const) {
      fireEvent.click(screen.getByRole("button", { name: label }));
      expect(callback).toHaveBeenCalledTimes(1);
    }
  });

  it("does not stream look input from unrelated or uncaptured pointers", () => {
    const events = callbacks();
    render(<RoomWithControls events={events} />);
    const look = screen.getByTestId("touch-look-zone");
    captureMock(look);
    const unrelated = screen.getByRole("button", { name: "In-game UI" });

    pointer(unrelated, "pointerdown", 1, 300, 210);
    pointer(look, "pointermove", 1, 309, 215);
    expect(events.onLook).not.toHaveBeenCalled();
    pointer(look, "pointerdown", 2, 300, 210);
    pointer(look, "pointermove", 2, 309, 215);
    expect(events.onLook).toHaveBeenCalledExactlyOnceWith(9, 5);
    pointer(look, "pointerup", 2);
    pointer(look, "pointermove", 2, 311, 220);
    expect(events.onLook).toHaveBeenCalledTimes(1);
  });
});


function RoomWithControls({ events }: { events: ReturnType<typeof callbacks> }) {
  return <>
    <button type="button">In-game UI</button>
    <TouchChapterControls {...events} vi={false} moveEnabled controlsVisible />
  </>;
}
