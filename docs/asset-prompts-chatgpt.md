# Tạo hình cho game bằng ChatGPT

Bộ câu lệnh để tạo hình bản đồ, robot, Boss theo phong cách ảnh mẫu (bản đồ đảo kiểu 3D, xanh dương – xanh lá).
Bạn tạo ảnh và gửi file; phần tách nền, cắt, nén, đưa vào game và kiểm tra bố cục do agent làm
(xem [asset-pipeline.md](asset-pipeline.md)).

## Cách làm

1. Mở **một** cuộc trò chuyện ChatGPT mới, dùng nó cho cả bộ (để giữ cùng phong cách).
2. Tin nhắn đầu: **đính kèm ảnh mẫu** + dán đoạn **Phong cách chung** bên dưới.
3. Mỗi tin nhắn sau tạo **một** hình: dán câu lệnh của hình đó. Không cần dán lại phong cách chung,
   chỉ cần câu lệnh có câu "same style as the reference".
4. Soát từng hình trước khi tải:
   - **Không có chữ, số, logo** nào trong ảnh. Nếu có: nhắn `Remove all text, letters, numbers and logos. Keep everything else identical.`
   - **Nền trong suốt** (ô cờ xám trắng khi xem). Nếu ra nền trắng cũng được, agent tách nền.
   - Toàn bộ vật thể nằm trong khung, không bị cắt mép.
5. Tải về dạng **PNG**, đặt tên đúng như cột "Tên file", để vào thư mục `art-source/chatgpt/`
   (trong thư mục dự án). Báo agent khi xong một nhóm, không cần đủ cả bộ.

Nếu hình sau lệch phong cách hình trước: đính kèm lại hình đạt nhất và nhắn
`Match the style, lighting, camera angle and scale of this image exactly.`

## Phong cách chung (dán ở tin nhắn đầu, kèm ảnh mẫu)

```text
I am making art for a casual mobile web game. Use the attached image as the style reference.
For every image I ask for in this chat, keep this style:
- stylized 3D casual game art, soft clay-like rendering, smooth shapes, clean readable silhouettes
- bright palette: sky blues, fresh greens, white, with small red and gold accents
- soft sunlight from the top left, gentle shadows, light ambient occlusion
- camera: slightly top-down 3/4 view (about 35 degrees), same angle and scale for every island
- absolutely no text, letters, numbers, logos, flags or watermarks anywhere in the image
- one asset per image, fully inside the frame with empty margin around it
- transparent background (PNG) unless I say otherwise
Reply "OK" and wait for my first asset.
```

## 1. Sáu đảo chặng (quan trọng nhất)

Mỗi đảo là một khu văn phòng nhỏ: một cao ốc chính kính xanh – trắng và 1–2 tòa thấp, kèm cây, quảng trường. Khung **vuông 1024×1024**, nền trong suốt.

Phần chung, ghép trước câu lệnh của từng đảo:

```text
Same style as the reference. Square image, transparent background.
A single floating sky island game asset, seen from a slightly top-down 3/4 view:
- ROUND, organic island (oval seen from above): no square or rectangular base, no straight edges, no corners.
- Flat grassy top; underneath, brown earth and rock tapering down into a single point like an upside-down cone,
  with a few roots and small rocks hanging below. No grey stone blocks, no flat slab, no water, no ground, no sky.
- The island fills about 75% of the image width, centered, with wide empty margin on every side;
  the whole island including the bottom tip is visible.
- On top, a small modern business district: one main high-rise office tower (about 10 floors, tall and slim,
  blue glass and white panels, clean corporate architecture) plus one or two lower modern buildings,
  a small plaza, paths, small trees and bushes. The buildings cover about 50% of the island width.
- The island sits in the lower half of the image; the tower rises into the upper half.
- Emblems are mounted on the buildings; nothing floats in the air.
On the island:
```

