(function () {
  "use strict";
  const Cal = (window.Cal = window.Cal || {});

  // Logic đồng bộ THUẦN (không import Firebase) → test được bằng backend giả.
  // `js/sync.js` (ES module) nạp Firebase từ CDN rồi gọi Cal.sync.attachBackend(...).
  // Chiến lược: local-first, last-write-wins theo cả tài liệu (xem ARCHITECTURE.md → "Đồng bộ đám mây").

  const DEBOUNCE_MS = 1000;
  const WARN_BYTES = 800000;   // cảnh báo gần giới hạn 1 MiB/tài liệu của Firestore
  const MAX_BYTES = 950000;    // từ chối ghi (chừa biên cho overhead của Firestore)
  const RETRY_MS = [5000, 15000, 60000];

  function utf8Length(str) {
    let n = 0;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      if (c < 0x80) n += 1;
      else if (c < 0x800) n += 2;
      else if (c >= 0xd800 && c <= 0xdbff) { n += 4; i++; }
      else n += 3;
    }
    return n;
  }

  // JSON chuẩn hóa (khóa sắp xếp) để so sánh nội dung bất kể thứ tự khóa/thứ tự sự kiện.
  function canon(v) {
    if (Array.isArray(v)) return "[" + v.map(canon).join(",") + "]";
    if (v && typeof v === "object") {
      return "{" + Object.keys(v).sort().filter(function (k) { return v[k] !== undefined; }).map(function (k) { return JSON.stringify(k) + ":" + canon(v[k]); }).join(",") + "}";
    }
    return JSON.stringify(v === undefined ? null : v);
  }
  function signature(payload) {
    const events = ((payload && payload.events) || []).filter(function (e) { return e && typeof e === "object"; }).sort(function (a, b) { const x = String(a.id), y = String(b.id); return x < y ? -1 : (x > y ? 1 : 0); });
    const hidden = ((payload && payload.settings && payload.settings.hiddenCategories) || []).slice().sort();
    return canon({ events: events, hidden: hidden });
  }

  // Gộp theo id; updatedAt mới hơn thắng; bằng nhau → giữ bản đám mây. Xóa KHÔNG được theo dõi (không tombstone).
  function mergeEvents(localEvents, remoteEvents) {
    const map = {};
    const order = [];
    (remoteEvents || []).forEach(function (e) {
      if (!e || typeof e.id !== "string") return;
      if (!map[e.id]) order.push(e.id);
      map[e.id] = e;
    });
    (localEvents || []).forEach(function (e) {
      if (!e || typeof e.id !== "string") return;
      const r = map[e.id];
      if (!r) { map[e.id] = e; order.push(e.id); }
      else if ((e.updatedAt || 0) > (r.updatedAt || 0)) map[e.id] = e;
    });
    return order.map(function (id) { return map[id]; });
  }

  function makeErr(code, message) { const e = new Error(message || code); e.code = code; return e; }

  function describeError(err) {
    const code = err && err.code ? String(err.code) : "";
    if (code.indexOf("permission-denied") !== -1) return "Không có quyền ghi Firestore (hãy publish firestore.rules)";
    if (code.indexOf("unavailable") !== -1 || code.indexOf("network") !== -1) return "Không kết nối được máy chủ";
    return "Lỗi đồng bộ" + (code ? " (" + code + ")" : "");
  }

  function createController(deps) {
    const store = deps.store;
    const timers = deps.timers || { setTimeout: function (f, ms) { return setTimeout(f, ms); }, clearTimeout: function (t) { clearTimeout(t); } };
    function toastApi() { return deps.toast || Cal.toast || null; }
    function say(msg, opts) { const t = toastApi(); if (t && t.show) { try { return t.show(msg, opts); } catch (e) {} } return null; }

    let backend = null;
    let initRequested = false;
    let started = false;
    let storeUnsub = null;
    let unavailable = null;          // { reason } khi không nạp được Firebase / chưa cấu hình
    let user = null;
    let unsubDoc = null;
    let session = 0;                 // tăng mỗi lần đổi phiên đăng nhập → bỏ qua callback muộn
    let initialDone = false;
    let blocked = null;              // chuỗi lý do: KHÔNG ghi (vd dữ liệu đám mây từ phiên bản mới hơn)
    let listenErr = null;
    let writeErr = null;
    let online = deps.isOnline ? !!deps.isOnline() : true;

    let dirty = false;               // có thay đổi cục bộ chưa đẩy (đồng bộ với meta trong store)
    let localVersion = 0;
    let timer = null;
    let inFlight = false;
    let again = false;
    let retryTimer = null;
    let retryIdx = 0;
    let lastSyncedSig = null;        // chữ ký của trạng thái mà đám mây (theo hiểu biết của ta) đang giữ
    let warnedSize = false;
    let lastWarn = "";
    let schemaCache = null;
    const listeners = [];

    function currentSchema() {
      if (schemaCache === null) { try { schemaCache = store.getSyncPayload().schemaVersion; } catch (e) { schemaCache = 1; } }
      return schemaCache;
    }

    // ---------- trạng thái ----------
    function computeStatus() {
      if (!user) return "signed-out";
      if (store.isReadOnly()) return "error";
      if (blocked) return "error";
      if (!online) return "offline";
      if (listenErr || writeErr) return "error";
      if (!initialDone || inFlight || timer || dirty) return "syncing";
      return "synced";
    }
    function computeMessage() {
      if (!user) return "";
      if (store.isReadOnly()) return "Chế độ chỉ đọc: không đồng bộ";
      if (blocked) return blocked;
      if (!online) return "Đang offline: thay đổi sẽ được đồng bộ khi có mạng";
      if (writeErr) return writeErr.message;
      if (listenErr) return listenErr.message;
      return "";
    }
    function getInfo() {
      return {
        status: computeStatus(),
        message: computeMessage(),
        available: !!backend,
        configured: !(unavailable && unavailable.reason === "not_configured"),
        user: user ? { uid: user.uid, displayName: user.displayName || "", email: user.email || "", photoURL: user.photoURL || "" } : null
      };
    }
    function emit() {
      const info = getInfo();
      listeners.slice().forEach(function (fn) { try { fn(info.status, info); } catch (e) {} });
    }
    function subscribe(fn) {
      if (typeof fn === "function") listeners.push(fn);
      return function () { const i = listeners.indexOf(fn); if (i !== -1) listeners.splice(i, 1); };
    }

    function warnOnce(msg) {
      if (msg === lastWarn) return;
      lastWarn = msg;
      say(msg, { type: "error", timeout: 0 });
    }

    // ---------- đẩy lên (debounce, gộp nhiều thay đổi thành 1 lần ghi) ----------
    function canPush() { return !!(user && backend && initialDone && !blocked && !store.isReadOnly()); }

    function markDirty() {
      dirty = true;
      localVersion++;
      store.setSyncMeta({ dirty: true });
    }

    function schedulePush(immediate) {
      if (!canPush()) return;
      if (timer) { timers.clearTimeout(timer); timer = null; }
      if (immediate) { flush(); return; }
      timer = timers.setTimeout(function () { timer = null; flush(); emit(); }, DEBOUNCE_MS);
    }

    function queuePush() { dirty = true; localVersion++; store.setSyncMeta({ uid: user.uid, dirty: true }); schedulePush(true); }

    function scheduleRetry() {
      if (retryTimer) timers.clearTimeout(retryTimer);
      const delay = RETRY_MS[Math.min(retryIdx++, RETRY_MS.length - 1)];
      retryTimer = timers.setTimeout(function () { retryTimer = null; if (dirty) schedulePush(true); }, delay);
    }

    function flush() {
      if (!canPush()) return;
      if (inFlight) { again = true; return; }
      const payload = store.getSyncPayload();
      const bytes = utf8Length(JSON.stringify(payload));
      if (bytes > MAX_BYTES) {
        writeErr = { code: "too_large", message: "Dữ liệu quá lớn để đồng bộ (" + Math.round(bytes / 1024) + " KB)" };
        warnOnce("Lịch quá lớn để đồng bộ lên đám mây (giới hạn ~1 MB). Hãy xóa bớt sự kiện cũ.");
        emit();
        return;
      }
      if (bytes > WARN_BYTES && !warnedSize) {
        warnedSize = true;
        say("Lịch đang gần giới hạn dung lượng đồng bộ (" + Math.round(bytes / 1024) + " KB / ~1000 KB).", { type: "error", timeout: 0 });
      }
      const sig = signature(payload);
      const version = localVersion;
      const sess = session;
      const uid = user.uid;
      inFlight = true;
      again = false;
      let p;
      try { p = Promise.resolve(backend.writeDoc(uid, payload)); } catch (e) { p = Promise.reject(e); }
      p.then(function () {
        if (sess !== session) return;
        inFlight = false;
        writeErr = null;
        retryIdx = 0;
        lastSyncedSig = sig;
        if (localVersion === version) { dirty = false; store.setSyncMeta({ uid: uid, dirty: false }); }
        if (localVersion !== version || again) { again = false; schedulePush(false); }
        emit();
      }, function (err) {
        if (sess !== session) return;
        inFlight = false;
        writeErr = { code: err && err.code, message: describeError(err) };
        if (!(err && String(err.code).indexOf("permission-denied") !== -1)) scheduleRetry();
        emit();
      });
    }

    // ---------- kiểm tra dữ liệu từ đám mây ----------
    function checkRemote(data) {
      if (!data || typeof data !== "object" || !Array.isArray(data.events)) return { ok: false, reason: "invalid", message: "Dữ liệu trên đám mây không hợp lệ — đã bỏ qua, dữ liệu trên máy được giữ nguyên." };
      if (data.schemaVersion !== undefined && !Number.isInteger(data.schemaVersion)) return { ok: false, reason: "invalid", message: "Dữ liệu trên đám mây không hợp lệ — đã bỏ qua, dữ liệu trên máy được giữ nguyên." };
      if (data.schemaVersion > currentSchema()) return { ok: false, reason: "too_new", message: "Dữ liệu trên đám mây từ phiên bản mới hơn — tạm dừng đồng bộ (hãy tải lại/cập nhật app)." };
      return { ok: true, data: data };
    }
    function rejectRemote(reason, message) {
      listenErr = { code: reason, message: message };
      if (reason === "too_new") blocked = message;
      warnOnce(message);
    }
    function remoteOk() { listenErr = null; blocked = null; lastWarn = ""; }
    function remoteSignature(data) { return signature({ events: data.events, settings: data.settings }); }

    // ---------- đối chiếu ban đầu sau khi đăng nhập ----------
    function reconcileInitial(snap) {
      const uid = user.uid;
      const meta = store.getSyncMeta();
      const local = store.getSyncPayload();
      const localSig = signature(local);
      const remoteMs = snap.updatedAtMs || 0;
      const sameAccount = meta.uid === uid;
      const otherAccount = !!meta.uid && meta.uid !== uid;
      const localEmpty = local.events.length === 0 || store.isPristineSeed();

      function finishSynced(ms) {
        lastSyncedSig = signature(store.getSyncPayload());
        dirty = false;
        store.setSyncMeta({ uid: uid, lastRemoteMs: ms || meta.lastRemoteMs || 0, dirty: false });
      }

      let remote = null;
      if (snap.exists) {
        const chk = checkRemote(snap.data);
        if (!chk.ok) { rejectRemote(chk.reason, chk.message); initialDone = true; return; }
        remote = chk.data;
        remoteOk();
      }

      function adoptRemote() {
        const r = store.applyRemoteState(remote);
        if (!r.applied) { rejectRemote(r.reason === "too_new" ? "too_new" : "invalid", "Không áp dụng được dữ liệu từ đám mây (" + r.reason + ") — dữ liệu trên máy được giữ nguyên."); return false; }
        finishSynced(remoteMs);
        return true;
      }

      function mergeAndPush() {
        const key = store.backupState();
        const merged = mergeEvents(local.events, remote.events);
        const r = store.applyRemoteState({ events: merged, settings: local.settings });
        if (!r.applied) { rejectRemote("invalid", "Không gộp được dữ liệu từ đám mây (" + r.reason + ") — dữ liệu trên máy được giữ nguyên."); return; }
        queuePush();
        const opts = { type: "success", timeout: 15000 };
        if (key) {
          opts.actionLabel = "Hoàn tác";
          opts.onAction = function () {
            if (store.restoreBackup(key)) say("Đã hoàn tác: dữ liệu trên máy về như trước khi gộp (đám mây sẽ được cập nhật theo bản này).", { type: "success" });
            else say("Không hoàn tác được.", { type: "error" });
          };
        }
        say("Đã gộp dữ liệu trên máy với đám mây: " + merged.length + " sự kiện.", opts);
      }

      initialDone = true;

      if (otherAccount) {
        // Máy này từng gắn với tài khoản khác: KHÔNG gộp (tránh rò dữ liệu giữa hai tài khoản) → thay bằng dữ liệu của tài khoản mới.
        const hadData = local.events.length > 0 && !store.isPristineSeed();
        if (hadData) store.backupState();
        if (remote) { if (!adoptRemote()) return; }
        else if (hadData) { store.applyRemoteState({ events: [], settings: { hiddenCategories: [] } }); finishSynced(0); }
        else finishSynced(0);
        if (hadData) say("Đã đổi sang tài khoản khác: dữ liệu trên máy được thay bằng dữ liệu của tài khoản này.", { type: "success", timeout: 10000 });
        return;
      }

      if (!remote) {
        if (localEmpty && !meta.dirty) { finishSynced(0); return; }
        queuePush();
        return;
      }

      const remoteSig = remoteSignature(remote);
      if (sameAccount) {
        if (!meta.dirty) {
          if (remoteSig === localSig) { finishSynced(remoteMs); return; }
          adoptRemote();
          return;
        }
        if (remoteSig === localSig) { finishSynced(remoteMs); return; }
        if (meta.lastRemoteMs > 0 && remoteMs <= meta.lastRemoteMs) { queuePush(); return; } // đám mây chưa đổi từ lần sync cuối
        mergeAndPush();                                                                       // cả hai phía cùng đổi
        return;
      }

      // Lần đăng nhập đầu tiên trên thiết bị này
      if (localEmpty) { adoptRemote(); return; }
      if (remote.events.length === 0) { queuePush(); return; }
      if (remoteSig === localSig) { finishSynced(remoteMs); return; }
      mergeAndPush();
    }

    // ---------- nhận thay đổi từ xa sau đối chiếu ban đầu ----------
    function applyLive(snap) {
      if (!snap.exists) return;                       // tài liệu bị xóa từ xa: giữ bản local, lần sửa tới sẽ ghi lại
      const chk = checkRemote(snap.data);
      if (!chk.ok) { rejectRemote(chk.reason, chk.message); return; }
      remoteOk();
      const meta = store.getSyncMeta();
      const remoteMs = snap.updatedAtMs || 0;
      if (remoteMs && meta.lastRemoteMs && remoteMs < meta.lastRemoteMs) return; // cũ hơn trạng thái đã biết
      const remoteSig = remoteSignature(chk.data);
      if (remoteSig === lastSyncedSig) { if (remoteMs) store.setSyncMeta({ lastRemoteMs: remoteMs }); return; } // chính là bản mình đẩy/nhận
      if (dirty || inFlight || timer) return;         // LWW: thay đổi cục bộ chưa đẩy sẽ ghi đè
      if (remoteSig === signature(store.getSyncPayload())) { lastSyncedSig = remoteSig; if (remoteMs) store.setSyncMeta({ lastRemoteMs: remoteMs }); return; }
      const r = store.applyRemoteState(chk.data);
      if (!r.applied) { rejectRemote(r.reason === "too_new" ? "too_new" : "invalid", "Không áp dụng được dữ liệu từ đám mây (" + r.reason + ")."); return; }
      lastSyncedSig = signature(store.getSyncPayload());
      store.setSyncMeta({ uid: user.uid, lastRemoteMs: remoteMs || meta.lastRemoteMs || 0 });
      if (r.skipped > 0) warnOnce("Đã bỏ " + r.skipped + " bản ghi không hợp lệ từ đám mây.");
    }

    function handleSnapshot(snap) {
      if (!user || !snap) return;
      if (store.isReadOnly()) return;
      if (snap.hasPendingWrites) return;              // echo của chính lần ghi cục bộ (chưa được server xác nhận)
      if (snap.fromCache) return;                     // chưa phải dữ liệu máy chủ
      if (listenErr && listenErr.code !== "invalid" && listenErr.code !== "too_new") listenErr = null;
      if (!initialDone) reconcileInitial(snap); else applyLive(snap);
      emit();
    }

    function handleSnapError(err) {
      listenErr = { code: err && err.code, message: describeError(err) };
      emit();
    }

    // ---------- thay đổi từ store ----------
    function onStoreChange(_state, source) {
      if (source === "remote" || source === "storage") return; // không echo; tab khác tự xử lý việc đẩy của nó
      if (!user) {
        if (!store.isReadOnly() && store.getSyncMeta().uid && signature(store.getSyncPayload()) !== lastSyncedSig) store.setSyncMeta({ dirty: true });
        return;
      }
      if (store.isReadOnly()) return;
      const sigNow = signature(store.getSyncPayload());
      if (sigNow === lastSyncedSig) return;           // vd đổi view/sidebar: không phải dữ liệu đồng bộ
      markDirty();
      if (initialDone && !blocked) schedulePush(false);
      emit();
    }

    // ---------- phiên đăng nhập ----------
    function endSession() {
      session++;
      if (timer) { timers.clearTimeout(timer); timer = null; }
      if (retryTimer) { timers.clearTimeout(retryTimer); retryTimer = null; }
      if (unsubDoc) { try { unsubDoc(); } catch (e) {} unsubDoc = null; }
      user = null; initialDone = false; inFlight = false; again = false;
      blocked = null; listenErr = null; writeErr = null; retryIdx = 0; lastWarn = "";
    }

    function beginSession(u) {
      if (user && user.uid === u.uid) { user = u; emit(); return; }
      endSession();
      user = u;
      lastSyncedSig = null;
      dirty = store.getSyncMeta().dirty === true;
      if (store.isReadOnly()) { emit(); return; }    // chế độ chỉ đọc: không đăng ký lắng nghe, không ghi
      unsubDoc = backend.subscribeDoc(u.uid, handleSnapshot, handleSnapError);
      emit();
    }

    function onAuth(u) {
      if (u && u.uid) beginSession(u);
      else { endSession(); emit(); }
    }

    function subscribeStore() { if (!storeUnsub) storeUnsub = store.subscribe(onStoreChange); }

    function start() {
      if (started || !backend) return;
      started = true;
      backend.onAuthChanged(onAuth);
    }

    function init() {
      initRequested = true;
      subscribeStore();
      if (backend) start();
      emit();
    }

    function attachBackend(b) {
      backend = b;
      unavailable = null;
      if (initRequested) start();
      emit();
    }

    function setUnavailable(reason, err) {
      unavailable = { reason: reason, error: err || null };
      emit();
    }

    function signIn() {
      if (!backend) return Promise.reject(makeErr(unavailable && unavailable.reason === "not_configured" ? "not_configured" : "unavailable", "Dịch vụ đồng bộ chưa sẵn sàng"));
      try { return Promise.resolve(backend.signIn()); } catch (e) { return Promise.reject(e); }
    }
    function signOut() {
      if (!backend) return Promise.resolve();
      try { return Promise.resolve(backend.signOut()); } catch (e) { return Promise.reject(e); }
    }

    function setOnline(v) {
      online = !!v;
      if (online && dirty && canPush() && !inFlight) schedulePush(true);
      emit();
    }

    return {
      init: init,
      attachBackend: attachBackend,
      setUnavailable: setUnavailable,
      signIn: signIn,
      signOut: signOut,
      getStatus: computeStatus,
      getInfo: getInfo,
      subscribe: subscribe,
      setOnline: setOnline
    };
  }

  const controller = createController({ store: Cal.store });
  Cal.sync = Object.assign(controller, {
    createController: createController,
    mergeEvents: mergeEvents,
    signature: signature,
    utf8Length: utf8Length,
    DEBOUNCE_MS: DEBOUNCE_MS,
    WARN_BYTES: WARN_BYTES,
    MAX_BYTES: MAX_BYTES
  });

  if (typeof window.addEventListener === "function") {
    window.addEventListener("online", function () { Cal.sync.setOnline(true); });
    window.addEventListener("offline", function () { Cal.sync.setOnline(false); });
    if (window.navigator && window.navigator.onLine === false) Cal.sync.setOnline(false);
  }
})();
