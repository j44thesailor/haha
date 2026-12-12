# Architecture

## Module map and dependency direction
- `js/date.js` — pure date helpers. No dependencies. Exposes `Cal.date`.
- `js/store.js` — sole localStorage access. Depends on `Cal.date`. Exposes `Cal.store`.
- `js/calendar-views.js` — pure render functions. Depends on `Cal.date`, `Cal.store.CATEGORIES`. Exposes `Cal.views`.
- `js/toast.js` — toast UI. No dependencies. Exposes `Cal.toast`.
- `js/modal.js` — modal UI. Depends on `Cal.store`, `Cal.date`, `Cal.toast`. Exposes `Cal.modal` (incl. openImport).
- `js/pickers.js` — custom form controls (date, time, select). Depends on `Cal.date`. Exposes `Cal.pickers`.
- `js/interactions.js` — pointer drag logic for create/move/resize. Depends on `Cal.date`, `Cal.views.HOUR_HEIGHT`, `Cal.store.CATEGORIES`, `Cal.modal`. Exposes `Cal.interactions`.
- `js/ai.js` — trợ lý AI (logic, không DOM): dựng prompt, gọi LLM (OpenAI-compatible `POST {baseUrl}/chat/completions`), parse + validate JSON, phát hiện trùng lịch. Depends on `Cal.date`, `Cal.store`. Exposes `Cal.ai`.
- `js/ai-ui.js` — ô chat `#ai-form`, bảng xem trước/xác nhận `#ai-panel`, form cài đặt API key. Depends on `Cal.ai`, `Cal.store`, `Cal.date`, `Cal.toast`. Exposes `Cal.aiUI` (`init({onNavigate})`).
- `js/firebase-config.js` — đặt `Cal.firebaseConfig` (công khai theo thiết kế). Thiếu file/rỗng → app chạy chưa đăng nhập, nút đăng nhập ẩn.
- `js/sync-core.js` — logic đồng bộ THUẦN (không import Firebase, test được với backend giả). Depends on `Cal.store` (+ `Cal.toast` khi hiện thông báo). Exposes `Cal.sync` (`init`, `signIn`, `signOut`, `getStatus`, `getInfo`, `subscribe`, `attachBackend`, `setUnavailable`, `setOnline`, `createController`, `mergeEvents`, `signature`).
- `js/sync.js` — `<script type="module">`: nạp Firebase (app/auth/firestore) từ `https://www.gstatic.com/firebasejs/12.11.0/` bằng `import()` trong try/catch, dựng backend và gọi `Cal.sync.attachBackend`. Lỗi nạp → `Cal.sync.setUnavailable`, app vẫn chạy.
- `js/sync-ui.js` — nút tài khoản `#btn-account` + menu `#account-menu` (Đăng xuất) + chỉ báo `#status-sync`. Depends on `Cal.sync`, `Cal.toast`. Exposes `Cal.syncUI` (`init`).
- `js/app.js` — UI state, listeners, wiring. Depends on all above.

Dependency direction: date ← store ← views/modal/pickers ← interactions ← ai ← ai-ui ← sync-core ← sync-ui ← app (sync.js là module độc lập, chỉ giao tiếp qua `Cal.sync`).

## Data flow
action (user) → Cal.store mutation → save() → notify() → subscribers (app renderAll) → views render into DOM.

