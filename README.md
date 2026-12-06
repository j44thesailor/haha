# Lịch (web app thuần HTML/CSS/JS)

Ứng dụng lịch chạy hoàn toàn trên trình duyệt, không cần npm, không cần build.
Dữ liệu lưu trong `localStorage` của trình duyệt. Giao diện tiếng Việt.

## Tính năng
- Xem theo Tháng / Tuần / Ngày; mini-calendar điều hướng nhanh.
- Tạo, sửa, xóa sự kiện; kéo để tạo, kéo để di chuyển, kéo mép để đổi thời lượng (view Tuần/Ngày).
- Sự kiện lặp lại: hằng ngày / hằng tuần (chọn thứ) / hằng tháng, có thể đặt ngày kết thúc hoặc loại trừ từng ngày.
- Lọc theo danh mục (Công việc, Cá nhân, Học tập); xuất/nhập JSON.
- Nhớ view đang xem; mở app luôn ở hôm nay.
- **Đồng bộ nhiều thiết bị** (tùy chọn): đăng nhập Google để dùng cùng một lịch trên điện thoại và máy tính; chạy offline, tự đồng bộ khi có mạng (xem "Đồng bộ đa thiết bị").
- **Trợ lý AI**: nhắn tiếng người vào ô chat dưới lịch, ví dụ `mai 4 giờ làm báo cáo, mỗi thứ 4 4 giờ học Hóa vô cơ`. AI hiểu ngày/giờ/lặp, tự chọn giờ trống nếu bạn không nói giờ, hiện bản xem trước (cảnh báo trùng lịch) rồi bạn bấm **Thêm** (có Hoàn tác). AI còn **sửa / dời / xóa** sự kiện có sẵn (kể cả lịch lặp: chỉ buổi này, từ buổi này trở đi, hoặc cả chuỗi), ví dụ `dời họp nhóm mai sang 5 giờ chiều`, `xóa buổi học hóa thứ 4 này`, `từ tuần sau học hóa dời sang thứ 5`. Xem trước hiện rõ Trước → Sau trước khi áp dụng; chỉ tìm được sự kiện trong khoảng 7 ngày trước đến 21 ngày sau.

## Cách chạy
- Cách 1: mở trực tiếp `index.html` bằng trình duyệt.
- Cách 2 (khuyến nghị nếu trình duyệt chặn localStorage khi mở file): dùng static server, ví dụ:
  - `python -m http.server 8000` rồi mở `http://localhost:8000`.
  - Hoặc `npx serve .` (cần Node).

## Dùng trợ lý AI
1. Bấm ⚙ cạnh ô chat, chọn nhà cung cấp (Google Gemini / OpenRouter / tùy chỉnh OpenAI-compatible), dán API key, Lưu. Tên model sửa được nếu nhà cung cấp đổi.
2. Gõ yêu cầu, Enter. Nếu AI hỏi lại (thiếu ngày...), cứ trả lời tiếp trong cùng ô.
3. Key chỉ lưu trong trình duyệt này, không có trong file Xuất JSON. App không có backend nên key nằm phía client: dùng key cá nhân/free.
4. Cần mạng; khi trình duyệt chặn (CORS) hoặc hết quota, app báo lỗi rõ ràng và dữ liệu lịch không bị đụng tới.

## Cấu trúc thư mục
```
index.html            # trang chính
css/styles.css        # giao diện
js/date.js            # hàm ngày thuần (Cal.date)
js/store.js           # truy cập localStorage duy nhất (Cal.store)
js/calendar-views.js  # hàm render thuần (Cal.views)
js/toast.js           # thông báo
js/modal.js           # hộp thoại tạo/sửa/xem
js/pickers.js         # ô chọn ngày/giờ/danh mục
js/interactions.js    # kéo tạo/di chuyển/resize
js/ai.js              # trợ lý AI: prompt, gọi LLM, parse/validate, phát hiện trùng (Cal.ai)
js/ai-ui.js           # ô chat AI, xem trước/xác nhận, cài đặt key (Cal.aiUI)
js/firebase-config.js # cấu hình Firebase web (công khai theo thiết kế) → Cal.firebaseConfig
js/sync-core.js       # logic đồng bộ thuần, không import Firebase (Cal.sync)
js/sync.js            # ES module: nạp Firebase từ CDN gstatic, gắn backend Auth+Firestore vào Cal.sync
js/sync-ui.js         # nút tài khoản ở header + chỉ báo trạng thái đồng bộ (Cal.syncUI)
js/app.js             # trạng thái UI, sự kiện, ghép nối
firestore.rules       # quy tắc bảo mật Firestore (bạn tự publish thủ công)
tests/                # bộ kiểm thử (chạy bằng Node)
```

