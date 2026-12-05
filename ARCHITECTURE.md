# Architecture

## Module map and dependency direction
- `js/date.js` — pure date helpers. No dependencies. Exposes `Cal.date`.
- `js/store.js` — sole localStorage access. Depends on `Cal.date`. Exposes `Cal.store`.
- `js/calendar-views.js` — pure render functions. Depends on `Cal.date`, `Cal.store.CATEGORIES`. Exposes `Cal.views`.
- `js/toast.js` — toast UI. No dependencies. Exposes `Cal.toast`.
- `js/modal.js` — modal UI. Depends on `Cal.store`, `Cal.date`, `Cal.toast`. Exposes `Cal.modal` (incl. openImport).
- `js/interactions.js` — pointer drag logic for create/move/resize. Depends on `Cal.date`, `Cal.views.HOUR_HEIGHT`, `Cal.store.CATEGORIES`, `Cal.modal`. Exposes `Cal.interactions`.
- `js/app.js` — UI state, listeners, wiring. Depends on all above.

Dependency direction: date ← store ← views/modal ← interactions ← app.

## Data flow
action (user) → Cal.store mutation → save() → notify() → subscribers (app renderAll) → views render into DOM.

Drag-create flow:
pointerdown on empty day column → interactions tracks drag → ghost rendered live → pointerup → modal.openQuick({date,start,end,anchorRect}) → user submits → store.createEvent → notify → renderAll → overlap layout applies.

## Data schema
localStorage key `calendar.v1` = { schemaVersion:1, events:[], settings:{ hiddenCategories, sidebarCollapsed } }.
Backup keys: `calendar.v1.backup.<timestamp>` (max 3). Read-only mode when schemaVersion > current.
Event: { id, title, date:"YYYY-MM-DD", start:"HH:mm", end:"HH:mm", categoryId, description, createdAt, updatedAt }.
Categories defined in store.js.

Migration: when schemaVersion increases, add a migrate() branch in store.js that transforms old data to new shape and bumps version. Keep backward compat.

## Guides
- Add a view: add renderX in calendar-views.js, add case in app.js renderAll and view switcher.
- Add a category: add to CATEGORIES in store.js.
- Add an event field: update Event shape, validateEvent, createEvent/updateEvent, modal form.
- Add recurring events: store repeating rule on event; expand in eventsForDate/eventsInRange; views unchanged.
- Add drag-move/resize: extend interactions.js with new pointerdown handlers on .tg-event; mutate event in store on pointerup; re-render.

## Timegrid DOM (view Tuần/Ngày)
- `.tg-body` là vùng cuộn duy nhất (`flex-direction: column`, `overflow: auto`, `scrollbar-gutter: stable`).
- `.tg-header` nằm bên trong `.tg-body` (`position: sticky; top: 0`) → header ngày thẳng hàng tuyệt đối với cột khi cuộn dọc/ngang.
- `.tg-grid` chứa `.tg-timecol` + các `.tg-daycol`; mỗi cột có chiều cao cố định `24 * HOUR_HEIGHT` (1152px) nên click/kéo nhận đúng mọi giờ 00:00–23:59; đường kẻ dọc chạy hết 24 giờ.
- `app.js renderAll`: lưu `.tg-body.scrollTop` trước khi render và khôi phục sau (chỉ Tuần/Ngày); `scrollTo8()` chỉ chạy khi mở app lần đầu và khi đổi từ view khác sang Tuần/Ngày.
- `setInterval` 60s: chỉ cập nhật `top` của `.tg-nowline`; phát hiện qua nửa đêm (`toISODate` đổi) thì `renderAll()` 1 lần để cập nhật "hôm nay" ở mọi view.

## Interactions (create/move/resize) — `js/interactions.js`
- **Click không kéo** (moved = false): mở `Cal.modal.openQuick` với khung 1 giờ, làm tròn 30 phút; ghost hiển thị đúng khung giờ khi popover mở, tự biến mất khi đóng/hủy/lưu/Esc (gọi `removeGhost` trong cleanup).
- **Kéo chuột**: ghost cập nhật theo thời gian thực, `requestAnimationFrame` auto-scroll khi con trỏ trong vùng mép 40px (tính lại theo vị trí con trỏ mới nhất mỗi tick, cập nhật ghost mỗi tick), dừng khi thả/Esc/pointercancel.
- **Cảm ứng (touch)**:
  - Giữ 300ms (LONG_PRESS_MS) → kích hoạt long-press, rung nhẹ `navigator.vibrate?.(10)`.
  - Nếu ngón tay di chuyển >10px (LONG_PRESS_MOVE_THRESHOLD) TRƯỚC khi hết 300ms → hủy long-press, để trình duyệt cuộn bình thường.
  - Sau khi long-press kích hoạt: đăng ký `touchmove` với `{ passive: false }` và `preventDefault()` để chặn cuộn, gỡ listener khi kết thúc.
  - KHÔNG đặt `touch-action:none` cố định lên cột (giữ cuộn mobile bình thường).
- **Esc khi đang kéo**: hủy hẳn (không mở popover), ghost biến mất.
- **Chuột phải / thanh cuộn**: không bắt đầu kéo (`e.button !== 0`).
- **swallowClick**: chỉ đăng ký sau kéo thực sự (moved = true), tự gỡ bằng `{ once: true }` và `setTimeout(..., 0)`.
- Không để listener dư sau mỗi lần kéo (cleanup gỡ tất cả pointermove/pointerup/pointercancel/keydown/touchmove).

## Testing
- Run `node tests/run.js` (no npm, no browser). Mini runner in `tests/run.js`, helpers in `tests/helpers.js`.
- Helpers use `vm` with a fake sandbox (window, localStorage, crypto) to load `js/date.js` and `js/store.js`.
- Tests follow correct behavior; known-failing tests are marked in `KNOWN_FAILING`.

## Rules
- Only store.js touches localStorage.
- Render functions are pure: no storage access, no side effects.
- User text rendered via textContent only.
- Never parse "YYYY-MM-DD" with new Date(str); use Cal.date helpers.