## Trợ lý AI xếp lịch (nhắn tiếng người → sự kiện)
- Flow: nhập vào `#ai-input` → `Cal.ai.plan(text, history, now, settings)` → `chat()` gọi LLM → `normalizeResponse()` → `findConflicts()` → `ai-ui` hiện **xem trước** (kèm cảnh báo trùng + câu giả định của AI) → người dùng bấm "Thêm N sự kiện"/"Áp dụng N thay đổi" → `Cal.ai.applyOps(result)` → toast "Hoàn tác" (`store.restoreBackup(backupKey)`, backup lấy ngay trước khi áp dụng nên hoàn tác cả lượt). AI KHÔNG bao giờ ghi thẳng vào store.
- Prompt (`buildContext(now)` → `{prompt, refs}`; `buildSystemPrompt` là wrapper trả `prompt`): giờ hiện tại, **bảng 15 ngày tới** (ngày ↔ thứ ↔ weekday JS) để AI không tự tính thứ, lịch hiện có từ 7 ngày trước đến 21 ngày tới (mỗi lần xuất hiện 1 dòng `#N | ngày giờ | tiêu đề [| ↻ recurring]`, gộp xuống 1 dòng, tối đa 120) để né trùng và tự chọn khung giờ trống khi người dùng không nói giờ, quy ước giờ Việt ("4 giờ" = 16:00), "mai/mốt/thứ N", lặp "mỗi thứ N" → `recurrence.weekly + byWeekdays`.
- Đầu ra bắt buộc: `{"reply", "events": [mới], "updates": [{ref, scope, changes}], "deletes": [{ref, scope}]}`. Không có thay đổi nào + `reply` = câu hỏi làm rõ (giữ `history` tối đa 6 tin để trả lời tiếp).
- Validate phía client (`normalizeEvent`): bỏ event hỏng, `end` thiếu/≤`start` → +60', category lạ → `personal`, weekly: `date` dời tới thứ khớp `byWeekdays`, `until` < `date` bị bỏ, tối đa 30 event/lần, rồi qua `store.validateEvent`. Tiêu đề chỉ render bằng `textContent`.
- Cài đặt AI (provider/baseUrl/model/apiKey) lưu ở key riêng `calendar.v1.ai` qua `Cal.store.getAISettings/setAISettings` — KHÔNG nằm trong `state`, không bị export/import/replace đụng tới. Preset: Gemini (`.../v1beta/openai`, model `gemini-flash-latest`), OpenRouter (`openrouter/free`), tùy chỉnh. Key nằm trong localStorage của trình duyệt (app không có backend).
- `Cal.store.expandEventInRange` được export để kiểm tra trùng với chuỗi lặp (56 ngày đầu).
- **Sửa/dời/xóa sự kiện có sẵn**: AI tham chiếu sự kiện bằng `#N` (bảng `refs: {"#N": {id, date}}` do `buildContext` tạo, `date` = ngày của lần xuất hiện), KHÔNG chép UUID; ref lạ/bịa bị loại. `scope`: sự kiện không lặp luôn `series`; lịch lặp mặc định `occurrence`.
  - `occurrence`: tạo sự kiện lẻ mới + `excludeOccurrence` (xóa: chỉ `excludeOccurrence`).
  - `following` (từ buổi này trở đi): chuỗi cũ nhận `recurrence.until = hôm trước`, tạo chuỗi mới từ ngày đó (đổi thứ/tần suất dùng cái này, kèm `changes.recurrence`); nếu là buổi đầu tiên thì sửa/xóa thẳng chuỗi. `series`: chỉ đổi title/giờ/category/description, bỏ qua đổi ngày/lặp.
  - `planWrites(op, master)` là kế hoạch ghi thuần (create / update / exclude / delete), dùng cho cả validate (`writesValid`) lẫn `applyOps`; tạo mới luôn chạy TRƯỚC phần phá hủy và được dọn nếu bước sau lỗi. Khi áp dụng, master được đọc lại từ store (sự kiện đã biến mất → tính `failed`, các thao tác khác vẫn chạy).
  - Đổi giờ bắt đầu mà không nói giờ kết thúc → giữ thời lượng. Cảnh báo trùng lịch của bản sửa bỏ qua chính sự kiện đang sửa (`findConflicts(events, ignoreIds)`).
  - Giới hạn: chỉ sửa/xóa được sự kiện nằm trong cửa sổ 7 ngày trước → 21 ngày sau; xóa không có tombstone riêng cho đồng bộ (xem phần đồng bộ).
- Lỗi được phân loại qua `err.code`: `no_key`, `no_config`, `auth`, `rate`, `model`, `http`, `network`, `timeout`, `empty`, `bad_format`.
- DOM: `#ai-dock` (giữa `#view-container` và `#status-bar`) chứa `#ai-panel` + `#ai-form`. Toast đặt `bottom: 110px` để không che ô chat.

