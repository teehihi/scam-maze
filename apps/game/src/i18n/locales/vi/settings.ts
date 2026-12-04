import type en from "../en/settings";
import type { LocaleShape } from "../../types";

const settings: LocaleShape<typeof en> = {
  title: "Cài đặt hiển thị và âm thanh",
  subtitle: "Chọn ngôn ngữ, chất lượng hình ảnh 3D và âm thanh",
  language: {
    heading: "Ngôn ngữ",
  },
  graphics: {
    heading: "Chất lượng đồ họa",
    quality: {
      low: "Thấp",
      medium: "Trung bình",
      high: "Cao",
    },
    description: {
      low: "Giảm độ phân giải render, tắt bóng động, quầng sáng và phản chiếu mặt đường để nhẹ GPU.",
      medium: "Giữ bóng động và phản chiếu ngoài phố ở mức vừa, không dùng thêm bóng tiếp xúc trong phòng.",
      high: "Bóng đổ và phản chiếu mặt đường chi tiết hơn; trong phòng nét hơn và có thêm bóng tiếp xúc trên máy hỗ trợ.",
    },
    live: "Áp dụng ngay, không cần thoát game.",
    softwareFallback: "Trình duyệt đang render bằng phần mềm, nên game chạy ở mức Thấp trên thiết bị này.",
  },
  fov: {
    heading: "Góc nhìn (FOV)",
    cinematic: "{{value}} (Điện ảnh)",
    default: "{{value}} (Mặc định)",
    wide: "{{value}} (Rộng)",
  },
  sound: {
    heading: "Âm thanh và âm nền",
    enabled: "ĐANG BẬT",
    muted: "ĐÃ TẮT",
    musicVolume: "Nhạc nền",
    sfxVolume: "Hiệu ứng âm thanh",
  },
  voice: {
    heading: "Giọng nói và sự thoải mái",
    volume: "Âm lượng giọng nói",
    captions: "Phụ đề",
    phoneFilter: "Hiệu ứng loa điện thoại",
    englishFallback: "Dùng giọng tiếng Anh khi thiếu âm thanh tiếng Việt",
  },
  comfort: {
    reducedStress: "Chế độ giảm căng thẳng",
    reducedStressHint:
      "Âm thanh nhẹ hơn, không rung khi có cuộc gọi và dừng lâu hơn trước những câu căng thẳng. Câu chuyện không thay đổi.",
    motion: {
      heading: "Giảm chuyển động",
      system: "Theo hệ thống",
      on: "Bật",
      off: "Tắt",
    },
  },
  toggle: {
    on: "Bật",
    off: "Tắt",
  },
};

export default settings;
