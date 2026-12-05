# Handout: Danh sách bug cần sửa (repo: D:\vs code\haha)

## Trạng thái hiện tại
- `node tests/run.js`: pass=129, fail=0 (tất cả test hiện tại pass)
- `node --check` mọi file `.js`: sạch
- Mọi file trong `index.html` đều tồn tại

---

## Bug 1 (Cao) — reload() không reset readOnly

**File:** `js/store.js:311-319` (hàm `reload`)

**Vấn đề:** Khi app vào chế độ chỉ đọc (`schemaVersion > current`), sau đó gọi `reload()` với dữ liệu bình thường, cờ `readOnly` vẫn giữ `true` vĩnh viễn. Tất cả thao tác ghi bị chặn.

**Nguyên nhân:** `reload()` chỉ set `readOnly = true` khi `loaded.__readonly`, nhưng không bao giờ set `readOnly = false` trong các nhánh khác.

**Sửa:** Trong `reload()`, sau khi gán `state` từ `loaded` (nhánh không phải `__seed`/`__empty`), thêm `readOnly = false;`.

---

## Bug 2 (Cao) — validateEvent biến đổi đối tượng truyền vào (side-effect)

**File:** `js/store.js:130-148` (hàm `validateEvent`) và `js/store.js:106-128` (hàm `validateRecurrence`)

**Vấn đề:** `validateEvent` gán trực tiếp vào `e.description`, `e.createdAt`, `e.updatedAt`. `validateRecurrence` (gọi từ `validateEvent`) gán lại `r.exdates`. Vì `filterEvents` / `importEvents` dùng shallow copy, lồng đối tượng như `recurrence` được chia sẻ tham chiếu → dữ liệu nguồn bị thay đổi bất ngờ.

**Sửa:** Trong `validateEvent`, làm việc trên một bản sao (`const copy = Object.assign({}, e)`) hoặc đừng gán lại vào đối số đầu vào.

---

## Bug 3 (Cao) — Thống kê import hiển thị sai

**File:** `js/app.js:258-307` (hàm `importData`)

**Vấn đề:** `importData` chạy `validateEvent` để đếm "invalid" **không cắt ngắn** tiêu đề/mô tả dài. Nhưng `Cal.store.importEvents` cắt ngắn trước khi validate. Kết quả: modal nhập hiển thị bản ghi là "bị lỗi" trong khi thực tế sẽ được nhập (đã cắt ngắn).

**Sửa:** Trong `importData`, áp dụng cùng quy tắc cắt ngắn (`slice(0,120)` title, `slice(0,2000)` description) trước khi gọi `validateEvent` để thống kê chính xác.

---

## Bug 4 (Trung bình) — openQuick tiêu đề rỗng: fallback text mã chết

**File:** `js/modal.js:841`

**Vấn đề:** `finalTitle = title || "(Không có tiêu đề)"` nhưng `createEvent` → `validateEvent` từ chối tiêu đề trống → fallback không bao giờ được dùng, người dùng chỉ nhận toast lỗi.

**Sửa:** Hoặc cho phép tiêu đề trống trong quick-create (bỏ validate rỗng cho mode quick), hoặc hiển thị lỗi rõ ràng thay vì fallback không dùng được.

---

## Bug 5 (Trung bình) — Chọn giờ/phút không kích hoạt sự kiện `change`

**File:** `js/pickers.js:604-617` (selectHour/selectMinute trong time picker)

**Vấn đề:** `selectHour`/`selectMinute` chỉ gọi `dispatchInput()`. Listener `startPicker.change` trong modal (tự điều chỉnh giờ kết thúc giữ nguyên khoảng cách) chỉ chạy khi popover đóng (`close()` gọi `dispatchChange()`). Thời gian kết thúc không tự điều chỉnh theo thời gian thực khi chọn giờ.

**Sửa:** Trong `selectHour`/`selectMinute`, gọi `dispatchChange()` thay vì/chỉ là `dispatchInput()` (hoặc thêm cả hai).

---

## Bug 6 (Trung bình) — Kéo sự kiện lặp (occurrence) chỉnh sự kiện chủ (master)

**File:** `js/interactions.js:340-341, 389-391` (beginResizeDrag, beginMoveDrag)

**Vấn đề:** `dataset.eventId` của occurrence là `masterId`. `handleMoveUp`/`handleResizeUp` gọi `updateEvent(masterId, ...)` → ảnh hưởng toàn bộ chuỗi. Không có cách chỉnh duy nhất một lần xảy ra qua kéo (trong khi modal có nút "Xóa chỉ ngày này").

**Sửa:** Khi kéo occurrence (`dragState.occDate !== null`), tạo bản sao occurrence với `date` mới thay vì sửa master, hoặc dùng `excludeOccurrence` + `createEvent` cho lần đó.

---

## Bug 7 (Thấp) — backupKey dùng Date.now() dễ trùng khóa

**File:** `js/store.js:18`

**Vấn đề:** Hai lần sao lưu trong cùng một mili-giây gây trùng khóa, ghi đè lẫn nhau; `pruneBackups` có thể kết thúc với ít hơn 3 bản sao lưu.

**Sửa:** Thêm counter hoặc random suffix vào `backupKey()`.

---

## Bug 8 (Thấp) — month-cell:nth-child(7n) dễ vỡ

**File:** `css/styles.css:67`

**Vấn đề:** `nth-child` đếm tất cả các con (bao gồm header `.month-wd`). May mắn trúng đúng ô Chủ nhật, nhưng nếu markup thay đổi thì viền phải sẽ bị xóa ở ô sai.

**Sửa:** Dùng `.month-cell:nth-child(7n+7)` hoặc gán class rõ ràng cho ô Chủ nhật.

---

## Quy trình sửa (theo AGENTS.md)

1. Đảm bảo đang trên branch `ai-dev`: `git switch ai-dev`, rồi `git merge main`.
2. Sửa từng bug theo file trên.
3. Chạy `node --check` trên mọi file `.js` đã đổi.
4. Chạy `node tests/run.js`, phải pass=129 fail=0.
5. Cập nhật `ARCHITECTURE.md` nếu cấu trúc/file thay đổi.
6. `git add -A`, commit với Conventional Commit (`fix:`), push `ai-dev`.

---

## File liên quan

- `js/store.js` — Bug 1, 2, 7
- `js/app.js` — Bug 3
- `js/modal.js` — Bug 4
- `js/pickers.js` — Bug 5
- `js/interactions.js` — Bug 6
- `css/styles.css` — Bug 8
- `tests/run.js` — Test suite (không cần sửa unless thêm test coverage)
- `ARCHITECTURE.md` — Cập nhật nếu cấu trúc thay đổi