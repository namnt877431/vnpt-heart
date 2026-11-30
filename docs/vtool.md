# Tích hợp VNPT Heart vào Vtool

Tài liệu cho đội phát triển Vtool và bên VNPT Heart. Phía game đã làm sẵn mọi phần của mình và chạy thử được
với một "Vtool giả lập". Khi có thông tin từ đội Vtool (mục 5), chỉ còn thay phần gọi API thật.

## 1. Hai cách vào game

| | Trong app Vtool | Bản web (trình duyệt) |
|---|---|---|
| Người dùng làm gì | Bấm mục VNPT Heart trong app, rồi bấm **Tiếp tục** | Bấm **Đăng nhập bằng tài khoản Vtool**, đăng nhập trên trang của Vtool |
| Game hiển thị bằng | WebView của app (không dùng iframe) | Trình duyệt bình thường |
| Danh tính truyền sang | Mã dùng một lần trên địa chỉ trang | Mã dùng một lần do trang đăng nhập Vtool trả về (kiểu OAuth 2.0) |

**Vì sao dùng WebView, không dùng iframe:** trong WebView, game là trang chính nên cookie đăng nhập hoạt động bình thường.
Nằm trong iframe của một trang khác, cookie của game bị Safari/iOS chặn mặc định, dẫn đến lỗi đăng nhập. Ngoài ra
WebView cho game chạy toàn màn hình, không bị cuộn lồng nhau.

## 2. Luồng đăng nhập

```mermaid
sequenceDiagram
  participant U as Người dùng
  participant A as App Vtool
  participant VS as Máy chủ Vtool
  participant G as Web game (trình duyệt/WebView)
  participant GS as Máy chủ game

  U->>A: Bấm "VNPT Heart"
  A->>VS: Xin mã dùng một lần cho người đang đăng nhập
  VS-->>A: code (hết hạn ≤ 60 giây, dùng 1 lần)
  A->>G: Mở WebView https://<game>/?login=vtool&code=<code>&embed=vtool
  G->>GS: POST /api/auth/vtool/exchange { code }
  GS->>VS: Đổi code lấy thông tin người dùng (máy chủ ↔ máy chủ)
  VS-->>GS: mã nhân viên, họ tên, email, đơn vị, chức danh
  GS-->>G: Thông tin để hiện màn xác nhận
  U->>G: Bấm "Tiếp tục"
  G->>GS: POST /api/auth/vtool/confirm
  GS-->>G: Phiên đăng nhập (cookie httpOnly) → vào game
```

Bản web giống hệt từ bước đổi mã trở đi. Chỉ khác bước đầu:
1. Game chuyển trình duyệt sang trang đăng nhập Vtool, kèm `redirect_uri` và `state` ngẫu nhiên.
2. Vtool quay về `https://<game>/?login=vtool&code=…&state=…`.
3. Nếu `state` khớp với trình duyệt đã bắt đầu đăng nhập, game vào thẳng, không hỏi lại.

## 3. Đội Vtool cần làm

**Trong app**

1. Thêm mục "VNPT Heart". Bấm vào thì xin mã dùng một lần từ máy chủ Vtool, rồi mở WebView toàn màn hình tại
   `https://<game>/?login=vtool&code=<code>&embed=vtool`.
2. Cấu hình WebView:
   - Bật JavaScript.
   - Bật DOM storage (localStorage). Game dùng nó để giữ kết quả chơi khi mất mạng và gửi lại sau.
   - Cho phép cookie.
   - Bật tăng tốc phần cứng (game vẽ bằng WebGL).
   - Không chặn `history.back()`.
3. Gắn dấu hiệu nhận biết: thêm `VtoolApp/<phiên bản>` vào User-Agent của WebView, hoặc giữ tham số `embed=vtool`.
   Khi thấy dấu hiệu này, game ẩn logo và nút đăng xuất của mình.
4. Nút Back của Android: gọi `webView.goBack()` khi `canGoBack()`, nếu không thì mới đóng WebView. Game đã đưa từng
   màn và từng hộp thoại vào lịch sử, nên Back sẽ đóng hộp thoại hoặc lùi một màn thay vì thoát game.
5. (Tùy chọn) Cầu nối JavaScript "đóng game, về app", và mở link ngoài bằng trình duyệt của máy.

Ví dụ Android (Kotlin):

```kotlin
webView.settings.javaScriptEnabled = true
webView.settings.domStorageEnabled = true
CookieManager.getInstance().setAcceptCookie(true)
webView.settings.userAgentString = webView.settings.userAgentString + " VtoolApp/1.0"
webView.loadUrl("https://<game>/?login=vtool&code=$code&embed=vtool")
```

iOS dùng `WKWebView` (cookie và localStorage bật sẵn). Flutter dùng gói `webview_flutter`.

**Trên máy chủ Vtool**