## Đồng bộ đám mây (Firebase Auth + Firestore)
- **Phạm vi**: chỉ Auth (Google) + Firestore. Không Analytics/Hosting/Storage, không npm/bundler. Firestore Security Rules ở `firestore.rules` (publish thủ công, xem README).
- **Mô hình dữ liệu**: một tài liệu mỗi người dùng: `users/{uid}/calendar/state` = `{ events: [...], settings: { hiddenCategories }, schemaVersion, updatedAt: serverTimestamp }`. Rules chỉ cho chủ sở hữu đọc/ghi đúng tài liệu này, kiểm tra `events is list`, `schemaVersion is int`, `updatedAt == request.time`, và từ chối mọi đường dẫn khác. KHÔNG đẩy: cài đặt AI (`calendar.v1.ai`), `sidebarCollapsed`, `view`. Nguồn payload duy nhất: `Cal.store.getSyncPayload()` (whitelist + chỉ sự kiện qua `validateEvent`).
- **API mới của store** (store vẫn không biết gì về Firebase): `applyRemoteState(state)` (validate như `importEvents`: cắt độ dài, bỏ bản ghi hỏng, khử trùng id; từ chối khi chỉ đọc / `schemaVersion` mới hơn / toàn bản ghi hỏng; lưu rồi `notify("remote")`), `getSyncPayload()`, `backupState()`/`restoreBackup(key)` (dùng cơ chế backup `calendar.v1.backup.*` có sẵn), `getSyncMeta()`/`setSyncMeta()`, `isPristineSeed()`. `notify(source)` truyền thêm nguồn cho subscriber: `undefined` = cục bộ, `"remote"` = từ đám mây, `"storage"` = tab khác; `sync-core` bỏ qua `"remote"` và `"storage"` → không có vòng lặp echo.
- **Key localStorage riêng `calendar.v1.sync`** (chỉ store.js đọc/ghi): `{ uid, lastRemoteMs, dirty, pristineSeed }`. Không chứa dữ liệu lịch. `dirty` giữ qua lần tải lại để thay đổi làm offline vẫn được đẩy sau đó; `pristineSeed` = dữ liệu chỉ là sự kiện mẫu tự sinh.
- **Luồng đẩy (local → cloud)**: store `notify()` → so `signature` (JSON chuẩn hóa events+hiddenCategories) với trạng thái đã đồng bộ; khác thì `dirty` → debounce 1s → `writeDoc` cả tài liệu. Chỉ 1 lần ghi cùng lúc; thay đổi thêm trong lúc ghi được đẩy sau khi được xác nhận. Lỗi mạng: thử lại 5s/15s/60s hoặc ngay khi sự kiện `online`; `permission-denied` không thử lại. Quá ~800 KB cảnh báo; quá ~950 KB từ chối ghi.
- **Luồng nhận (cloud → local)**: `onSnapshot`; bỏ qua snapshot `hasPendingWrites` (echo của chính mình) và `fromCache`; bỏ qua nếu `updatedAt` cũ hơn mốc đã biết; bỏ qua nếu nội dung trùng bản vừa đẩy; bỏ qua nếu đang có thay đổi cục bộ chưa đẩy (last-write-wins); còn lại → `applyRemoteState`. Dữ liệu không hợp lệ → bỏ qua + toast cảnh báo + trạng thái lỗi; `schemaVersion` đám mây mới hơn → tạm dừng, không ghi.
- **Đối chiếu sau khi đăng nhập** (snapshot máy chủ đầu tiên): (1) tài khoản khác với tài khoản đã gắn với máy → sao lưu, thay bằng dữ liệu tài khoản mới (không trộn); (2) đám mây chưa có tài liệu → đẩy dữ liệu máy (trừ khi chỉ có dữ liệu mẫu); (3) cùng tài khoản: không `dirty` → nhận bản đám mây; `dirty` và đám mây chưa đổi từ lần sync cuối → đẩy; cả hai cùng đổi → gộp; (4) lần đầu trên máy: máy trống/chỉ dữ liệu mẫu → nhận đám mây; đám mây rỗng → đẩy; hai bên khác nhau → **gộp theo `id`, `updatedAt` mới hơn thắng (bằng nhau → bản đám mây)**, sao lưu bản trên máy, đẩy bản gộp, toast "Hoàn tác" (khôi phục bản trên máy; vì đó là thay đổi cục bộ nên đám mây cũng được cập nhật theo).
- **Chế độ chỉ đọc**: `isReadOnly()` → không đăng ký lắng nghe, không ghi, `applyRemoteState` từ chối.
- **Trạng thái** (`Cal.sync.getStatus()`): `signed-out | syncing | synced | offline | error`; `getInfo()` thêm `message`, `available`, `configured`, `user`. `#status-sync` hiện ✓/⟳/⚠.
- **Đăng nhập**: `signInWithPopup`; nếu `auth/popup-blocked` hoặc môi trường không hỗ trợ → `signInWithRedirect`. Lưu ý: redirect có thể không chạy trên trình duyệt chặn lưu trữ bên thứ ba vì `authDomain` (`*.firebaseapp.com`) khác tên miền GitHub Pages.
- **Giới hạn đã biết**: last-write-wins theo cả tài liệu; xóa không có tombstone (sự kiện đã xóa có thể sống lại khi gộp/khi hai bên cùng đổi); `updatedAt` theo đồng hồ thiết bị; toàn bộ lịch trong 1 tài liệu (<1 MiB); thay đổi từ xa đến khi máy này có thay đổi chưa đẩy sẽ bị ghi đè bởi bản của máy này; đăng xuất không xóa lịch trên máy.
- **Thêm trường vào sự kiện**: ngoài các bước ở "Guides", không cần sửa gì ở sync (payload là sự kiện đã validate); khi tăng `schemaVersion` hãy cập nhật `firestore.rules` nếu đổi cấu trúc cấp cao.

