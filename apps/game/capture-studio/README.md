# SCAMMAZE · Studio quay phố local

Trang soạn và xuất B-roll từ **canvas WebGL thật của route /saigon**. Không vào New Game/Continue, không ghi màn hình hệ điều hành, không micro, không gửi gì lên mạng. Nhân vật và giao thông chạy theo lịch trong game; studio không đặt thêm diễn viên. Quay bằng Chrome desktop ưu tiên.

## Mở studio

Nếu đã có file `SCAMMAZE-Capture-Studio.bundle`, vào repo hiện tại rồi tạo **worktree riêng** để không đụng thay đổi chưa commit:

```bash
git fetch ~/Downloads/SCAMMAZE-Capture-Studio.bundle refs/heads/tools/saigon-capture-studio:refs/heads/tools/saigon-capture-studio
git worktree add ../scam-maze-studio tools/saigon-capture-studio
cd ../scam-maze-studio
pnpm install --frozen-lockfile
pnpm --filter @scammaze/game dev
```

Mở [http://localhost:5174/capture-studio.html](http://localhost:5174/capture-studio.html) (nếu Vite in cổng khác thì dùng cổng đó). Nếu bundle thiếu commit gốc `a0770ba`, trước tiên chạy `git fetch origin main`. Không dùng `file://` và không chạy lệnh build để mở studio: trang dev riêng này không nằm trong bản deploy.

Muốn dùng studio ngay trên nhánh khác đã có `/saigon`: chép `apps/game/capture-studio.html` và thư mục `apps/game/capture-studio/` vào đúng đường dẫn tương ứng. Không cần sửa hoặc chép đè file game nào khác. Cần một bản có debug bridge `__saigonEngine.engine` và `syncCamera()` (đã kiểm tra sự hiện diện trên main gốc).

## Quay

1. Chọn **Địa điểm**, rồi bấm một **Cú máy đặt sẵn** bên dưới. Có 60 cú máy ở 28 điểm/cụm của /saigon: tuyến nhiệm vụ, công viên/bờ sông và trung tâm/phố. Các sự kiện hội thoại, xe cà phê Phin Nhỏ và phòng 6.07 thuộc luồng New Game/Continue, không phải bản /saigon để quay phố. Bấm **Mở game** một lần và chờ hiện hình đầy đủ; đổi góc ngay trong studio không cần mở lại game.
2. **Xem đường máy** để thử chuyển động; **Đảo chiều** chạy ngược góc đang chọn. Muốn giữ khung cho NPC/xe đi qua, chọn **Giữ máy ở A**. Không cần tự đặt góc hay tiêu cự. Dùng map để đổi A, B hoặc điểm nhìn. **Giữ hướng** không tự xoay khi máy trượt; **Bám điểm nhìn** lia mượt về mục tiêu. Studio không chạy lắc chân hay tự đổi tiêu cự của camera game. Y là cao độ; FOV thấp cho góc nhìn hẹp, nghiêng 0° giữ đường chân trời thẳng.
3. Khi NPC/xe đã vào khung, bấm **Quay & tải file**. Hết thời lượng tự tải hoặc bấm **Dừng & lưu**. Trình duyệt chọn MP4 nếu hỗ trợ, không thì WebM. Có **Tải lại clip** nếu Chrome chặn tự tải.
4. Nếu vẫn muốn dùng app quay ngoài, bấm **Màn hình sạch**. Chỉ hình game lên fullscreen; máy chạy sau 2 giây. Esc để thoát. Nút studio không có trong file xuất trực tiếp ở bất kỳ chế độ nào.

Bắt đầu với **720p / Medium** để thử góc, tăng lên **1080p / High** nếu mượt. **1440p** là tùy chọn rõ ràng cho máy đủ khỏe, không tự bật. Khi đổi chất lượng hoặc độ phân giải, bấm lại **Mở game**. Studio chặn DPR > 1 để Retina không tăng tải ngoài độ phân giải chọn; cấu hình Low vẫn có thể render thấp hơn. Kích thước file lấy theo canvas thực, **FPS quay** mặc định 60; có thể chọn 30 mà không cần mở lại game. Đây là nhịp lấy khung hình tối đa, không tạo thêm frame khi game vẽ chậm. Nếu video vẫn khựng, thử 720p / Medium / 60 FPS trước, hoặc 30 FPS nếu máy vẫn quá tải. Clip không ghi âm; dùng soundtrack riêng khi dựng. Quay 5–8 giây mỗi góc giúp giảm tải.

Map tổng hiển thị mạng làn thật từ runtime; không phải bản đồ 3D có nhà. Trang dùng biến debug hiện có, chỉ thay pose camera trong iframe; lựa chọn này không lưu vào Continue. Công cụ không sửa đường, asset, preset hay cấu hình của game chính.

Cập nhật từ ZIP bản cũ: dùng `unzip -o ~/Downloads/SCAMMAZE-Capture-Studio-V4.1.zip -d .` tại gốc repo. ZIP V4.1 chỉ chứa bốn file studio; không chứa các sửa đổi của map hoặc cầu. Reload mạnh ở Chrome và kiểm tra chữ V4.1 trên đầu trang.

Gợi ý dựng một đoạn ngắn: **Sông Xanh / Nâng máy → Pechonimex / Trượt ngang → Chú Long / Giữ khung → Sông Xanh / Vòng cung**. Đợi có NPC hoặc xe thật trong khung rồi bấm quay. Không có bám NPC tự động hay hiệu ứng zoom cưỡng bức; match cut/object wipe làm khi dựng bằng hai clip.

Tham khảo thuật ngữ và phối cú máy: [Trung tâm TPD](https://trungtamtpd.com.vn/tai-lieu-dien-anh/mot-so-cu-may-thong-dung-trong-quay-phim-p1.html), [StudioBinder](https://www.studiobinder.com/blog/different-types-of-camera-movements-in-film/).

Để quay bất kỳ đoạn phố nào, chọn **Tạo cú máy ở chỗ bấm** ngay dưới Map tổng rồi click một điểm. Công cụ bám theo làn xe thật gần nhất hoặc gợi ý hạ máy từ trên cao nếu không gần đường.