1. Cấp mã dùng một lần cho người đang đăng nhập app: ngẫu nhiên, khó đoán, hết hạn tối đa 60 giây, dùng được đúng một lần.
2. Một API để máy chủ game đổi mã lấy thông tin người dùng (máy chủ ↔ máy chủ, có xác thực bằng client id/secret
   hoặc tương đương). Cần trả về: **mã nhân viên** (hoặc tên đăng nhập, cố định suốt đời tài khoản), họ tên, email,
   đơn vị, chức danh.
3. Bản web: trang đăng nhập Vtool nhận `redirect_uri` (đăng ký trước, ví dụ `https://<game>/?login=vtool`) và `state`,
   đăng nhập xong thì quay về `redirect_uri` kèm `code` và `state`. Nếu Vtool có sẵn OAuth 2.0 / OpenID Connect
   (Authorization Code) thì dùng đúng chuẩn đó.

**Bảo mật:** chỉ truyền mã dùng một lần trên địa chỉ trang, không truyền token đăng nhập dài hạn, vì địa chỉ có thể
nằm lại trong lịch sử và nhật ký. Mọi kết nối đều qua HTTPS. Máy chủ game không bao giờ nhận mật khẩu Vtool.

## 4. Phía game đã có

| Đường dẫn | Việc |
|---|---|
| `GET /api/auth/options` | Màn đăng nhập biết có nút Vtool và form mật khẩu không |
| `GET /api/auth/vtool/start[?next=admin]` | Bản web: tạo `state` (cookie 10 phút), chuyển sang trang đăng nhập Vtool |
| `POST /api/auth/vtool/exchange` | `{ code, state? }` → họ tên, đơn vị và một vé xác nhận (5 phút, dùng 1 lần) |
| `POST /api/auth/vtool/confirm` | `{ ticket }` → tạo hoặc cập nhật người dùng, mở phiên đăng nhập |

Màn xác nhận "Tiếp tục với tài khoản Vtool", nút "Không phải tôi", thông báo khi mã sai hoặc hết hạn,
chế độ chạy trong app (`is-embedded`), nút Back: đã làm và đã kiểm thử. Mã nguồn: `server/src/auth/vtool.ts`,
`server/src/routes/auth.ts`, `client/src/ui/login.ts`, `client/src/core/embed.ts`.

Cấu hình (`server/.env`, `deploy/.env`):

| Biến | Ý nghĩa |
|---|---|
| `VTOOL_MODE` | `off` (tắt) · `mock` (Vtool giả lập, chỉ đi cùng `AUTH_PROVIDER=dev`) · `live` (Vtool thật) |
| `VTOOL_REDIRECT_URI` | Bản web: địa chỉ Vtool trả về, ví dụ `https://<game>/?login=vtool` |
| `PASSWORD_LOGIN` | `false` = chỉ đăng nhập bằng Vtool (ẩn form mật khẩu) |

`live` hiện chưa nối API thật: bật lên sẽ báo lỗi "chưa cấu hình", ghi vào trang quản trị → Lỗi hệ thống
(loại Cấu hình). Phần cần viết thêm nằm ở `liveVtool` trong `server/src/auth/vtool.ts`, khoảng 2–3 ngày khi có tài liệu.

## 5. Câu hỏi cho đội Vtool

1. Vtool có app cài trên máy (CH Play / App Store) không, hay chỉ có bản web?
2. App viết bằng gì: Android/iOS gốc, Flutter hay React Native?
3. Máy chủ Vtool có sẵn OAuth 2.0 / OpenID Connect không? Nếu có: địa chỉ trang đăng nhập, địa chỉ đổi mã, cách cấp
   client id/secret, cách đăng ký `redirect_uri`.
4. Nếu không: API nào cấp mã dùng một lần cho app, và API nào để máy chủ game đổi mã lấy thông tin người dùng?
5. Trường nào là định danh cố định của nhân viên (mã nhân viên, tên đăng nhập)? Có trường đơn vị không, định dạng thế nào?
6. Môi trường thử nghiệm (staging) của Vtool để nối thử trước khi chạy thật?

## 6. Chạy thử khi chưa có Vtool

```bash
cd server && VTOOL_MODE=mock npm run dev      # cần AUTH_PROVIDER=dev (mặc định của .env.example)
cd client && npm run dev:api
```

- **Bản web:** mở http://localhost:5173 → **Đăng nhập bằng tài khoản Vtool** → trang "Vtool giả lập" → chọn tài khoản
  → vào thẳng game.
- **Trong app:** trên trang "Vtool giả lập", bấm **Mở như trong app Vtool**: game mở với `embed=vtool`, hiện màn xác nhận.
- Muốn mở thẳng như app: `http://localhost:5173/api/auth/vtool/mock/pick?u=lan&app=1`.
