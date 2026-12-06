# Lịch (web app thuần HTML/CSS/JS)

Ứng dụng lịch chạy hoàn toàn trên trình duyệt, không cần npm, không cần build.
Dữ liệu lưu trong `localStorage` của trình duyệt. Giao diện tiếng Việt.

## Tính năng
- Xem theo Tháng / Tuần / Ngày; mini-calendar điều hướng nhanh.
- Tạo, sửa, xóa sự kiện; kéo để tạo, kéo để di chuyển, kéo mép để đổi thời lượng (view Tuần/Ngày).
- Sự kiện lặp lại: hằng ngày / hằng tuần (chọn thứ) / hằng tháng, có thể đặt ngày kết thúc hoặc loại trừ từng ngày.
- Lọc theo danh mục (Công việc, Cá nhân, Học tập); xuất/nhập JSON.
- Nhớ view đang xem; mở app luôn ở hôm nay.
- **Trợ lý AI**: nhắn tiếng người vào ô chat dưới lịch, ví dụ `mai 4 giờ làm báo cáo, mỗi thứ 4 4 giờ học Hóa vô cơ`. AI hiểu ngày/giờ/lặp, tự chọn giờ trống nếu bạn không nói giờ, hiện bản xem trước (cảnh báo trùng lịch) rồi bạn bấm **Thêm** (có Hoàn tác).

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
js/app.js             # trạng thái UI, sự kiện, ghép nối
tests/                # bộ kiểm thử (chạy bằng Node)
```

## Chạy test
```
node tests/run.js
```
Không cần npm. Bộ chạy test tự dựng môi trường giả (localStorage, DOM tối giản) để nạp `js/date.js` và `js/store.js`.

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
- Khi mở dữ liệu có `schemaVersion` mới hơn, app ở chế độ chỉ đọc.
- Không có đồng bộ nhiều thiết bị, không có tài khoản.