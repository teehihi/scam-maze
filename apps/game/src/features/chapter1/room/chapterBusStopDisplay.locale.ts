const en = {
  lyThaiTo: "LÝ THÁI TỔ",
  choLon: "CHỢ LỚN",
  route: "BUS 06",
  heading: "NEXT ARRIVAL",
  due: "APPROACHING",
  arrived: "AT THE STOP",
  unavailable: "NO LIVE ARRIVAL",
} as const;

const vi = {
  lyThaiTo: "LÝ THÁI TỔ",
  choLon: "CHỢ LỚN",
  route: "TUYẾN 06",
  heading: "DỰ KIẾN ĐẾN",
  due: "SẮP ĐẾN",
  arrived: "ĐÃ ĐẾN TRẠM",
  unavailable: "CHƯA CÓ LỊCH ĐẾN",
} satisfies Record<keyof typeof en, string>;

export const CHAPTER_BUS_DISPLAY_TEXT = { en, vi };
