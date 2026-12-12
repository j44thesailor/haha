(function () {
  "use strict";
  const Cal = (window.Cal = window.Cal || {});

  const state = {
    currentDate: new Date(),
    view: "month", // month|week|day|agenda
    hiddenCategories: [],
    sidebarCollapsed: false,
    theme: "dark",
    searchQuery: ""
  };

  let updateHeaderAria = null; // gán trong init() (cần các phần tử header); renderAll gọi lại mỗi lần render

  function applyTheme() {
    document.documentElement.dataset.theme = state.theme === "light" ? "light" : "dark";
    const btn = document.getElementById("btn-theme");
    if (btn) {
      const isLight = state.theme === "light";
      btn.textContent = isLight ? "🌙" : "☀";
      btn.title = isLight ? "Chuyển sang chế độ Tối" : "Chuyển sang chế độ Sáng";
      btn.setAttribute("aria-label", btn.title);
    }
  }

  function syncFromStore() {
    const s = Cal.store.getSettings();
    state.hiddenCategories = s.hiddenCategories.slice();
    state.sidebarCollapsed = s.sidebarCollapsed;
    state.view = ["month", "week", "day", "agenda"].indexOf(s.view) !== -1 ? s.view : "month";
    state.theme = s.theme === "light" ? "light" : "dark";
    applyTheme();
  }

  function saveSettings() {
    Cal.store.setSettings({
      hiddenCategories: state.hiddenCategories,
      sidebarCollapsed: state.sidebarCollapsed,
      view: state.view,
      theme: state.theme
    });
  }

  function setActiveViewButton() {
    document.querySelectorAll(".view-switch button").forEach(function (x) {
      x.classList.toggle("active", x.dataset.view === state.view);
    });
  }

  function titleForView() {
    if (state.view === "month") return Cal.date.monthTitle(state.currentDate);
    if (state.view === "week") return Cal.date.weekRangeTitle(state.currentDate);
    if (state.view === "agenda") return "Lịch trình · " + Cal.date.monthTitle(state.currentDate);
    return Cal.date.dayTitle(state.currentDate);
  }

  function searchEvents(query) {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const now = new Date();
    const startISO = Cal.date.toISODate(Cal.date.addDays(now, -90));
    const endISO = Cal.date.toISODate(Cal.date.addDays(now, 365));
    const expanded = Cal.store.eventsInRange(startISO, endISO);
    const seen = {};
    const out = [];
    expanded.forEach(function (ev) {
      if ((ev.title && ev.title.toLowerCase().indexOf(q) !== -1) ||
          (ev.description && ev.description.toLowerCase().indexOf(q) !== -1)) {
        const key = (ev.masterId || ev.id) + "|" + ev.date;
        if (!seen[key]) { seen[key] = true; out.push(ev); }
      }
    });
    Cal.store.allEvents().forEach(function (ev) {
      if ((ev.title && ev.title.toLowerCase().indexOf(q) !== -1) ||
          (ev.description && ev.description.toLowerCase().indexOf(q) !== -1)) {
        const key = ev.id + "|" + ev.date;
        if (!seen[key]) { seen[key] = true; out.push(ev); }
      }
    });
    out.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      return (a.start || "").localeCompare(b.start || "");
    });
    return out;
  }

  function renderAll() {
    const container = document.getElementById("view-container");
    const keepScroll = !state.searchQuery && (state.view === "week" || state.view === "day");
    const bodyOld = document.querySelector(".tg-body");
    const savedScrollTop = keepScroll && bodyOld ? bodyOld.scrollTop : null;
    if (state.searchQuery && state.searchQuery.trim()) {
      Cal.views.renderSearchResults(container, state.searchQuery.trim(), searchEvents(state.searchQuery));
    } else {
      let rangeStartISO, rangeEndISO;
      if (state.view === "month") {
        const year = state.currentDate.getFullYear();
        const month = state.currentDate.getMonth();
        const first = new Date(year, month, 1);
        const start = Cal.date.startOfWeek(first);
        rangeStartISO = Cal.date.toISODate(start);
        rangeEndISO = Cal.date.toISODate(Cal.date.addDays(start, 41));
      } else if (state.view === "week") {
        const start = Cal.date.startOfWeek(state.currentDate);
        rangeStartISO = Cal.date.toISODate(start);
        rangeEndISO = Cal.date.toISODate(Cal.date.addDays(start, 6));
      } else if (state.view === "agenda") {
        rangeStartISO = Cal.date.toISODate(state.currentDate);
        rangeEndISO = Cal.date.toISODate(Cal.date.addDays(state.currentDate, 60));
      } else {
        rangeStartISO = Cal.date.toISODate(state.currentDate);
        rangeEndISO = rangeStartISO;
      }
      const events = Cal.store.eventsInRange(rangeStartISO, rangeEndISO);

      if (state.view === "month") Cal.views.renderMonth(container, state, events);
      else if (state.view === "week") Cal.views.renderWeek(container, state, events);
      else if (state.view === "agenda") Cal.views.renderAgenda(container, state, events);
      else Cal.views.renderDay(container, state, events);
    }

    const mini = document.getElementById("mini-cal");
    const miniFirst = new Date(state.currentDate.getFullYear(), state.currentDate.getMonth(), 1);
    const miniStart = Cal.date.startOfWeek(miniFirst);
    const miniStartISO = Cal.date.toISODate(miniStart);
    const miniEndISO = Cal.date.toISODate(Cal.date.addDays(miniStart, 41));
    Cal.views.renderMiniCal(mini, state, Cal.store.eventsInRange(miniStartISO, miniEndISO));

    // sidebar collapsed
    const sidebar = document.getElementById("sidebar");
    if (state.sidebarCollapsed) sidebar.classList.add("collapsed"); else sidebar.classList.remove("collapsed");

    // category checkboxes
    const cbContainer = document.getElementById("category-filters");
    cbContainer.innerHTML = "";
    const allCats = (typeof Cal.store.getCategories === "function") ? Cal.store.getCategories() : Cal.store.CATEGORIES;
    const allEvs = Cal.store.allEvents();
    allCats.forEach(function (c) {
      const count = allEvs.filter(function (e) { return e.categoryId === c.id; }).length;
      const wrap = document.createElement("label");
      wrap.className = "cat-filter";
      if (state.hiddenCategories.indexOf(c.id) !== -1) wrap.classList.add("dimmed");
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = state.hiddenCategories.indexOf(c.id) === -1;
      cb.dataset.cat = c.id;
      cb.className = "sr-only";
      cb.addEventListener("change", function () {
        if (cb.checked) state.hiddenCategories = state.hiddenCategories.filter(function (x) { return x !== c.id; });
        else if (state.hiddenCategories.indexOf(c.id) === -1) state.hiddenCategories.push(c.id);
        saveSettings();
      });
      const dot = document.createElement("span");
      dot.className = "cat-dot";
      if (state.hiddenCategories.indexOf(c.id) !== -1) dot.classList.add("hollow");
      dot.style.setProperty("--cat", c.color);
      const name = document.createElement("span");
      name.className = "cat-name";
      name.textContent = c.name;
      const cnt = document.createElement("span");
      cnt.className = "cat-count";
      cnt.textContent = count;
      wrap.appendChild(cb); wrap.appendChild(dot); wrap.appendChild(name); wrap.appendChild(cnt);
      if (c.custom && !Cal.store.isReadOnly()) {
        const del = document.createElement("button");
        del.type = "button";
        del.className = "cat-del-btn";
        del.textContent = "×";
        del.title = "Xóa danh mục " + c.name;
        del.setAttribute("aria-label", "Xóa danh mục " + c.name);
        del.addEventListener("click", function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          Cal.store.deleteCategory(c.id);
          if (Cal.toast) Cal.toast.show("Đã xóa danh mục “" + c.name + "”", { type: "info" });
        });
        wrap.appendChild(del);
      }
      cbContainer.appendChild(wrap);
    });

    document.getElementById("period-title").textContent = titleForView();
    const sl = document.getElementById("status-left");
    const sr = document.getElementById("status-right");
    if (sl) sl.textContent = "đang xem: " + titleForView();
    if (sr) {
      if (Cal.store.isReadOnly()) {
        sr.textContent = "🔒 chỉ đọc (dữ liệu từ phiên bản mới hơn)";
        sr.style.color = "";
      } else if (Cal.store.saveError()) {
        sr.textContent = "⚠ chưa lưu được (bộ nhớ đầy hoặc chế độ riêng tư)";
        sr.style.color = "#ff6b6b";
      } else {
        sr.textContent = "đã lưu: " + Cal.store.allEvents().length + " sự kiện";
        sr.style.color = "";
      }
    }

    const btnNew = document.getElementById("btn-new-event");
    if (btnNew) {
      btnNew.disabled = Cal.store.isReadOnly();
      btnNew.setAttribute("aria-disabled", String(Cal.store.isReadOnly()));
    }

    // Update header aria attributes (hàm được gán trong init)
    if (updateHeaderAria) updateHeaderAria();

    // Announce view change via aria-live region
    const liveRegion = document.getElementById("aria-live-announcer");
    if (liveRegion) {
      liveRegion.textContent = "Đang xem " + titleForView();
    }

    // giữ vị trí cuộn của .tg-body qua mỗi lần render (Tuần/Ngày)
    if (keepScroll) {
      const bodyNew = document.querySelector(".tg-body");
      if (bodyNew) bodyNew.scrollTop = savedScrollTop !== null ? savedScrollTop : 0;
    }
  }

  function monthStepDate(from, delta) {
    const target = Cal.date.addMonths(from, delta);
    const now = new Date();
    if (target.getFullYear() === now.getFullYear() && target.getMonth() === now.getMonth()) return now;
    return new Date(target.getFullYear(), target.getMonth(), 1);
  }

  function stepView(delta) {
    if (state.view === "month") state.currentDate = monthStepDate(state.currentDate, delta);
    else if (state.view === "week") state.currentDate = Cal.date.addDays(state.currentDate, delta * 7);
    else if (state.view === "agenda") state.currentDate = Cal.date.addDays(state.currentDate, delta * 14);
    else state.currentDate = Cal.date.addDays(state.currentDate, delta);
    renderAll();
  }

  function init() {
    syncFromStore();
    state.currentDate = new Date();
    setActiveViewButton();

    const sidebarEl = document.getElementById("sidebar");
    const backdropEl = document.getElementById("sidebar-backdrop");
    const narrowMedia = window.matchMedia("(max-width: 768px)");

    function closeSidebarDrawer() {
      sidebarEl.classList.remove("open");
      backdropEl.classList.remove("open");
      if (updateHeaderAria) updateHeaderAria();
    }

    backdropEl.addEventListener("click", closeSidebarDrawer);
    narrowMedia.addEventListener("change", function () {
      if (!narrowMedia.matches) closeSidebarDrawer();
    });

    // header buttons
    document.getElementById("btn-today").addEventListener("click", function () {
      state.currentDate = new Date();
      renderAll();
    });
    document.getElementById("btn-prev").addEventListener("click", function () { stepView(-1); });
    document.getElementById("btn-next").addEventListener("click", function () { stepView(1); });
    document.getElementById("btn-new-event").addEventListener("click", function () {
      Cal.modal.openNew({ date: Cal.date.toISODate(state.currentDate), start: "09:00", end: "10:00" });
    });

    // Set initial aria attributes for header buttons
    const btnSidebar = document.getElementById("btn-sidebar");
    btnSidebar.setAttribute("aria-label", "Thu gọn thanh bên");
    btnSidebar.setAttribute("aria-expanded", "false");
    const btnPrev = document.getElementById("btn-prev");
    const btnNext = document.getElementById("btn-next");
    const viewSwitchButtons = document.querySelectorAll(".view-switch button");

    updateHeaderAria = function () {
      // Update prev/next aria-label based on current view
      const viewLabels = {
        month: { prev: "Tháng trước", next: "Tháng sau" },
        week: { prev: "Tuần trước", next: "Tuần sau" },
        day: { prev: "Ngày trước", next: "Ngày sau" },
        agenda: { prev: "14 ngày trước", next: "14 ngày sau" }
      };
      const labels = viewLabels[state.view] || viewLabels.month;
      btnPrev.setAttribute("aria-label", labels.prev);
      btnNext.setAttribute("aria-label", labels.next);
      // Update view switch buttons aria-pressed
      viewSwitchButtons.forEach(function (b) {
        b.setAttribute("aria-pressed", b.dataset.view === state.view ? "true" : "false");
      });
      // Update sidebar toggle aria-expanded (true = thanh bên đang mở)
      const isExpanded = narrowMedia.matches ? sidebarEl.classList.contains("open") : !state.sidebarCollapsed;
      btnSidebar.setAttribute("aria-expanded", isExpanded ? "true" : "false");
      btnSidebar.setAttribute("aria-label", isExpanded ? "Thu gọn thanh bên" : "Mở thanh bên");
      btnSidebar.title = isExpanded ? "Thu gọn thanh bên" : "Mở thanh bên";
    };
    updateHeaderAria();

    document.querySelectorAll(".view-switch button").forEach(function (b) {
      b.addEventListener("click", function () {
        const prevView = state.view;
        state.view = b.dataset.view;
        saveSettings();
        if (prevView !== state.view && (state.view === "week" || state.view === "day")) scrollTo8();
      });
    });

    document.getElementById("btn-sidebar").addEventListener("click", function () {
      if (narrowMedia.matches) {
        // ngăn kéo màn hình hẹp: chỉ toggle class tạm trong DOM, KHÔNG lưu settings.sidebarCollapsed
        sidebarEl.classList.toggle("open");
        backdropEl.classList.toggle("open");
        if (updateHeaderAria) updateHeaderAria();
      } else {
        state.sidebarCollapsed = !state.sidebarCollapsed;
        saveSettings();
      }
    });

    // export/import
    document.getElementById("btn-export").addEventListener("click", exportData);
    document.getElementById("btn-import").addEventListener("change", importData);

    // Search input
    const searchInput = document.getElementById("search-input");
    if (searchInput) {
      searchInput.addEventListener("input", function () {
        state.searchQuery = searchInput.value;
        renderAll();
      });
      searchInput.addEventListener("keydown", function (e) {
        if (e.key === "Escape") {
          searchInput.value = "";
          state.searchQuery = "";
          searchInput.blur();
          renderAll();
        }
      });
    }

    // Theme toggle (Light / Dark)
    const btnTheme = document.getElementById("btn-theme");
    if (btnTheme) {
      btnTheme.addEventListener("click", function () {
        state.theme = state.theme === "light" ? "dark" : "light";
        applyTheme();
        saveSettings();
      });
    }

    // Keyboard shortcuts modal
    const btnShortcuts = document.getElementById("btn-shortcuts");
    if (btnShortcuts) {
      btnShortcuts.addEventListener("click", function () {
        if (Cal.modal && Cal.modal.openShortcuts) Cal.modal.openShortcuts();
      });
    }

    // Add custom category button
    const btnAddCat = document.getElementById("btn-add-category");
    if (btnAddCat) {
      btnAddCat.addEventListener("click", function () {
        if (Cal.store.isReadOnly()) return;
        if (Cal.modal && Cal.modal.openAddCategory) Cal.modal.openAddCategory();
      });
    }

    // Global keyboard shortcuts (T, M, W, D, A, ArrowLeft/K, ArrowRight/J, C, /, ?)
    document.addEventListener("keydown", function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (e.target && e.target.isContentEditable)) return;
      const modalRoot = document.getElementById("modal-root");
      if (modalRoot && !modalRoot.classList.contains("hidden")) return;
      const key = e.key;
      const lower = key.toLowerCase();
      if (lower === "t") {
        e.preventDefault();
        state.currentDate = new Date();
        renderAll();
      } else if (lower === "m" || lower === "w" || lower === "d" || lower === "a") {
        e.preventDefault();
        const map = { m: "month", w: "week", d: "day", a: "agenda" };
        const prev = state.view;
        state.view = map[lower];
        saveSettings();
        if (prev !== state.view && (state.view === "week" || state.view === "day")) scrollTo8();
      } else if (key === "ArrowLeft" || lower === "k") {
        e.preventDefault();
        stepView(-1);
      } else if (key === "ArrowRight" || lower === "j") {
        e.preventDefault();
        stepView(1);
      } else if (lower === "c") {
        if (Cal.store.isReadOnly()) return;
        e.preventDefault();
        Cal.modal.openNew({ date: Cal.date.toISODate(state.currentDate), start: "09:00", end: "10:00" });
      } else if (key === "/") {
        if (searchInput) {
          e.preventDefault();
          searchInput.focus();
          searchInput.select();
        }
      } else if (key === "?") {
        e.preventDefault();
        if (Cal.modal && Cal.modal.openShortcuts) Cal.modal.openShortcuts();
      }
    });

    // view container clicks (delegation)
    const vc = document.getElementById("view-container");
    vc.addEventListener("click", function (e) {
      const evEl = e.target.closest("[data-event-id]");
      if (evEl) { Cal.modal.openView(evEl.dataset.eventId, evEl.dataset.occDate); return; }
      const more = e.target.closest(".month-more");
      if (more) {
        state.currentDate = Cal.date.parseISODate(more.dataset.iso);
        state.view = "day";
        saveSettings();
        scrollTo8();
        return;
      }
      const cell = e.target.closest(".month-cell");
      if (cell && state.view === "month") {
        if (Cal.store.isReadOnly()) return;
        const iso = cell.dataset.iso;
        Cal.modal.openNew({ date: iso, start: "09:00", end: "10:00" });
        return;
      }
    });

    // view container keydown (delegation) for keyboard accessibility
    vc.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " ") return;
      const evEl = e.target.closest("[data-event-id]");
      if (evEl) {
        e.preventDefault();
        e.stopPropagation();
        Cal.modal.openView(evEl.dataset.eventId, evEl.dataset.occDate);
        return;
      }
      const more = e.target.closest(".month-more");
      if (more) {
        e.preventDefault();
        e.stopPropagation();
        state.currentDate = Cal.date.parseISODate(more.dataset.iso);
        state.view = "day";
        saveSettings();
        scrollTo8();
        return;
      }
      if (state.view === "month") {
        const cell = e.target.closest(".month-cell");
        if (cell && e.target === cell) {
          if (Cal.store.isReadOnly()) return;
          e.preventDefault();
          const iso = cell.dataset.iso;
          Cal.modal.openNew({ date: iso, start: "09:00", end: "10:00" });
          return;
        }
      }
    });

    // mini cal clicks
    const mini = document.getElementById("mini-cal");
    mini.addEventListener("click", function (e) {
      const btn = e.target.closest("button[data-act]");
      if (btn) {
        if (btn.dataset.act === "prev") state.currentDate = monthStepDate(state.currentDate, -1);
        else state.currentDate = monthStepDate(state.currentDate, 1);
        renderAll();
        return;
      }
      const day = e.target.closest(".mini-day");
      if (day) {
        state.currentDate = Cal.date.parseISODate(day.dataset.iso);
        renderAll();
        if (narrowMedia.matches) closeSidebarDrawer();
      }
    });

    window.addEventListener("storage", function (e) {
      if (e.key === "calendar.v1") {
        Cal.store.reload();
      }
    });

    Cal.store.subscribe(function () { syncFromStore(); setActiveViewButton(); renderAll(); });

    Cal.interactions.init();
    if (Cal.aiUI) {
      Cal.aiUI.init({
        onNavigate: function (iso) {
          const d = Cal.date.parseISODate(iso);
          if (d) { state.currentDate = d; renderAll(); }
        }
      });
    }

    if (Cal.syncUI) Cal.syncUI.init(); // đồng bộ đám mây (tùy chọn): lỗi/thiếu module không ảnh hưởng app

    const bannerMsg = Cal.store.getBanner();
    if (bannerMsg !== null) {
      Cal.toast.show(bannerMsg, { type: "error", timeout: 0 });
    }

    renderAll();
    scrollTo8();
    // current time line update (60s): chỉ di chuyển .tg-nowline, không render lại toàn bộ.
    // qua nửa đêm thì renderAll 1 lần để cập nhật "hôm nay" ở mọi view.
    let lastDayIso = Cal.date.toISODate(new Date());
    setInterval(function () {
      const now = new Date();
      const nowIso = Cal.date.toISODate(now);
      const mins = now.getHours() * 60 + now.getMinutes();
      if (state.view === "week" || state.view === "day") {
        const line = document.querySelector(".tg-nowline");
        if (line) {
          line.style.top = (mins / 60 * Cal.views.HOUR_HEIGHT) + "px";
          const lbl = line.querySelector(".tg-nowline-label");
          if (lbl) lbl.textContent = Cal.date.minutesToHHmm(mins);
        }
      }
      if (nowIso !== lastDayIso) {
        lastDayIso = nowIso;
        renderAll();
      }
    }, 60000);
  }

  function scrollTo8() {
    setTimeout(function () {
      const body = document.querySelector(".tg-body");
      if (body) body.scrollTop = 8 * Cal.views.HOUR_HEIGHT - 40;
    }, 0);
  }

  function exportData() {
    const json = Cal.store.exportJSON();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const iso = Cal.date.toISODate(new Date());
    a.href = url;
    a.download = "calendar-backup-" + iso + ".json";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    const n = Cal.store.allEvents().length;
    if (Cal.toast) Cal.toast.show("Đã xuất " + n + " sự kiện", { type: "success" });
  }

  function importData(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { if (Cal.toast) Cal.toast.show("File quá lớn (tối đa 5MB)", { type: "error" }); e.target.value = ""; return; }
    const reader = new FileReader();
    reader.onerror = function () { if (Cal.toast) Cal.toast.show("Không đọc được file", { type: "error" }); e.target.value = ""; };
    reader.onload = function () {
      let data;
      try { data = JSON.parse(reader.result); } catch (err) { if (Cal.toast) Cal.toast.show("File không hợp lệ", { type: "error" }); e.target.value = ""; return; }
      const records = Array.isArray(data) ? data : (data && Array.isArray(data.events) ? data.events : null);
      if (!records) { if (Cal.toast) Cal.toast.show("Không tìm thấy danh sách sự kiện", { type: "error" }); e.target.value = ""; return; }
      // Ước lượng dung lượng cần lưu (UTF-16: 2 bytes/ký tự), từ chối sớm nếu vượt ~4.5MB
      const estimatedBytes = JSON.stringify(records).length * 2;
      if (estimatedBytes > 4.5 * 1024 * 1024) {
        if (Cal.toast) Cal.toast.show("Dữ liệu nhập quá lớn (dự kiến trên 4.5MB). Vui lòng chia thành các file nhỏ hơn.", { type: "error" });
        e.target.value = "";
        return;
      }
      // compute stats
      const seen = {};
      let valid = 0, invalid = 0, dup = 0;
      records.forEach(function (r) {
        const copy = Object.assign({}, r);
        if (typeof copy.title === "string" && copy.title.length > 120) {
          copy.title = copy.title.slice(0, 120);
        }
        if (typeof copy.description === "string" && copy.description.length > 2000) {
          copy.description = copy.description.slice(0, 2000);
        }
        if (typeof copy.description !== "string") copy.description = "";
        if (typeof copy.createdAt !== "number") copy.createdAt = Date.now();
        if (typeof copy.updatedAt !== "number") copy.updatedAt = Date.now();
        if (!Cal.store.validateEvent(copy)) { invalid++; return; }
        if (seen[copy.id]) dup++;
        seen[copy.id] = true;
        valid++;
      });
      Cal.modal.openImport({
        fileName: file.name,
        total: records.length,
        valid: valid,
        invalid: invalid,
        duplicates: dup,
        existingCount: Cal.store.allEvents().length,
        onMerge: function () {
          const res = Cal.store.importEvents(records, "merge");
          if (res.saved === false) {
            if (Cal.toast) Cal.toast.show("Không lưu được: bộ nhớ trình duyệt đã đầy. Dữ liệu cũ vẫn được giữ.", { type: "error" });
          } else {
            if (Cal.toast) Cal.toast.show("Đã nhập: " + res.added + " thêm, " + res.updated + " cập nhật, bỏ qua " + res.skipped, { type: "success" });
          }
          e.target.value = "";
        },
        onReplace: function () {
          const backup = Cal.store.allEvents().slice();
          const res = Cal.store.importEvents(records, "replace");
          if (res.saved === false) {
            if (Cal.toast) Cal.toast.show("Không lưu được: bộ nhớ trình duyệt đã đầy. Dữ liệu cũ vẫn được giữ.", { type: "error" });
          } else {
            if (Cal.toast) {
              const toast = Cal.toast.show("Đã thay thế " + res.added + " sự kiện", { type: "success", actionLabel: "Hoàn tác", onAction: function () {
                // restore
                Cal.store.importEvents(backup, "replace");
              }, timeout: 15000 });
            }
          }
          e.target.value = "";
        },
        onCancel: function () { e.target.value = ""; }
      });
    };
    reader.readAsText(file);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