| Tên file | Chặng | Thêm vào sau phần chung |
|---|---|---|
| `island-1.png` | 1 · Sổ tay văn hóa | `a glossy red heart emblem mounted on the top of the main tower facade, a heart-shaped flower bed in the plaza, a short row of coffee plants at the edge (Central Highlands of Vietnam).` |
| `island-2.png` | 2 · Quy tắc ứng xử | `twin office towers linked by a glass sky bridge, a large golden open-book emblem mounted on the top, a tidy plaza with neat hedges and benches.` |
| `island-3.png` | 3 · Thực chiến | `a telecom operations center: a glass tower with rooftop antennas and satellite dishes, beside it a tall red and white lattice telecom (BTS) tower with glowing cyan signal waves, a small white service van without any logo.` |
| `island-4.png` | 4 · An toàn – 5S | `a modern technical center tower with a giant yellow safety helmet emblem mounted on its roof, a tidy service yard with yellow and black hazard stripes, orange traffic cones, neatly arranged equipment, a green first-aid cross sign.` |
| `island-5.png` | 5 · Quy trình | `an office tower with large golden gears mounted on its facade, three lower buildings linked by glowing walkways shaped like arrow chevrons, showing a step-by-step flow.` |
| `island-6.png` | 6 · Ứng dụng AI | `a futuristic curved glass skyscraper glowing cyan inside, a holographic microchip emblem mounted on its top (no letters on the chip), solar panels and small holographic screens on the plaza.` |

Mẹo: tạo `island-1` trước, khi đạt thì với các đảo sau thêm câu
`Same island shape, size, camera angle and lighting as island 1.`

## 2. Nền bản đồ (2 hình)

Không trong suốt. **Góc máy như ảnh minh họa**: nhìn từ trên cao xuống khoảng 35°, cùng góc với các đảo
(không phải nhìn ngang lên trời). Đường chân trời ở sát mép trên, phần lớn ảnh là đất Buôn Ma Thuột phía dưới.
Đính kèm ảnh minh họa cùng tin nhắn.

| Tên file | Khung | Câu lệnh |
|---|---|---|
| `bg-wide.png` | ngang 1536×1024 | `Same style as the attached illustration. Wide game background, landscape 1536x1024, NOT transparent. Camera: high aerial view looking DOWN at about 35 degrees, the same top-down 3/4 angle as the floating islands, as if seen from above the clouds. Scene far below: the landscape of Buon Ma Thuot (Central Highlands of Vietnam): rolling green hills, rows of coffee plantations, a winding blue river, small city blocks with low buildings and a roundabout with a tall monument in the lower middle, patches of forest. The horizon is near the TOP edge: distant hazy blue mountains and a thin strip of bright sky. Soft white clouds drift between the camera and the land, thicker along the left, right and bottom edges. Soft and slightly hazy, lighter and low-contrast in the middle so floating islands placed on top stand out; same soft 3D style and bright palette as the islands. No floating islands, no characters, no text, no logos.` |
| `bg-tall.png` | dọc 1024×1536 | `Same style as the attached illustration. Tall portrait game background, 1024x1536, NOT transparent. Camera: high aerial view looking DOWN at about 35 degrees, the same top-down 3/4 angle as the floating islands, as if seen from above the clouds. Scene far below: the landscape of Buon Ma Thuot (Central Highlands of Vietnam): rolling green hills, rows of coffee plantations, a winding blue river, small city blocks with low buildings and a roundabout with a tall monument in the lower middle, patches of forest. The land fills most of the image; the horizon is near the TOP edge: distant hazy blue mountains and a thin strip of bright sky. Soft white clouds drift between the camera and the land, thicker along the left, right and bottom edges. Soft and slightly hazy, lighter and low-contrast in the middle so floating islands placed on top stand out; same soft 3D style and bright palette as the islands. No floating islands, no characters, no text, no logos.` |

## 3. Mây (1 hình)

| Tên file | Câu lệnh |
|---|---|
| `clouds.png` | `Same style as the reference. Transparent background. Three separate fluffy white cartoon clouds of different sizes, spaced apart with empty space between them, no sky.` |

## 4a. Tạo lại model sheet mascot (làm trước mục 4)

Cuộc trò chuyện mới, đính kèm model sheet cũ **và file logo VNPT chính thức**. Kết quả lưu `robot-model-sheet-v2.png`.

```text
The first attached image is the model sheet of our game mascot; the second is our OFFICIAL company logo. Redraw a NEW model sheet of exactly the same character:
same proportions, big round head, glossy white shell with royal blue accents, dark navy face screen with
glowing cyan eyes and smile, glowing cyan ear panels, blue hands and feet, soft 3D toy-like rendering.

On the chest, place the attached official logo exactly as in the logo file: same shape, same letters, same colors and proportions; do not redraw, stylize or simplify it. No other logo or text on the robot.

Layout (landscape 1536x1024, clean very light blue-white background, soft studio lighting):
- Top row, turnaround: front, 3/4 front, side, back, 3/4 back. Same size, all standing on one baseline.
- Bottom row, expressions and poses: neutral standing, happy jump with fist raised, waving,
  pointing up, SAD (shoulders slumped, head down, sad eyes on the face screen, not crying),
  THINKING (hand on chin, eyes looking up).
- Do not draw a company logo or brand name in the header. Small plain labels under each pose are fine.
- Every robot fully visible, evenly spaced, nothing overlapping.
```

