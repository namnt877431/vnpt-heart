# Avatar part art — SPEC XUẤT FILE (character builder ghép lớp)

Builder ghép **lớp rời**: mỗi bộ phận là 1 PNG trong suốt, xếp chồng lên nhau.
Vì vậy **không xuất nguyên nhân vật** — phải tách từng lớp. 2 sheet tham khảo
(Nam/Nữ) chỉ để lấy **phong cách**, không dùng trực tiếp để ghép lớp.

## Quy cách chung (bắt buộc)

- **PNG nền trong suốt**, **400×400 px** (= viewBox 200 ×2).
- Mở `_template-guide.svg` làm lớp nền để canh, vẽ đè, **xoá guide khi xuất**.
- **Mọi lớp cùng khung 400×400, cùng vị trí** (dùng guide). Sai điểm neo → lệch.
- Nét/viền theo phong cách chibi của 2 sheet (viền đậm, màu tươi).

## Thứ tự lớp (sau → trước)

`đồng phục` → `đầu/da` → `tóc` → `mắt` → `miệng`

- **đầu/da**: vẽ **đầu + 2 tai + cổ** (theo ellipse + 2 tròn + ô cổ trong guide).
- **tóc**: vẽ **nguyên khối** (cả phần sau nếu có), nằm trên đầu, dưới mắt-miệng-ở-mặt
  thì tóc phủ trán là được. Renderer đặt tóc ở 1 lớp phía trước đầu.
- **mắt / miệng**: chỉ vẽ nét bộ phận, đặt đúng vị trí trên khung (xem guide).
- **đồng phục**: chỉ vai/thân, nằm dưới cùng; đầu che lên.

## Checklist file cần xuất (tên = id, không dấu)

Đặt theo nhóm, tên file = id dưới đây:

```
avatar/skin/light.png    skin/medium.png    skin/tan.png    skin/deep.png
avatar/eyes/round.png     eyes/happy.png     eyes/wink.png   eyes/calm.png
avatar/mouth/smile.png    mouth/grin.png     mouth/neutral.png  mouth/cat.png
avatar/hair/short.png     hair/bob.png       hair/ponytail.png  hair/bun.png  hair/buzz.png
avatar/outfit/polo.png    outfit/shirt.png   outfit/vest.png
```

(Không cần đủ hết — thiếu file nào, option đó vẫn dùng placeholder.)

## Gắn vào game

Trong `src/data/avatar.ts`, thêm `src` cho option tương ứng:

```ts
{ id: 'polo', label: 'Áo polo', value: '#1b5fd6',
  src: 'assets/images/avatar/outfit/polo.png' }
```

Renderer tự dùng ảnh khi có `src`, không thì vẽ placeholder. Không sửa code khác.

## 2 quyết định còn mở (nói mình biết để chỉnh data)

1. **Màu tóc**: hiện có hàng chọn màu riêng. Nếu tóc là ảnh cố định màu → hàng này
   vô nghĩa. Chọn một trong hai:
   - Mỗi kiểu+màu là 1 file riêng (vd `hair/ponytail-black.png`, `ponytail-blue.png`)
     → mình tách thành các option; **bỏ** hàng chọn màu.
   - Hoặc giữ 1 màu/kiểu và **bỏ** hàng chọn màu.
2. **Giới tính (Nam/Nữ)**: 2 sheet tách giới. Nếu muốn người chơi chọn giới tính →
   thêm 1 nhóm `gender`, và các nhóm mặt/tóc/đồng phục sẽ có bộ art riêng theo giới.
   Nói mình biết để thêm chiều này vào data.

TODO(content): thay placeholder bằng art chính thức. Logo VNPT trên áo: dùng
**logo gốc do đơn vị cấp** cho bản chính thức (CLAUDE.md #10), không để AI vẽ lại.