## Đồng bộ đa thiết bị (Firebase Auth + Firestore)
Mặc định lịch nằm trong `localStorage` của từng trình duyệt. Khi đăng nhập Google, lịch được đồng bộ qua Firestore (gói Spark miễn phí). App vẫn **local-first**: dùng được offline, chưa đăng nhập vẫn chạy bình thường, nếu tải Firebase lỗi (offline lần đầu, CDN bị chặn) thì chỉ không đồng bộ.

Cài đặt AI (API key) **không bao giờ** được đồng bộ; `sidebarCollapsed` và `view` cũng chỉ ở máy. Chỉ `events` và danh mục đang ẩn được đồng bộ.

### Thiết lập (làm một lần)
1. Vào [Firebase console](https://console.firebase.google.com) → tạo project (dự án hiện tại: `calendar`, id `calendar-6f658`, gói Spark). Không cần Analytics, Hosting hay Storage.
2. **Build → Authentication → Sign-in method** → bật **Google**.
3. **Authentication → Settings → Authorized domains** → thêm `j44thesailor.github.io` và `localhost` (nếu thiếu, đăng nhập báo `auth/unauthorized-domain`).
4. **Build → Firestore Database → Create database** (production mode).
5. **Publish firestore.rules**: Firestore Database → tab **Rules** → dán toàn bộ nội dung file `firestore.rules` → **Publish**. (Hoặc dùng Firebase CLI: `firebase deploy --only firestore:rules`.) Chưa publish thì ghi sẽ bị `permission-denied` và chỉ báo trạng thái hiện ⚠ lỗi đồng bộ.
6. Điền `js/firebase-config.js` bằng cấu hình của app web (Project settings → Your apps → Web app). Giá trị này công khai theo thiết kế; bảo mật nằm ở `firestore.rules`. Bỏ qua đoạn hướng dẫn npm của console: app không dùng npm/bundler, SDK được nạp từ `https://www.gstatic.com/firebasejs/<phiên bản>/` (đã ghim trong `js/sync.js`).
7. **Bật GitHub Pages**: repo → Settings → Pages → Source: nhánh `main` (thư mục `/ (root)`). App chạy tại `https://j44thesailor.github.io/haha/`.

### Dùng trên điện thoại
- Mở địa chỉ GitHub Pages bằng Safari/Chrome → bấm **Đăng nhập Google**.
- Thêm vào màn hình chính: iPhone (Safari): nút Chia sẻ → *Thêm vào MH chính*; Android (Chrome): menu ⋮ → *Thêm vào màn hình chính / Cài đặt ứng dụng*.
- Nếu trình duyệt chặn cửa sổ đăng nhập, app tự chuyển sang đăng nhập bằng chuyển hướng. Cách này có thể không hoạt động trên một số trình duyệt di động (Safari/Chrome chặn lưu trữ bên thứ ba khi `authDomain` khác tên miền trang); khi đó hãy cho phép popup cho trang rồi bấm đăng nhập lại.

### Cách hoạt động ngắn gọn
- Mỗi thay đổi → chờ ~1 giây → ghi cả tài liệu `users/{uid}/calendar/state`. Thay đổi từ máy khác tự về qua `onSnapshot`.
- Lần đăng nhập đầu trên máy đã có lịch và đám mây cũng có lịch: **gộp theo `id`** (`updatedAt` mới hơn thắng), đẩy lên, hiện toast **Hoàn tác** (khôi phục lịch trên máy như trước khi gộp).
- Máy mới chỉ có sự kiện mẫu: dùng thẳng dữ liệu đám mây. Đổi sang tài khoản Google khác trên cùng máy: lịch trên máy được sao lưu rồi thay bằng lịch của tài khoản mới (không trộn giữa hai tài khoản).
- Chỉ báo ở thanh trạng thái: ✓ đã đồng bộ / ⟳ đang đồng bộ / ⚠ offline hoặc lỗi (rê chuột để xem chi tiết).
- Giới hạn: xem "Giới hạn đã biết".

## Chạy test
```
node tests/run.js
```
Không cần npm. Bộ chạy test tự dựng môi trường giả (localStorage, DOM tối giản) để nạp `js/date.js`, `js/store.js`, `js/sync-core.js`...; phần đồng bộ được test bằng Firestore/Auth giả (không cần mạng).

## Chạy test AI với OpenRouter thật (tests/live-ai.js)
`tests/live-ai.js` là script độc lập (không nằm trong `tests/run.js`), chạy các nhóm **A, C, D, E, F** của kế hoạch test AI chat đối với endpoint **OpenRouter thật** qua `Cal.ai.plan()` trong sandbox vm (không sửa dữ liệu lịch thật, chỉ in kết quả).

Yêu cầu: thiết lập biến môi trường `OPENROUTER_API_KEY` và `AI_MODEL` (không được ghi vào file/log/commit). Base URL mặc định `https://openrouter.ai/api/v1`, ghi đè qua `AI_BASE_URL`.

```
# Windows (PowerShell)
$env:OPENROUTER_API_KEY="<key_cua_ban>"; $env:AI_MODEL="<ten_model>"; node tests/live-ai.js

# Linux / Mac
export OPENROUTER_API_KEY="<key_cua_ban>"; export AI_MODEL="<ten_model>"; node tests/live-ai.js

# Chạy nhóm chọn lọc (ví dụ A và D)
node tests/live-ai.js A D
```


Nếu thiếu key, script in thông báo rõ ràng và thoát. Mỗi lệnh gọi cách nhau ít nhất 4 giây; tự thử lại 1 lần khi gặp HTTP 429. In PASS/FAIL theo từng case và bảng tóm tắt cuối.

## Định dạng JSON xuất/nhập
- Nút **Xuất JSON** tải file `calendar-backup-YYYY-MM-DD.json`, nội dung:
```json
{
  "schemaVersion": 1,
  "events": [
    {
      "id": "b1e2...",
      "title": "Họp nhóm",
      "date": "2026-01-05",
      "start": "09:00",
      "end": "10:00",
      "categoryId": "work",
      "description": "",
      "createdAt": 1767225600000,
      "updatedAt": 1767225600000,
      "recurrence": null
    }
  ],
  "settings": { "hiddenCategories": [], "sidebarCollapsed": false, "view": "month" },
  "exportedAt": "2026-01-05T09:00:00.000Z",
  "app": "haha-calendar"
}
```
- **Nhập JSON** chấp nhận hoặc một mảng sự kiện, hoặc object có trường `events`.
- Chọn **Trộn** (thêm/cập nhật theo `id`) hoặc **Thay thế** (có nút Hoàn tác).
- `recurrence`: `null` hoặc `{ "freq": "daily|weekly|monthly", "interval": 1..365, "byWeekdays": [0..6], "until": "YYYY-MM-DD"|null, "exdates": ["YYYY-MM-DD"] }`.
- Giới hạn: tiêu đề tối đa 120 ký tự, mô tả tối đa 2000 ký tự (tự cắt khi nhập); file tối đa 5MB.

## Giới hạn đã biết
- Dữ liệu chỉ nằm trong `localStorage` của một trình duyệt; xóa dữ liệu trình duyệt sẽ mất lịch.
- Bộ nhớ localStorage hữu hạn (~5MB); khi đầy, thao tác ghi sẽ báo lỗi và giữ dữ liệu cũ.
- Khi mở dữ liệu có `schemaVersion` mới hơn, app ở chế độ chỉ đọc (và không đồng bộ).
- Đồng bộ là **last-write-wins theo cả tài liệu**: hai thiết bị cùng sửa khi chưa kịp nhận nhau thì bản ghi sau thắng. Xóa sự kiện không có "dấu xóa", nên khi gộp lần đầu hoặc khi hai bên cùng đổi, sự kiện đã xóa ở một phía có thể xuất hiện lại.
- Đồng bộ dùng `updatedAt` theo đồng hồ từng thiết bị khi gộp; đồng hồ lệch nhiều có thể chọn nhầm bản.
- Toàn bộ lịch nằm trong 1 tài liệu Firestore (giới hạn 1 MiB): cảnh báo ở ~800 KB, ngừng đẩy ở ~950 KB.
- Không có đồng bộ nhiều thiết bị, không có tài khoản.