## Chuyển tháng (view Tháng & mini-calendar)
- `app.js monthStepDate(from, delta)`: `addMonths` rồi đặt `currentDate` về **ngày 1** của tháng đích (hoặc về **hôm nay** nếu tháng đích là tháng hiện tại) → tránh trôi ngày 31/1 → 28/2 → 28/3. Dùng cho `stepView` (view Tháng) và nút ‹ › của mini-calendar.

## Xử lý lỗi lưu (quota / chỉ đọc)
- Mọi hàm mutate (`createEvent`, `updateEvent`, `deleteEvent`, `excludeOccurrence`, `unexcludeOccurrence`, `restoreEvent`, `importEvents`, `setSettings`, `setHiddenCategories`, `setSidebarCollapsed`) chụp snapshot trạng thái (`state.events` và `state.settings`) qua `JSON.parse(JSON.stringify(state))` trước khi sửa. Nếu `save()` trả `false` → khôi phục snapshot, KHÔNG `notify()`, trả giá trị thất bại (`null` / `false`).
- `restoreEvent(ev)`: kiểm tra `validateEvent(ev)`, trả `false` nếu id đã tồn tại trong `state.events`, ngược lại push sự kiện vào `state.events`, `save()`, `notify()`, trả `true`. Tất cả hàm mutate trả thất bại và không đổi `state` khi `isReadOnly() === true`.
- `unexcludeOccurrence(masterId, isoDate)`: gỡ `isoDate` khỏi `recurrence.exdates` của master event, `save()`, `notify()`; trả `false` nếu master không tồn tại, không lặp, hoặc ngày không có trong `exdates`.
- `save()` phân biệt lỗi: `readOnly` → `lastReason = "readonly"`; ném `QuotaExceededError` → `"quota"`; khác → `"other"`; lưu thành công → `null`. Xem `Cal.store.lastSaveReason()`.
- `importEvents` thành công thêm trường `saved: true`; thất bại trả `{added:0, updated:0, skipped:records.length, duplicatesInFile:0, saved:false}`.
- `app.js` importData: nếu `res.saved === false` hiển thị toast lỗi "Không lưu được: bộ nhớ trình duyệt đã đầy. Dữ liệu cũ vẫn được giữ." thay vì toast thành công; nhánh "Thay thế" chỉ hiện nút "Hoàn tác" khi nhập thành công. Trước khi import ước lượng `JSON.stringify(records).length * 2` bytes và từ chối sớm nếu vượt ~4.5MB.
- `js/modal.js`: khi `createEvent`/`updateEvent` trả null do `lastSaveReason() === "quota"` hiển thị thông điệp "bộ nhớ trình duyệt đã đầy" và KHÔNG đóng modal (dữ liệu nhập không bị mất).

## Chế độ chỉ đọc (read-only, schemaVersion > hiện tại)

- `js/store.js`: `isReadOnly()` trả `true`; mọi hàm mutate (`createEvent`, `updateEvent`, `deleteEvent`, `excludeOccurrence`, `unexcludeOccurrence`, `restoreEvent`, `importEvents`, `setSettings`, `setHiddenCategories`, `setSidebarCollapsed`) trả thất bại, không đổi `state`, không `notify()` (qua `save()` trả `false`).
- `js/app.js`: `#status-right` hiển thị nhãn cố định "🔒 chỉ đọc (dữ liệu từ phiên bản mới hơn)"; nút "+ Tạo sự kiện" (`#btn-new-event`) bị `disabled`; click/Enter trên ô ngày ở view Tháng không mở form tạo.
- `js/interactions.js`: `onPointerDown` thoát sớm khi `isReadOnly()` → không tạo/kéo/resize sự kiện.
- `js/modal.js`: modal xem chi tiết ở chế độ chỉ đọc ẩn nút "Sửa" và "Xóa" (chỉ còn "Đóng").

