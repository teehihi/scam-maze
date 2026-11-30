import * as T from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ROUTE } from "../../testbus/openworld/simulation/transit";
import {
  CHAPTER_BUS_STOP_DISPLAYS as STOPS,
  formatBusStopArrival,
  mountChapterBusStopDisplays,
  type ChapterBusArrivalSnapshot,
} from "./chapterBusStopDisplay";

afterEach(() => vi.restoreAllMocks());

describe("Chapter 1 shelter display", () => {
  it("formats real countdown seconds and never shows an expired slot as an arrival", () => {
    expect(formatBusStopArrival({ kind: "countdown", seconds: 67.05 }, "vi")).toEqual({ kind: "countdown", text: "01:08" });
    expect(formatBusStopArrival({ kind: "countdown", seconds: .04 }, "vi")).toEqual({ kind: "countdown", text: "00:01" });
    expect(formatBusStopArrival({ kind: "countdown", seconds: 0 }, "vi")).toEqual({ kind: "due", text: "SẮP ĐẾN" });
    expect(formatBusStopArrival({ kind: "countdown", seconds: Infinity }, "vi")).toEqual({ kind: "unavailable", text: "CHƯA CÓ LỊCH ĐẾN" });
    expect(formatBusStopArrival({ kind: "arrived" }, "vi")).toEqual({ kind: "arrived", text: "ĐÃ ĐẾN TRẠM" });
    expect(formatBusStopArrival({ kind: "unavailable" }, "en")).toEqual({ kind: "unavailable", text: "NO LIVE ARRIVAL" });
  });

  it("hangs one curb-facing board under each authored shelter and updates only visible changes", () => {
    const ctx = { fillRect: vi.fn(), strokeRect: vi.fn(), fillText: vi.fn() };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => ctx as never);
    const outdoor = new T.Group();
    const snapshot: ChapterBusArrivalSnapshot = { lyThaiTo: { kind: "countdown", seconds: 63.4 }, choLon: { kind: "unavailable" } };
    let language: "en" | "vi" = "vi";
    const boards = mountChapterBusStopDisplays(outdoor, () => snapshot, () => language)!;
    const origin = outdoor.getObjectByName(STOPS.lyThaiTo.name)!;
    const destination = outdoor.getObjectByName(STOPS.choLon.name)!;
    expect(origin.position.toArray()).toEqual([3.78, 2.24, ROUTE.originZ + 1.12]);
    expect(destination.position.z).toBeCloseTo(ROUTE.destinationZ + 1.12);
    for (const board of [origin, destination]) {
      const normal = new T.Vector3(0, 0, 1).applyEuler(board.rotation);
      expect(normal.x).toBeCloseTo(-1);
      expect(board.children.filter((child) => child.name === "roof-bracket")).toHaveLength(2);
    }
    const led = (origin.getObjectByName("eta-face") as T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>).material.map!;
    const initialUploads = led.version;
    expect(origin.userData.arrivalText).toBe("01:04");
    expect(destination.userData.arrivalText).toBe("CHƯA CÓ LỊCH ĐẾN");
    expect(ctx.fillText).toHaveBeenCalledWith("01:04", 384, 167);

    snapshot.lyThaiTo = { kind: "countdown", seconds: 63.1 };
    boards.update();
    expect(led.version).toBe(initialUploads);

    snapshot.lyThaiTo = { kind: "due" };
    snapshot.choLon = { kind: "arrived" };
    boards.update();
    expect(origin.userData.arrivalText).toBe("SẮP ĐẾN");
    expect(destination.userData.arrivalText).toBe("ĐÃ ĐẾN TRẠM");
    expect(led.version).toBe(initialUploads + 1);

    language = "en";
    boards.update();
    expect(origin.userData.arrivalText).toBe("APPROACHING");

    const disposed = vi.fn();
    led.addEventListener("dispose", disposed);
    boards.dispose();
    expect(outdoor.children).toHaveLength(0);
    expect(disposed).toHaveBeenCalledOnce();
  });

  it("does not fail the street boot when canvas rendering is unavailable", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => null);
    const outdoor = new T.Group();
    const read = vi.fn();
    expect(mountChapterBusStopDisplays(outdoor, read)).toBeNull();
    expect(outdoor.children).toHaveLength(0);
    expect(read).not.toHaveBeenCalled();
  });
});
