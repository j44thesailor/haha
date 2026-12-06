(function () {
  "use strict";
  const Cal = (window.Cal = window.Cal || {});

  // UI đồng bộ: nút tài khoản ở header (#btn-account + menu #account-menu) và chỉ báo trạng thái ở thanh trạng thái (#status-sync).
  // Mọi nội dung người dùng (tên, email) chỉ render bằng textContent.
  const STATUS_TEXT = {
    "synced": "✓ đã đồng bộ",
    "syncing": "⟳ đang đồng bộ",
    "offline": "⚠ offline",
    "error": "⚠ lỗi đồng bộ"
  };

  function init() {
    const btn = document.getElementById("btn-account");
    const menu = document.getElementById("account-menu");
    const nameEl = document.getElementById("account-name");
    const signOutBtn = document.getElementById("btn-signout");
    const statusEl = document.getElementById("status-sync");
    if (!btn || !Cal.sync) return;

    let signingIn = false;
    let menuOpen = false;

    function closeMenu(restoreFocus) {
      if (!menuOpen) return;
      menuOpen = false;
      menu.hidden = true;
      btn.setAttribute("aria-expanded", "false");
      if (restoreFocus) btn.focus();
    }
    function openMenu() {
      menuOpen = true;
      menu.hidden = false;
      btn.setAttribute("aria-expanded", "true");
      signOutBtn.focus();
    }

    function safeImageUrl(u) {
      return typeof u === "string" && /^https:\/\//i.test(u) ? u : "";
    }

    function renderButton(info) {
      btn.textContent = "";
      if (!info.configured) { btn.hidden = true; return; }
      btn.hidden = false;
      if (info.user) {
        const label = info.user.displayName || info.user.email || "Tài khoản";
        btn.classList.add("account-btn-user");
        btn.setAttribute("aria-label", "Tài khoản " + label + ". Mở menu");
        btn.setAttribute("aria-haspopup", "menu");
        btn.title = label;
        const photo = safeImageUrl(info.user.photoURL);
        let avatar;
        if (photo) {
          avatar = document.createElement("img");
          avatar.className = "account-avatar";
          avatar.alt = "";
          avatar.referrerPolicy = "no-referrer";
          avatar.src = photo;
          avatar.addEventListener("error", function () {
            const fb = document.createElement("span");
            fb.className = "account-avatar account-avatar-initial";
            fb.textContent = (label.trim().charAt(0) || "?").toUpperCase();
            if (avatar.parentNode) avatar.parentNode.replaceChild(fb, avatar);
          });
        } else {
          avatar = document.createElement("span");
          avatar.className = "account-avatar account-avatar-initial";
          avatar.textContent = (label.trim().charAt(0) || "?").toUpperCase();
        }
        btn.appendChild(avatar);
        nameEl.textContent = info.user.email ? (info.user.displayName ? info.user.displayName + " · " + info.user.email : info.user.email) : label;
      } else {
        closeMenu(false);
        btn.classList.remove("account-btn-user");
        btn.setAttribute("aria-label", "Đăng nhập bằng Google để đồng bộ lịch giữa các thiết bị");
        btn.setAttribute("aria-haspopup", "false");
        btn.title = "Đăng nhập Google để đồng bộ";
        btn.textContent = signingIn ? "Đang mở…" : "Đăng nhập Google";
        nameEl.textContent = "";
      }
      btn.disabled = signingIn;
      btn.setAttribute("aria-busy", signingIn ? "true" : "false");
    }

    function renderStatus(info) {
      if (!statusEl) return;
      if (!info.user) { statusEl.hidden = true; statusEl.textContent = ""; statusEl.removeAttribute("title"); return; }
      statusEl.hidden = false;
      statusEl.textContent = STATUS_TEXT[info.status] || "";
      statusEl.dataset.status = info.status;
      if (info.message) statusEl.title = info.message; else statusEl.removeAttribute("title");
      statusEl.setAttribute("aria-label", "Trạng thái đồng bộ: " + (STATUS_TEXT[info.status] || "") + (info.message ? ". " + info.message : ""));
    }

    function render(info) {
      renderButton(info);
      renderStatus(info);
    }

    function showError(err) {
      const code = err && err.code ? String(err.code) : "";
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return; // người dùng tự đóng
      let msg = "Đăng nhập không thành công.";
      if (code === "unavailable") msg = "Chưa tải được dịch vụ đồng bộ (đang offline hoặc bị chặn). Kiểm tra mạng rồi tải lại trang.";
      else if (code === "auth/unauthorized-domain") msg = "Tên miền này chưa được thêm vào Authorized domains của Firebase.";
      else if (code === "auth/network-request-failed") msg = "Lỗi mạng khi đăng nhập. Thử lại sau.";
      else if (code) msg += " (" + code + ")";
      if (Cal.toast) Cal.toast.show(msg, { type: "error" });
    }

    btn.addEventListener("click", function () {
      const info = Cal.sync.getInfo();
      if (info.user) { if (menuOpen) closeMenu(true); else openMenu(); return; }
      if (signingIn) return;
      signingIn = true;
      render(Cal.sync.getInfo());
      Cal.sync.signIn().then(null, showError).then(function () {
        signingIn = false;
        render(Cal.sync.getInfo());
      });
    });

    signOutBtn.addEventListener("click", function () {
      closeMenu(true);
      Cal.sync.signOut().then(function () {
        if (Cal.toast) Cal.toast.show("Đã đăng xuất. Lịch vẫn còn trên thiết bị này.", { type: "success" });
      }, function () {
        if (Cal.toast) Cal.toast.show("Không đăng xuất được. Thử lại.", { type: "error" });
      });
    });

    menu.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { e.preventDefault(); closeMenu(true); }
      else if (e.key === "Tab") closeMenu(false); // menu chỉ có 1 mục: Tab đưa focus ra ngoài và đóng menu
    });
    btn.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && menuOpen) { e.preventDefault(); closeMenu(true); }
    });
    document.addEventListener("click", function (e) {
      if (!menuOpen) return;
      const wrap = document.getElementById("account-wrap");
      if (wrap && !wrap.contains(e.target)) closeMenu(false);
    });

    Cal.sync.subscribe(function (_status, info) { render(info); });
    render(Cal.sync.getInfo());
    Cal.sync.init();
  }

  Cal.syncUI = { init: init };
})();