Drag-create flow:
pointerdown on empty day column → interactions tracks drag → ghost rendered live → pointerup → modal.openQuick({date,start,end,anchorRect}) → user submits → store.createEvent → notify → renderAll → overlap layout applies.

## Data schema
localStorage key `calendar.v1` = { schemaVersion:1, events:[], settings:{ hiddenCategories, sidebarCollapsed, view } }.
`settings.view` là `"month"|"week"|"day"` (mặc định `"month"` khi thiếu/sai — xem `normalizeSettings`); KHÔNG lưu `currentDate` (app luôn mở ở hôm nay). `setSettings` nhận `view` hợp lệ; đổi view qua `app.js` gọi `saveSettings()`.
Backup keys: `calendar.v1.backup.<timestamp>` (max 3). Metadata đồng bộ: `calendar.v1.sync` (xem mục Đồng bộ đám mây). Read-only mode when schemaVersion > current.
Event: { id, title, date:"YYYY-MM-DD", start:"HH:mm", end:"HH:mm", categoryId, description, createdAt, updatedAt, recurrence }.
recurrence: null, hoặc { freq:"daily"|"weekly"|"monthly", interval:number(1..365), byWeekdays?:number[] (0..6), until?:string|null, exdates?:string[] }.
Categories defined in store.js.
Event limits: title max 120 chars, description max 2000 chars (enforced in validateEvent, modal maxlength, and truncated on import).

Migration: when schemaVersion increases, add a migrate() branch in store.js that transforms old data to new shape and bumps version. Keep backward compat.

## Guides
- Add a view: add renderX in calendar-views.js, add case in app.js renderAll and view switcher.
- Add a category: add to CATEGORIES in store.js.
- Add an event field: update Event shape, validateEvent, createEvent/updateEvent, modal form.
- Add recurring events: store `recurrence` rule on event; `expandEventInRange(ev, startISO, endISO)` in store.js expands occurrences (daily/weekly/monthly, byWeekdays, until, exdates); nhảy gần đầu khoảng yêu cầu trước khi duyệt và giới hạn an toàn 2000 vòng trong khoảng (thay vì cứng 1000 bước từ ngày gốc); `eventsForDate`/`eventsInRange` expand all `state.events`; views unchanged. `Cal.store.excludeOccurrence(masterId, isoDate)` thêm ngày vào `recurrence.exdates` của master, rồi `save()` + `notify()`.
- Add drag-move/resize: extend interactions.js with new pointerdown handlers on .tg-event; mutate event in store on pointerup; re-render.
- Add a custom picker: implement in `js/pickers.js` under `Cal.pickers`, expose `createDatePicker`, `createTimePicker`, `createSelect`; each returns wrapper with `.value`, `.id`, `.name`, `setAttribute`, `focus()`, `addEventListener`, `dispatchEvent` compatible with validation code; uses dark-theme popovers with `--surface`, `--panel`, `--accent`, `JetBrains Mono`; only one popover open at a time; click outside or Escape closes active popover.

## Timegrid DOM (view Tuần/Ngày)
- `.tg-body` là vùng cuộn duy nhất (`flex-direction: column`, `overflow: auto`, `scrollbar-gutter: stable`).
- `.tg-header` nằm bên trong `.tg-body` (`position: sticky; top: 0`) → header ngày thẳng hàng tuyệt đối với cột khi cuộn dọc/ngang.
- `.tg-grid` chứa `.tg-timecol` + các `.tg-daycol`; mỗi cột có chiều cao cố định `24 * HOUR_HEIGHT` (1152px) nên click/kéo nhận đúng mọi giờ 00:00–23:59; đường kẻ dọc chạy hết 24 giờ.
- `app.js`: `updateHeaderAria` là biến cấp module, được gán trong `init()`; `renderAll` chỉ gọi khi đã gán (trước đây gọi hàm chỉ tồn tại trong `init` → ReferenceError mỗi lần render).
- `app.js renderAll`: lưu `.tg-body.scrollTop` trước khi render và khôi phục sau (chỉ Tuần/Ngày); `scrollTo8()` chỉ chạy khi mở app lần đầu và khi đổi từ view khác sang Tuần/Ngày.
- Mini-calendar: `renderMiniCal` nhận `events` và hiện chấm (`.mini-dot`) dưới ngày có sự kiện (theo `hiddenCategories`); `app.js` tự gọi `Cal.store.eventsInRange` cho đúng 42 ô của mini-calendar rồi truyền vào (render vẫn thuần).
- `setInterval` 60s: chỉ cập nhật `top` của `.tg-nowline`; phát hiện qua nửa đêm (`toISODate` đổi) thì `renderAll()` 1 lần để cập nhật "hôm nay" ở mọi view.
- Sự kiện ngắn (cao < 30px): thêm class `.tg-event-short` (giảm padding, tiêu đề 1 dòng ellipsis), ẩn dòng giờ và đặt `title="HH:mm – HH:mm · Tên"` để xem đầy đủ khi rê chuột.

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

