import { fireEvent, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../../../app/settingsStorage";
import { SaigonNavigation, useSaigonNavigation } from "../hud/SaigonNavigation";
import type { RoomChapterLayerProps } from "./RoomChapterLayer";
import { RoomChapterPage } from "./RoomChapterPage";

vi.mock("./roomPreloader", () => ({
  peekReadyRoom: () => null, discardRoomPreload: vi.fn(), consumeRoomPreload: vi.fn(),
}));
vi.mock("../../../game/loading/gameAssetCache", () => ({ prefetchStreetStarter: vi.fn() }));
vi.mock("./useOutsideWorld", () => ({
  useOutsideWorld: () => ({ outdoors: true, ready: true, radar: { position: { x: 0, z: 0 }, headingDeg: 0 } }),
  OutsideHud: () => null,
}));
vi.mock("../../roomv2", () => ({
  RoomV2Page: ({ onReady, onUI, overlay }: {
    onReady: (engine: object) => void;
    onUI: (state: object) => void;
    overlay: React.ReactNode;
  }) => {
    useEffect(() => {
      onReady({ audio: { setMuted() {} } });
      onUI({ started: true, locked: false });
    }, [onReady, onUI]);
    return overlay;
  },
}));
vi.mock("./RoomChapterLayer", () => ({
  RoomChapterLayer: ({ outsideRadar, streetMapState }: RoomChapterLayerProps) => {
    const nav=useSaigonNavigation(outsideRadar??null,Boolean(outsideRadar),streetMapState);
    return nav.open && outsideRadar ? <SaigonNavigation radar={outsideRadar} nav={nav} /> : null;
  },
}));

it("keeps the resume pill out of the large map and restores it when the map closes", async () => {
  render(<RoomChapterPage
    session={{ chapterId:"chapter-1", chapterNumber:1, sceneId:"apartment", origin:"new-game" }}
    settings={DEFAULT_SETTINGS}
    onUpdateSettings={()=>{}}
    onReturnToMenu={()=>{}}
  />);
  expect(await screen.findByTestId("resume-prompt")).toBeTruthy();
  fireEvent.keyDown(window,{code:"KeyM"});
  expect(screen.getByRole("dialog",{name:"Saigon map"})).toBeTruthy();
  expect(screen.queryByTestId("resume-prompt")).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Close map"}));
  expect(screen.queryByRole("dialog",{name:"Saigon map"})).toBeNull();
  expect(screen.getByTestId("resume-prompt")).toBeTruthy();
});
