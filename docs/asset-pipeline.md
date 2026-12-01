# Asset pipeline (hình ảnh AI → game)

Hiện tại mọi hình là **SVG placeholder vẽ tay** để dựng giao diện. Bước tiếp theo là thay bằng
hình AI theo phong cách chibi 2D kiểu Gunny. Key trong `config/assets.ts` giữ nguyên, chỉ đổi file.

## Danh sách asset cần làm

| Key | File hiện tại | Mô tả cho AI | Yêu cầu |
|---|---|---|---|
| `robot` | characters/robot.svg | Mascot robot VNPT Heart: thân trắng, tai nghe xanh, mặt kính xanh đậm, mắt cười cyan, trái tim đỏ trên ngực, đang vẫy tay | PNG nền trong suốt, ~480×600, đứng thẳng, chân chạm đáy ảnh |
| `boss` | characters/boss.svg | Quái Thờ Ơ: đám mây giông tím, sừng vàng, mắt đỏ giận dữ, răng nhọn, tia sét | PNG trong suốt, ~600×560, đáy chạm mặt đất |
| `island` | environment/island.svg | Đảo bay: mặt cỏ xanh hình elip, đáy đá nâu nhọn, bụi cây | PNG trong suốt, 800×600, mặt đảo ở ~1/3 chiều cao |
| `cloud` | environment/cloud.svg | Đám mây trắng bồng bềnh | PNG trong suốt, 640×300 |
| `tree` | environment/tree.svg | Cây tròn hoạt hình | PNG trong suốt, 160×200 |
| `bld-heart` | buildings/… | Nhà xanh trắng, biển trái tim | PNG trong suốt, gốc công trình ở đáy giữa |
| `bld-rule` | buildings/… | Toà văn phòng kính xanh, biển quyển sổ quy tắc | như trên |
| `bld-5g` | buildings/… | Cột BTS đỏ trắng, sóng tín hiệu, chảo vệ tinh | như trên |
| `bld-boss` | buildings/… | Pháo đài tối, khiên xanh tia sét | như trên |
| `bld-safety` | buildings/… | Nhà kho, sọc cảnh báo, mũ bảo hộ, cọc tiêu | như trên |
| `bld-process` | buildings/… | Toà nhà có mũi tên quy trình, bánh răng | như trên |
| `bld-ai` | buildings/… | Mái vòm kính, chip AI phát sáng | như trên |
| (cảnh) | `ui/games/hazard-scenes.ts` | Văn phòng có 5 mối nguy (Tìm mối nguy) | giữ viewBox 800×450 để toạ độ điểm nguy vẫn đúng |

**Không đưa chữ vào ảnh** (tên ải, số, tiếng Việt): chữ do code vẽ.
Logo VNPT: dùng file chính thức, đặt tại `public/assets/images/brand/`.

## Tạo hình bằng ChatGPT (đang dùng)

Bộ câu lệnh và cách đặt tên file: [asset-prompts-chatgpt.md](asset-prompts-chatgpt.md). Ảnh gốc để ở
`art-source/chatgpt/` (không commit); `python -I client/scripts/import-art.py SRC DST --width N` cắt viền trong suốt,
thu nhỏ, nén WebP vào `public/assets/images/`. Đảo vẽ sẵn: khai báo trong `ISLAND_ART` (theo khóa `building` của chặng;
chặng mới không có ảnh thì dùng đảo SVG). Ảnh nền chỉ dùng ở DOM: `BACKDROPS` → biến CSS `--bg-<tên>` (bản đồ: `mapWide` màn ngang, `mapTall` màn dọc,
chỉ tải ảnh khớp hướng màn hình). Nhân vật nhiều tư thế: nhập bằng `--height` (cùng chiều cao thân), tư thế có hiệu ứng
quanh người thì chỉnh `POSE_SCALE`; ảnh chỉ một màn dùng thì khai báo `scene: 'BossFight'` (tải khi vào màn đó).

## Quy trình đề xuất

1. **Chốt phong cách**: skill `scenario-inspiration` (moodboard) → chọn 1 hướng.
2. **Nhân vật**: `scenario-identity-library` tạo identity "VNPT Heart Robot" → `scenario-consistency`
   để mọi tư thế giống nhau.
3. **Đạo cụ/công trình/đảo**: `scenario-game-assets` (nền trong suốt, cùng style, batch).
4. **Kiểm tra**: `scenario-quality-gate` trước khi đưa vào game.
5. **Animation**: `scenario-sprite-animation` cho sprite sheet đơn giản (idle, vẫy tay, bắn);
   hoặc tách bộ phận để rig Spine/DragonBones cho chuyển động mượt kiểu Gunny.
6. Xuất PNG → đặt vào `public/assets/images/<nhom>/` → sửa `type: 'image'` + `url` trong `config/assets.ts`.

Thay thế: connector Higgsfield (generate_image, remove_background, upscale) nếu không dùng Scenario.

## Phương án miễn phí (ưu tiên hiện tại — dự án chưa có ngân sách cho công cụ AI trả phí)

Scenario và Higgsfield đều tính credit; hiện **chưa có tài khoản trả phí**, nên mặc định:
1. Giữ và trau chuốt **SVG vẽ bằng code** (các file trong `public/assets/images/`).
2. Bổ sung asset **CC0** (ví dụ Kenney.nl) — ghi nguồn vào `public/assets/CREDITS.md`.
3. Ảnh AI từ công cụ miễn phí (giới hạn lượt) → xóa nền → PNG → thay theo bảng trên.
4. Animation: tween/particle của Phaser, sprite sheet tự làm; skeletal dùng DragonBones (miễn phí) thay Spine.

## Xem trước & chuẩn nét (hình vẽ bằng code)

`npm run render:assets` (trong `client/`) đổi mọi SVG trong `public/assets/images/` sang PNG bằng
`@resvg/resvg-js` và ghép `client/.asset-preview/sheet.png` (bỏ qua file bắt đầu bằng `_`). Mỗi hình nằm trên
nền trong suốt, sáng, tối và ở cỡ trong game. Lọc theo tên: `npm run render:assets -- bld- island`.
Không cần chạy game hay server. Thư mục kết quả không commit.

Chuẩn để các hình đồng bộ (rút từ hướng dẫn của skill `codeart2d`, không cài skill này):
- Viền ngoài `#0e3585` dày 4px (đơn vị viewBox), chi tiết bên trong 3px; nhân vật/đảo có màu viền riêng
  nhưng một màu cho cả hình.
- Ánh sáng từ **trên-trái**: mảng sáng bên trái, bóng bên phải; 4–6 sắc cho mỗi chất liệu.
- Nét mảnh (ăng-ten, sóng) phải có lớp viền tối bên dưới, để vẫn đọc được trên nền trời sáng.
- Soát dáng ở ô "cỡ trong game" trước khi thêm chi tiết.

## Quy ước

- Tên file: `kebab-case`, tiền tố theo nhóm (`bld-`, `fx-`, `ui-`, `char-`).
- Ảnh gốc độ phân giải cao lưu ngoài repo (hoặc `art-source/`), chỉ đưa bản tối ưu (WebP/PNG nén) vào `public/`.
- Mỗi lần thay asset: chạy game kiểm tra scale/anchor ở cả bố cục ngang và dọc.