## Modal accessibility & behavior (js/modal.js)
- Single `#modal-root` from index.html; `ensureRoot()` reuses it (no duplicate IDs).
- One global Escape handler via `root.onkeydown` per modal instance; no duplicate document-level listeners.
- Modal box: `role="dialog"`, `aria-modal="true"`, `aria-labelledby` pointing to the heading (`h3`).
- On open: focus Title input (form modes) or Edit button (view mode); save `lastFocusedElement` and restore on close.
- Focus trap: Tab/Shift+Tab cycles within modal focusable elements.
- Labels linked via `for`/`id`; validation errors use `aria-invalid` + `aria-describedby` on the input, error elements have `aria-live="polite"`.
- On submit failure: focus first invalid field.
- Enter in Title input submits the form (native form submit).
- Character limits: title 120, description 2000 — enforced via `maxlength`, `validateEvent` in store, truncation on import, live counters shown when < 20 chars remaining.
- CSS: modal `max-height: 90vh`, `overflow-y: auto`, `overflow-x: hidden`; title/meta/description have `overflow-wrap: anywhere; word-break: break-word` — never horizontal scroll.
- When Start time changes, End time auto-adjusts preserving duration (unless user manually edited End); clamped at 23:59.
- View modal: date formatted via `Intl.DateTimeFormat("vi-VN", {weekday:"long", day:"numeric", month:"long", year:"numeric"})`; time range shows duration "HH:mm – HH:mm (X giờ Y phút)"; category dot colored.
- Recurrence form: `renderForm()` có select **Lặp lại** (`none`/`daily`/`weekly`/`monthly`); khi khác `none` hiện `.recurrence-box` gồm input số **Lặp mỗi** (`interval` 1..365, nhãn đơn vị động), hàng `.weekday-pills` (chỉ `weekly`, checkbox T2..CN giá trị 1..6,0, mặc định tick thứ của ngày bắt đầu), select **Kết thúc** (`never`/`until`) + `<input type="date">` (mặc định +1 tháng, validate `until >= date`). Submit đóng gói `recurrence` (hoặc `null`) truyền vào `createEvent`/`updateEvent`.
- View modal: nếu `ev.recurrence` hiển thị dòng `.modal-recurrence` mô tả quy tắc (vd "↻ Lặp mỗi 2 ngày, đến 31/12/2026"). Nút **Xóa** trên sự kiện lặp thay `confirm` bằng 3 nút trong `.modal-actions`: "Xóa chỉ ngày này" (`excludeOccurrence(masterId, occDate)`), "Xóa toàn bộ chuỗi" (`deleteEvent(masterId)`), "Hủy".
- `openView(id, occDate)` nhận thêm ngày occurrence (từ `data-occ-date` trên `.month-event`/`.tg-event`); sửa occurrence (`mode==="edit"`) nạp dữ liệu master event để sửa toàn chuỗi.

## Testing
- Run `node tests/run.js` (no npm, no browser). Mini runner in `tests/run.js`, helpers in `tests/helpers.js`.
- Helpers use `vm` with a fake sandbox (window, localStorage, crypto) to load `js/date.js` and `js/store.js`.
- Tests follow correct behavior; known-failing tests are marked in `KNOWN_FAILING`.
- `tests/live-ai.js` là script độc lập (không nằm trong `tests/run.js`): nạp mã app trong vm sandbox, seed dữ liệu mẫu, rồi chạy các nhóm test A, C, D, E, F của kế hoạch AI chat đối với endpoint OpenRouter thật qua `Cal.ai.plan()`. Cần `OPENROUTER_API_KEY` và `AI_MODEL` trong env. Xem README.md chi tiết cách chạy.

