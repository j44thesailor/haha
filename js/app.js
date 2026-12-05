(function () {
  "use strict";
  const Cal = (window.Cal = window.Cal || {});

  const state = {
    currentDate: new Date(),
    view: "month", // month|week|day
    hiddenCategories: [],
    sidebarCollapsed: false
  };

  function syncFromStore() {
    const s = Cal.store.getSettings();
    state.hiddenCategories = s.hiddenCategories.slice();
    state.sidebarCollapsed = s.sidebarCollapsed;
  }

  function saveSettings() {
    Cal.store.setHiddenCategories(state.hiddenCategories);
    Cal.store.setSidebarCollapsed(state.sidebarCollapsed);
  }

  function titleForView() {
    if (state.view === "month") return Cal.date.monthTitle(state.currentDate);
    if (state.view === "week") return Cal.date.weekRangeTitle(state.currentDate);
    return Cal.date.dayTitle(state.currentDate);
  }

  function renderAll() {
    const container = document.getElementById("view-container");
    const events = Cal.store.allEvents();
    const keepScroll = state.view === "week" || state.view === "day";
    const bodyOld = document.querySelector(".tg-body");
    const savedScrollTop = keepScroll && bodyOld ? bodyOld.scrollTop : null;

    if (state.view === "month") Cal.views.renderMonth(container, state, events);
    else if (state.view === "week") Cal.views.renderWeek(container, state, events);
    else Cal.views.renderDay(container, state, events);

    const mini = document.getElementById("mini-cal");
    Cal.views.renderMiniCal(mini, state, events);

    // sidebar collapsed
    const sidebar = document.getElementById("sidebar");
    if (state.sidebarCollapsed) sidebar.classList.add("collapsed"); else sidebar.classList.remove("collapsed");

    // category checkboxes
    const cbContainer = document.getElementById("category-filters");
    cbContainer.innerHTML = "";
    Cal.store.CATEGORIES.forEach(function (c) {
      const count = Cal.store.allEvents().filter(function (e) { return e.categoryId === c.id; }).length;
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
        renderAll();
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
      cbContainer.appendChild(wrap);
    });

    document.getElementById("period-title").textContent = titleForView();
    const sl = document.getElementById("status-left");
    const sr = document.getElementById("status-right");
    if (sl) sl.textContent = "đang xem: " + titleForView();
    if (sr) sr.textContent = "đã lưu: " + Cal.store.allEvents().length + " sự kiện";

    // giữ vị trí cuộn của .tg-body qua mỗi lần render (Tuần/Ngày)
    if (keepScroll) {
      const bodyNew = document.querySelector(".tg-body");
      if (bodyNew) bodyNew.scrollTop = savedScrollTop !== null ? savedScrollTop : 0;
    }
  }

  function stepView(delta) {
    if (state.view === "month") state.currentDate = Cal.date.addMonths(state.currentDate, delta);
    else if (state.view === "week") state.currentDate = Cal.date.addDays(state.currentDate, delta * 7);
    else state.currentDate = Cal.date.addDays(state.currentDate, delta);
    renderAll();
  }

  function init() {
    syncFromStore();
    state.currentDate = new Date();

    // header buttons
    document.getElementById("btn-today").addEventListener("click", function () {
      state.currentDate = new Date();
      renderAll();
    });
    document.getElementById("btn-prev").addEventListener("click", function () { stepView(-1); });
    document.getElementById("btn-next").addEventListener("click", function () { stepView(1); });

    document.querySelectorAll(".view-switch button").forEach(function (b) {
      b.addEventListener("click", function () {
        const prevView = state.view;
        state.view = b.dataset.view;
        document.querySelectorAll(".view-switch button").forEach(function (x) { x.classList.toggle("active", x === b); });
        renderAll();
        if (prevView !== state.view && (state.view === "week" || state.view === "day")) scrollTo8();
      });
    });

    document.getElementById("btn-sidebar").addEventListener("click", function () {
      state.sidebarCollapsed = !state.sidebarCollapsed;
      saveSettings();
      renderAll();
    });

    // export/import
    document.getElementById("btn-export").addEventListener("click", exportData);
    document.getElementById("btn-import").addEventListener("change", importData);

    // view container clicks (delegation)
    const vc = document.getElementById("view-container");
    vc.addEventListener("click", function (e) {
      const evEl = e.target.closest("[data-event-id]");
      if (evEl) { Cal.modal.openView(evEl.dataset.eventId); return; }
      const more = e.target.closest(".month-more");
      if (more) {
        state.currentDate = Cal.date.parseISODate(more.dataset.iso);
        state.view = "day";
        document.querySelectorAll(".view-switch button").forEach(function (x) { x.classList.toggle("active", x.dataset.view === "day"); });
        renderAll();
        return;
      }
      const cell = e.target.closest(".month-cell");
      if (cell && state.view === "month") {
        const iso = cell.dataset.iso;
        Cal.modal.openNew({ date: iso, start: "09:00", end: "10:00" });
        return;
      }
    });

    // mini cal clicks
    const mini = document.getElementById("mini-cal");
    mini.addEventListener("click", function (e) {
      const btn = e.target.closest("button[data-act]");
      if (btn) {
        if (btn.dataset.act === "prev") state.currentDate = Cal.date.addMonths(state.currentDate, -1);
        else state.currentDate = Cal.date.addMonths(state.currentDate, 1);
        renderAll();
        return;
      }
      const day = e.target.closest(".mini-day");
      if (day) {
        state.currentDate = Cal.date.parseISODate(day.dataset.iso);
        renderAll();
      }
    });

    Cal.store.subscribe(function () { renderAll(); });

    Cal.interactions.init();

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
  }

  function importData(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      let data;
      try { data = JSON.parse(reader.result); } catch (err) { alert("File không hợp lệ"); e.target.value = ""; return; }
      const records = Array.isArray(data) ? data : (data && Array.isArray(data.events) ? data.events : null);
      if (!records) { alert("Không tìm thấy danh sách sự kiện"); e.target.value = ""; return; }
      const choice = confirm("Gộp (OK) hay Thay thế (Cancel)?");
      const mode = choice ? "merge" : "replace";
      const res = Cal.store.importEvents(records, mode);
      alert("Đã nhập: " + res.added + " sự kiện, bỏ qua " + res.skipped);
      e.target.value = "";
    };
    reader.readAsText(file);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
