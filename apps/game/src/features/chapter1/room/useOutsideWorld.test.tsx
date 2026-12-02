import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { makePlayerPlacement } from "../../../game/saves/playerPlacement";
import { useOutsideWorld } from "./useOutsideWorld";
import { attachOutsideWorld, type OutsideWorldHandle } from "./outsideWorld";

vi.mock("./outsideWorld", () => ({ attachOutsideWorld: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

it("keeps the street checkpoint settled across the first and later live HUD updates", async () => {
  vi.stubEnv("MODE", "development");
  vi.useFakeTimers();
  const engine = { setOutside: vi.fn() } as unknown as NonNullable<Parameters<typeof useOutsideWorld>[0]>;
  const pose = makePlayerPlacement({ x: 408.28, y: .16, z: -187.15 }, "saigon", 1.83, -.24);
  let finish!: (handle: OutsideWorldHandle) => void;
  vi.mocked(attachOutsideWorld).mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
  const { result } = renderHook(() => useOutsideWorld(
    engine, true, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, pose,
  ));
  await act(async () => vi.runOnlyPendingTimersAsync());

  const { onSnapshot } = vi.mocked(attachOutsideWorld).mock.calls[0]![1];
  const snapshot = {
    position: { x: 408.28, z: -187.15 },
    atmosphere: { weather: "clear" },
    headingDeg: 110,
  } as Parameters<typeof onSnapshot>[0];

  // The saved camera can render before the host finishes the final entry step.
  act(() => onSnapshot(snapshot, true));
  expect(result.current.outdoors).toBe(true);
  expect(result.current.resumeSettled).not.toBe(true);
  await act(async () => finish({ world: {}, dispose: vi.fn() } as unknown as OutsideWorldHandle));
  expect(result.current.resumeSettled).toBe(true);

  for (const outdoors of [true, true, false, true]) {
    act(() => onSnapshot(snapshot, outdoors));
    expect(result.current.outdoors).toBe(outdoors);
    expect(result.current.resumeSettled).toBe(true);
  }
});

it("starts room-first exterior preparation immediately after the host enables the visible room", async () => {
  vi.stubEnv("MODE", "development");
  vi.useFakeTimers();
  const engine = { setOutside: vi.fn() } as unknown as NonNullable<Parameters<typeof useOutsideWorld>[0]>;
  vi.mocked(attachOutsideWorld).mockResolvedValue(null);
  const { rerender } = renderHook(({ visible }) => useOutsideWorld(engine, visible), {
    initialProps: { visible: false },
  });
  await act(async () => vi.advanceTimersByTimeAsync(1));
  expect(attachOutsideWorld).not.toHaveBeenCalled();
  rerender({ visible: true });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1);
    await vi.dynamicImportSettled();
  });
  expect(attachOutsideWorld).toHaveBeenCalledWith(engine, expect.objectContaining({ roomFirst: true }));
});