## Rules
- Only store.js touches localStorage.
- Render functions are pure: no storage access, no side effects.
- User text rendered via textContent only.
- Never parse "YYYY-MM-DD" with new Date(str); use Cal.date helpers.

## Responsive (màn hình hẹp ≤768px)
- Sidebar: `#sidebar` thành `position: fixed` trượt từ trái (`transform: translateX`), có `.sidebar-backdrop` nền mờ bấm để đóng; mặc định đóng khi mở app. Mở/đóng chỉ toggle class `.open` trong DOM, KHÔNG ghi `settings.sidebarCollapsed` (không ảnh hưởng bản desktop). Chọn ngày ở mini-calendar tự đóng drawer.
- Header: `#app-header` cho phép xuống 2 hàng; `#btn-new-event` hiển thị “+” giữ `aria-label="Tạo sự kiện"`; tiêu đề kỳ xem cắt ellipsis; nút điều hướng có vùng chạm tối thiểu 44×44px; `body` không cuộn ngang.
- View Tuần: `.tg-daycol`/`.tg-dayhead` min-width 88px; `.tg-header` và `.tg-grid` cùng min-width `calc(60px + 7 * 88px)` để thẳng hàng khi cuộn ngang; `.tg-timecol`/`.tg-corner` `position: sticky; left: 0`; `.tg-body` cuộn ngang bên trong.
- Ô ngày mini-calendar ≥44×44px; các nút điều hướng, nút modal, nút nav mini-calendar/picker ≥44×44px.
- Modal: bottom sheet đáy màn hình (`left/right: 8px`, `max-height: 90dvh`), rộng tối đa 100% − 16px; popover chọn ngày/giờ căn giữa ngang, tối đa 100% − 16px.
- Đơn vị: `#app-body` dùng `100dvh` thay `100vh`; thêm `<meta name="theme-color" content="#0b0a18">`.
- Desktop (>768px): giữ nguyên bố cục flex và hành vi thu gọn sidebar qua `settings.sidebarCollapsed`.


## Tính năng nâng cao (Stage 1–3)
- **Sự kiện Cả ngày & Vắt qua nửa đêm / Nhiều ngày**: Event hỗ trợ tùy chọn `allDay: boolean` (mặc định `false`) và `endDate: "YYYY-MM-DD"` (`>= date`). Khi `endDate > date`, `expandEventInRange` tách sự kiện thành từng phân đoạn theo ngày (hỗ trợ cả ca đêm `end <= start` và lịch nhiều ngày); view Tuần/Ngày hiển thị thanh `.tg-allday-row` dính dưới header cho sự kiện cả ngày.
- **Lặp Hàng năm & Theo số lần**: `recurrence.freq` hỗ trợ thêm `"yearly"` (dùng `Cal.date.addYears`, xử lý năm nhuận 29/02 → 28/02); `recurrence.count` (`1..999`) giới hạn chính xác số buổi xuất hiện. Sửa sự kiện lặp trong modal hỗ trợ chọn phạm vi (`occurrence` / `following` / `series`) và luôn giữ `exdates`.
- **Chế độ Lịch trình (Agenda) & Tìm kiếm**: `settings.view` hỗ trợ thêm `"agenda"` (`Cal.views.renderAgenda`, 60 ngày tới). Ô `#search-input` lọc sự kiện trực tiếp và hiển thị qua `Cal.views.renderSearchResults`.
- **Giao diện Sáng / Tối & Danh mục tùy chỉnh**: `settings.theme` (`"dark"` | `"light"`, gắn `data-theme` trên `<html>`). `settings.customCategories` lưu các danh mục tự tạo qua `Cal.store.getCategories()`, `addCategory()`, `deleteCategory()` (xóa danh mục tự tạo tự chuyển sự kiện liên quan về `"personal"`).
- **Phím tắt & Kéo-thả nâng cao**: Phím tắt toàn cục `T`, `M`, `W`, `D`, `A`, `←/K`, `→/J`, `C`, `/`, `?` (kèm bảng hướng dẫn `Cal.modal.openShortcuts`). Kéo-thả di chuyển/đổi thời lượng ở Tuần/Ngày và kéo đổi ngày ở Tháng đều hiện toast **Hoàn tác**.