Nếu logo trên ngực bị méo/sai: `The chest logo must match the attached official logo file exactly: same shape, letters, letter spacing and colors. Fix only the logo, keep everything else identical.`

## 4. Robot linh vật (theo model sheet, khung dọc 1024×1536)

Dùng **model sheet chính thức** của mascot: đính kèm nó ở tin nhắn đầu của phần này (nên mở một cuộc
trò chuyện riêng cho robot). **Logo VNPT trên ngực**: đính kèm cả **file logo chính thức** để ChatGPT đặt
đúng logo đó lên ngực (quyết định 2026-12-01). Soát logo với file gốc trước khi dùng. Robot để nền trong
suốt, không bóng đổ (game tự vẽ bóng).

Tin nhắn đầu (kèm model sheet), ra hình `robot-idle.png`:

```text
The attached images are the official model sheet of our game mascot and our official company logo. From now on draw ONLY this exact character:
same proportions, colors, glossy materials, face screen, glowing ear panels, hands and feet.
The chest shows the attached official logo exactly as in the logo file (same shape, letters, colors, proportions), following the body's angle: the complete logo (symbol and letters), never covered by the arms. No other logo or text anywhere.
Face screen: always the same simple glowing cyan line-art as the sheet (eyes are glowing arcs or dots, mouth a glowing line); expressions change only these shapes. Eyes stay SMALL, the same size as on the sheet (each eye about one sixth of the screen width). No pupils, no eyeballs, no eyebrows.
Output: tall portrait image, transparent background, ONE full-body robot centered, feet near the bottom edge,
wide empty margin, no ground shadow, no labels, no other objects.
Pose: standing relaxed, 3/4 front view turned slightly to the right, gentle smile (like "Neutral" on the sheet).
```

| Tên file | Dùng cho | Câu lệnh |
|---|---|---|
| `robot-idle.png` | đứng (bản đồ, mặc định) | câu lệnh trên |
| `robot-wave.png` | vẫy tay (chào, màn hình chặng) | `Same character, same rules (the complete official logo on the chest exactly as in the logo file and not covered by the arms; face screen in the same simple glowing cyan line-art with SMALL eyes as on the sheet, no pupils, no eyebrows; transparent background, full body, no shadow, no other text). Pose: waving hello with the right hand, happy closed-eye smile (like "Waving" on the sheet).` |
| `robot-happy.png` | vui (trả lời đúng) | `Same character, same rules (the complete official logo on the chest exactly as in the logo file and not covered by the arms; face screen in the same simple glowing cyan line-art with SMALL eyes as on the sheet, no pupils, no eyebrows; transparent background, full body, no shadow, no other text). Pose: a small happy jump, one fist raised, big smile, a few short cyan sparkle lines around the head (like "Happy Smile").` |
| `robot-sad.png` | buồn (trả lời sai) | `Same character, same rules (the complete official logo on the chest exactly as in the logo file and not covered by the arms; face screen in the same simple glowing cyan line-art with SMALL eyes as on the sheet, no pupils, no eyebrows; transparent background, full body, no shadow, no other text). Pose: shoulders slumped, head tilted down, the face screen shows sad eyes as downturned glowing arcs and a small downturned glowing line for the mouth, hands loosely by the sides; sad but cute, no tears.` |
| `robot-think.png` | suy nghĩ (gợi ý) | `Same character, same rules (the complete official logo on the chest exactly as in the logo file and not covered by the arms; face screen in the same simple glowing cyan line-art with SMALL eyes as on the sheet, no pupils, no eyebrows; transparent background, full body, no shadow, no other text). Pose: one hand on the chin, the other hand resting on the hip (not across the body), head tilted slightly, the face screen shows two small glowing dots (about one sixth of the screen width each) glancing up and to the side and a small flat glowing line for the mouth, thinking.` |
| `robot-point.png` | chỉ tay (giới thiệu) | `Same character, same rules (the complete official logo on the chest exactly as in the logo file and not covered by the arms; face screen in the same simple glowing cyan line-art with SMALL eyes as on the sheet, no pupils, no eyebrows; transparent background, full body, no shadow, no other text). Pose: pointing up with the index finger, the other hand on the hip, cheerful (like "Pointing").` |
| `robot-aim.png` | đấu Boss: ngắm | `Same character, same rules (the complete official logo on the chest exactly as in the logo file and not covered by the arms; face screen in the same simple glowing cyan line-art with SMALL eyes as on the sheet, no pupils, no eyebrows; transparent background, full body, no shadow, no other text). Pose: side 3/4 view facing RIGHT, feet apart, one arm pulled far back holding a glowing red heart orb, the other arm pointing forward toward the target, focused determined smile (eyes as small glowing arcs).` |
| `robot-throw.png` | đấu Boss: vừa ném | `Same character, same rules (the complete official logo on the chest exactly as in the logo file and not covered by the arms; face screen in the same simple glowing cyan line-art with SMALL eyes as on the sheet, no pupils, no eyebrows; transparent background, full body, no shadow, no other text). Pose: side 3/4 view facing RIGHT, the moment right after throwing: throwing arm stretched forward with an open hand, body leaning forward, back foot lifted a little, hands empty, happy determined smile.` |
| `robot-hurt.png` | đấu Boss: trúng đòn | `Same character, same rules (the complete official logo on the chest exactly as in the logo file and not covered by the arms; face screen in the same simple glowing cyan line-art with SMALL eyes as on the sheet, no pupils, no eyebrows; transparent background, full body, no shadow, no other text). Pose: side 3/4 view facing RIGHT, knocked back a little, leaning backwards with arms up, dizzy face (eyes as small glowing spirals or X shapes), a few small cyan stars around the head; funny, not painful.` |

