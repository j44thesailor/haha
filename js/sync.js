// Adapter Firebase (Auth Google + Firestore) cho Cal.sync. Nạp qua <script type="module">.
// KHÔNG dùng npm/bundler: SDK được import từ CDN chính thức của Google, ghim đúng phiên bản.
// Nếu nạp lỗi (offline lần đầu, CDN bị chặn, thiếu cấu hình) → app vẫn chạy bình thường ở chế độ chưa đăng nhập.
const FIREBASE_VERSION = "12.11.0";
const BASE = "https://www.gstatic.com/firebasejs/" + FIREBASE_VERSION + "/";
const STATE_COLLECTION = "calendar";
const STATE_DOC = "state";

async function createBackend(cfg) {
  const [appMod, authMod, fsMod] = await Promise.all([
    import(BASE + "firebase-app.js"),
    import(BASE + "firebase-auth.js"),
    import(BASE + "firebase-firestore.js")
  ]);
  const app = appMod.initializeApp(cfg);
  const auth = authMod.getAuth(app);
  const db = fsMod.getFirestore(app); // bộ nhớ đệm mặc định (memory); dữ liệu bền nằm ở localStorage của app (local-first)
  const provider = new authMod.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });

  function stateRef(uid) { return fsMod.doc(db, "users", uid, STATE_COLLECTION, STATE_DOC); }
  function plainUser(u) { return u ? { uid: u.uid, displayName: u.displayName, email: u.email, photoURL: u.photoURL } : null; }

  // Hoàn tất luồng signInWithRedirect (nếu có). Lỗi được báo qua toast, không làm hỏng app.
  authMod.getRedirectResult(auth).catch(function (err) {
    const Cal = window.Cal;
    if (err && err.code === "auth/popup-closed-by-user") return;
    if (Cal && Cal.toast) Cal.toast.show("Đăng nhập Google không thành công (" + ((err && err.code) || "lỗi") + ")", { type: "error" });
  });

  return {
    onAuthChanged: function (cb) {
      return authMod.onAuthStateChanged(auth, function (u) { cb(plainUser(u)); }, function () { cb(null); });
    },
    signIn: async function () {
      try {
        await authMod.signInWithPopup(auth, provider);
      } catch (err) {
        const code = err && err.code;
        if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") {
          await authMod.signInWithRedirect(auth, provider); // trang sẽ chuyển hướng; kết quả xử lý ở getRedirectResult
          return;
        }
        throw err;
      }
    },
    signOut: function () { return authMod.signOut(auth); },
    subscribeDoc: function (uid, onSnap, onErr) {
      return fsMod.onSnapshot(stateRef(uid), function (snap) {
        const data = snap.exists() ? snap.data() : null;
        const ts = data && data.updatedAt;
        onSnap({
          exists: snap.exists(),
          data: data ? { events: data.events, settings: data.settings, schemaVersion: data.schemaVersion } : null,
          updatedAtMs: ts && typeof ts.toMillis === "function" ? ts.toMillis() : null,
          hasPendingWrites: snap.metadata.hasPendingWrites,
          fromCache: snap.metadata.fromCache
        });
      }, onErr);
    },
    writeDoc: function (uid, payload) {
      return fsMod.setDoc(stateRef(uid), {
        events: payload.events,
        settings: payload.settings,
        schemaVersion: payload.schemaVersion,
        updatedAt: fsMod.serverTimestamp()
      });
    }
  };
}

async function boot() {
  const Cal = (window.Cal = window.Cal || {});
  const sync = Cal.sync;
  if (!sync) return;
  const cfg = Cal.firebaseConfig;
  if (!cfg || !cfg.apiKey || !cfg.projectId) { sync.setUnavailable("not_configured"); return; }
  try {
    sync.attachBackend(await createBackend(cfg));
  } catch (err) {
    sync.setUnavailable("load_failed", err);
    // Lần đầu mở khi đang offline / CDN lỗi: thử lại một lần khi có mạng.
    window.addEventListener("online", function retry() {
      window.removeEventListener("online", retry);
      boot();
    });
  }
}

boot();