### Trái tim để ném (đấu Boss)

Làm trong cuộc trò chuyện đảo/Boss (cùng phong cách 3D), không cần model sheet.

| Tên file | Câu lệnh |
|---|---|
| `heart-orb.png` | `Same style as the reference. Square image, transparent background. A single glossy 3D red heart orb used as a game projectile: rounded heart shape, soft white highlight on the top left, a warm pink glow around it and a short faint sparkle trail on its left side, centered, wide empty margin. No text.` |

## 5. Boss "Quái Thờ Ơ" (5 hình, nhìn sang trái)

| Tên file | Câu lệnh |
|---|---|
| `boss.png` | `Same style as the reference. Square image, transparent background. A game boss monster: a grumpy purple storm cloud creature with two golden horns, angry red eyes, a wide mouth with small pointy teeth, little yellow lightning bolts around it. Cute but menacing (not scary for adults at work), facing left, whole body in frame.` |
| `boss-attack.png` | `Same boss monster as before, exactly the same design and style, square image, transparent background, facing LEFT, whole body in frame, wide margin, no text. Pose: attacking: leaning forward, mouth wide open in a roar, eyes glowing brighter, a crackling ball of dark purple storm energy with small yellow lightning forming in front of its mouth on the left side.` |
| `boss-hurt.png` | `Same boss monster as before, exactly the same design and style, square image, transparent background, facing LEFT, whole body in frame, wide margin, no text. Pose: just hit by a heart: squashed a little, eyes squeezed shut, a few pink heart sparkles bouncing off, small stars around its head; funny, not painful.` |
| `boss-defeat.png` | `Same boss monster as before, exactly the same design and style, square image, transparent background, facing LEFT, whole body in frame, wide margin, no text. Pose: defeated and transformed: the purple storm cloud turns into a soft white fluffy friendly cloud with a shy smile and rosy cheeks, the horns shrink, a small rainbow and warm sunbeams behind it.` |
| `boss-orb.png` | `Same style as the reference. Square image, transparent background. A single game projectile thrown by the boss: a dark purple storm-cloud orb crackling with small yellow lightning bolts, a short faint purple trail on its right side (it flies to the left). Centered, wide empty margin. No text.` |

## Lưu ý

- **Logo VNPT**: không nhờ ChatGPT vẽ. Logo dùng file chính thức, game tự đặt.
- **Chữ** (tên chặng, số sao, nút): game tự viết bằng code, nên ảnh không được có chữ.
- Ảnh tạo bằng ChatGPT dùng cho game nội bộ; nên xem điều khoản sử dụng của OpenAI nếu đơn vị yêu cầu.
- Gói ChatGPT miễn phí giới hạn số ảnh mỗi ngày: làm theo thứ tự ưu tiên 1 → 2 → 4 → 3 → 5; robot: đứng → vẫy → vui → buồn → suy nghĩ → chỉ tay → ngắm → ném → trúng đòn.
