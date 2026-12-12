(function () {
  "use strict";
  const Cal = (window.Cal = window.Cal || {});

  const HOUR_HEIGHT = 48;

  function getCats() {
    return (Cal.store && typeof Cal.store.getCategories === "function") ? Cal.store.getCategories() : Cal.store.CATEGORIES;
  }

  function catColor(id) {
    const c = getCats().find(function (x) { return x.id === id; });
    return c ? c.color : "#999";
  }

  function catName(id) {
    const c = getCats().find(function (x) { return x.id === id; });
    return c ? c.name : id;
  }

  function formatDateVN(d) {
    return new Intl.DateTimeFormat("vi-VN", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(d);
  }

  function eventAriaLabel(ev, occDate) {
    const date = occDate || ev.date;
    const d = Cal.date.parseISODate(date);
    const label = ev.title + ", " + ev.start + " đến " + ev.end + ", " + formatDateVN(d);
    return ev.recurrence ? label + ", lặp lại" : label;
  }

  function renderMiniCal(container, state, events) {
    container.innerHTML = "";
    const now = new Date();
    const year = state.currentDate.getFullYear();
    const month = state.currentDate.getMonth();
    const first = new Date(year, month, 1);
    const start = Cal.date.startOfWeek(first);
    const hidden = state.hiddenCategories || [];
    const withEvents = {};
    (events || []).forEach(function (e) {
      if (hidden.indexOf(e.categoryId) === -1) withEvents[e.date] = true;
    });
    const wrap = document.createElement("div");
    wrap.className = "mini-cal";
    const head = document.createElement("div");
    head.className = "mini-cal-head";
    const prev = document.createElement("button"); prev.textContent = "‹"; prev.dataset.act = "prev"; prev.setAttribute("aria-label", "Tháng trước");
    const next = document.createElement("button"); next.textContent = "›"; next.dataset.act = "next"; next.setAttribute("aria-label", "Tháng sau");
    const t = document.createElement("span"); t.textContent = new Intl.DateTimeFormat("vi-VN", { month: "long", year: "numeric" }).format(state.currentDate);
    head.appendChild(prev); head.appendChild(t); head.appendChild(next);
    wrap.appendChild(head);

    const grid = document.createElement("div");
    grid.className = "mini-grid";
    const weekdays = ["T2","T3","T4","T5","T6","T7","CN"];
    weekdays.forEach(function (w) {
      const h = document.createElement("div"); h.className = "mini-wd"; h.textContent = w; grid.appendChild(h);
    });
    for (let i = 0; i < 42; i++) {
      const d = Cal.date.addDays(start, i);
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "mini-day";
      if (d.getMonth() !== month) cell.classList.add("other");
      if (Cal.date.isSameDay(d, now)) {
        cell.classList.add("today");
        cell.setAttribute("aria-current", "date");
      }
      if (Cal.date.isSameDay(d, state.currentDate)) cell.classList.add("selected");
      cell.textContent = d.getDate();
      cell.dataset.iso = Cal.date.toISODate(d);
      cell.setAttribute("aria-label", formatDateVN(d));
      if (withEvents[cell.dataset.iso]) {
        const dot = document.createElement("span");
        dot.className = "mini-dot";
        cell.appendChild(dot);
      }
      grid.appendChild(cell);
    }
    wrap.appendChild(grid);
    container.appendChild(wrap);
  }

  function groupEventsByDate(events) {
    const map = Object.create(null);
    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      if (!map[e.date]) map[e.date] = [];
      map[e.date].push(e);
    }
    return map;
  }

  function renderEmptyHint(container, state, visibleEvents) {
    if (visibleEvents.length > 0) return;
    const allHidden = (state.hiddenCategories || []).length >= getCats().length;
    const hint = document.createElement("div");
    hint.className = "empty-state-bar";
    hint.setAttribute("role", "status");
    hint.textContent = allHidden
      ? "Đang ẩn tất cả danh mục — bấm vào danh mục ở thanh bên để hiện lại lịch."
      : "Chưa có sự kiện nào trong khoảng này — bấm “+ Tạo sự kiện” hoặc nhắn cho trợ lý AI bên dưới.";
    container.appendChild(hint);
  }

  function renderMonth(container, state, events) {
    container.innerHTML = "";
    const year = state.currentDate.getFullYear();
    const month = state.currentDate.getMonth();
    const first = new Date(year, month, 1);
    const start = Cal.date.startOfWeek(first);
    const hidden = state.hiddenCategories || [];
    const visibleEvents = events.filter(function (e) { return hidden.indexOf(e.categoryId) === -1; });
    const byDate = groupEventsByDate(visibleEvents);
    const today = new Date();
    const grid = document.createElement("div");
    grid.className = "month-grid";
    const weekdays = [
      { full: "Thứ 2", short: "T2", weekend: false },
      { full: "Thứ 3", short: "T3", weekend: false },
      { full: "Thứ 4", short: "T4", weekend: false },
      { full: "Thứ 5", short: "T5", weekend: false },
      { full: "Thứ 6", short: "T6", weekend: false },
      { full: "Thứ 7", short: "T7", weekend: true },
      { full: "Chủ nhật", short: "CN", weekend: true }
    ];
    weekdays.forEach(function (w) {
      const h = document.createElement("div");
      h.className = "month-wd" + (w.weekend ? " weekend" : "");
      const fullSpan = document.createElement("span");
      fullSpan.className = "month-wd-full";
      fullSpan.textContent = w.full;
      const shortSpan = document.createElement("span");
      shortSpan.className = "month-wd-short";
      shortSpan.textContent = w.short;
      h.appendChild(fullSpan);
      h.appendChild(shortSpan);
      grid.appendChild(h);
    });
    for (let i = 0; i < 42; i++) {
      const d = Cal.date.addDays(start, i);
      const cell = document.createElement("div");
      cell.className = "month-cell";
      if (d.getMonth() !== month) cell.classList.add("other-month");
      if (d.getDay() === 0 || d.getDay() === 6) cell.classList.add("weekend");
      if (Cal.date.isSameDay(d, today)) cell.classList.add("today");
      const num = document.createElement("div");
      num.className = "month-daynum";
      num.textContent = d.getDate();
      cell.appendChild(num);
      const iso = Cal.date.toISODate(d);
      const dayEvents = byDate[iso] || [];
      const list = document.createElement("div");
      list.className = "month-events";
      const max = 3;
      dayEvents.slice(0, max).forEach(function (e) {
        const ev = document.createElement("div");
        ev.className = "month-event" + (e.allDay ? " month-event-allday" : "");
        const col = catColor(e.categoryId);
        ev.style.background = e.allDay ? (col + "40") : (col + "24");
        ev.style.borderLeftColor = col;
        if (!e.allDay) {
          const timeSpan = document.createElement("span");
          timeSpan.className = "month-event-time";
          timeSpan.textContent = e.start;
          ev.appendChild(timeSpan);
        }
        const titleSpan = document.createElement("span");
        titleSpan.className = "month-event-title";
        titleSpan.textContent = (e.recurrence ? "↻ " : "") + e.title;
        ev.appendChild(titleSpan);
        ev.setAttribute("role", "button");
        ev.setAttribute("tabindex", "0");
        ev.setAttribute("aria-label", eventAriaLabel(e, e.isOccurrence === true ? e.date : null));
        ev.dataset.eventId = e.masterId || e.id;
        ev.dataset.date = e.date;
        if (e.isOccurrence === true) ev.dataset.occDate = e.date;
        if (!(Cal.store && typeof Cal.store.isReadOnly === "function" && Cal.store.isReadOnly())) {
          ev.setAttribute("draggable", "true");
        }
        list.appendChild(ev);
      });
      if (dayEvents.length > max) {
        const more = document.createElement("div");
        more.className = "month-more";
        more.textContent = "+" + (dayEvents.length - max) + " khác";
        more.setAttribute("role", "button");
        more.setAttribute("tabindex", "0");
        more.setAttribute("aria-label", "Xem thêm " + (dayEvents.length - max) + " sự kiện ngày " + formatDateVN(d));
        more.dataset.iso = iso;
        list.appendChild(more);
      }
      cell.appendChild(list);
      cell.setAttribute("tabindex", "0");
      cell.setAttribute("aria-label", formatDateVN(d) + (dayEvents.length ? ", " + dayEvents.length + " sự kiện" : ""));
      cell.dataset.iso = iso;
      grid.appendChild(cell);
    }
    renderEmptyHint(container, state, visibleEvents);
    container.appendChild(grid);
  }

  function layoutOverlaps(items) {
    // items: array {ev, startMin, endMin}
    // returns { itemCol: Map<item, colIndex>, itemTotalCols: Map<item, totalCols> }
    if (items.length === 0) return { itemCol: new Map(), itemTotalCols: new Map() };

    // Build overlap graph
    const n = items.length;
    const adj = Array.from({ length: n }, () => []);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const a = items[i], b = items[j];
        if (a.startMin < b.endMin && b.startMin < a.endMin) {
          adj[i].push(j);
          adj[j].push(i);
        }
      }
    }

    // Find connected components (clusters of transitively overlapping events)
    const visited = new Array(n).fill(false);
    const clusters = [];
    for (let i = 0; i < n; i++) {
      if (!visited[i]) {
        const cluster = [];
        const stack = [i];
        visited[i] = true;
        while (stack.length) {
          const u = stack.pop();
          cluster.push(u);
          for (const v of adj[u]) {
            if (!visited[v]) {
              visited[v] = true;
              stack.push(v);
            }
          }
        }
        clusters.push(cluster);
      }
    }

    // Layout each cluster independently
    const itemCol = new Map();
    const itemTotalCols = new Map();

    clusters.forEach(function (clusterIndices) {
      const clusterItems = clusterIndices.map(function (idx) { return items[idx]; });
      // Sort by start time
      clusterItems.sort(function (a, b) { return a.startMin - b.startMin || a.endMin - b.endMin; });

      // Greedy column packing within cluster
      const columns = [];
      clusterItems.forEach(function (it) {
        let placed = false;
        for (let c = 0; c < columns.length; c++) {
          const col = columns[c];
          const last = col[col.length - 1];
          if (!last || last.endMin <= it.startMin) {
            col.push(it);
            itemCol.set(it, c);
            placed = true;
            break;
          }
        }
        if (!placed) {
          columns.push([it]);
          itemCol.set(it, columns.length - 1);
        }
      });

      const totalCols = columns.length;
      clusterItems.forEach(function (it) {
        itemTotalCols.set(it, totalCols);
      });
    });

    return { itemCol: itemCol, itemTotalCols: itemTotalCols };
  }

  function renderTimeGrid(container, state, events, mode) {
    container.innerHTML = "";
    const hidden = state.hiddenCategories || [];
    const visibleEvents = events.filter(function (e) { return hidden.indexOf(e.categoryId) === -1; });
    const allDayEvents = visibleEvents.filter(function (e) { return e.allDay === true; });
    const timedEvents = visibleEvents.filter(function (e) { return e.allDay !== true; });
    const allDayByDate = groupEventsByDate(allDayEvents);
    const byDate = groupEventsByDate(timedEvents);
    const today = new Date();
    const dates = [];
    if (mode === "day") {
      dates.push(state.currentDate);
    } else {
      const s = Cal.date.startOfWeek(state.currentDate);
      for (let i = 0; i < 7; i++) dates.push(Cal.date.addDays(s, i));
    }

    const wrap = document.createElement("div");
    wrap.className = "timegrid timegrid-" + mode;
    renderEmptyHint(wrap, state, visibleEvents);

    // scrollable body
    const body = document.createElement("div");
    body.className = "tg-body";

    // header row cuộn cùng các cột, dính đầu khung nhìn theo chiều dọc
    const header = document.createElement("div");
    header.className = "tg-header";
    const corner = document.createElement("div"); corner.className = "tg-corner"; header.appendChild(corner);
    dates.forEach(function (d) {
      const h = document.createElement("div");
      h.className = "tg-dayhead";
      if (d.getDay() === 0 || d.getDay() === 6) h.classList.add("weekend");
      if (Cal.date.isSameDay(d, today)) h.classList.add("today");
      h.textContent = new Intl.DateTimeFormat("vi-VN", { weekday: "short", day: "numeric", month: "numeric" }).format(d);
      header.appendChild(h);
    });
    body.appendChild(header);

    // hàng sự kiện Cả ngày (All-day) dính ngay dưới header nếu có
    if (allDayEvents.length > 0) {
      const adRow = document.createElement("div");
      adRow.className = "tg-allday-row";
      const adCorner = document.createElement("div");
      adCorner.className = "tg-allday-corner";
      adCorner.textContent = "Cả ngày";
      adRow.appendChild(adCorner);
      dates.forEach(function (d) {
        const iso = Cal.date.toISODate(d);
        const cell = document.createElement("div");
        cell.className = "tg-allday-col";
        (allDayByDate[iso] || []).forEach(function (e) {
          const pill = document.createElement("div");
          pill.className = "tg-allday-event";
          const col = catColor(e.categoryId);
          pill.style.background = col + "38";
          pill.style.borderLeftColor = col;
          pill.textContent = (e.recurrence ? "↻ " : "") + e.title;
          pill.setAttribute("role", "button");
          pill.setAttribute("tabindex", "0");
          pill.setAttribute("aria-label", eventAriaLabel(e, e.isOccurrence === true ? e.date : null));
          pill.dataset.eventId = e.masterId || e.id;
          if (e.isOccurrence === true) pill.dataset.occDate = e.date;
          cell.appendChild(pill);
        });
        adRow.appendChild(cell);
      });
      body.appendChild(adRow);
    }

    // hàng lưới: cột giờ + các cột ngày
    const grid = document.createElement("div");
    grid.className = "tg-grid";
    const gridHeight = 24 * HOUR_HEIGHT;

    // cột giờ
    const timeCol = document.createElement("div");
    timeCol.className = "tg-timecol";
    timeCol.style.height = gridHeight + "px";
    for (let h = 0; h <= 24; h++) {
      const t = document.createElement("div");
      t.className = "tg-tick" + (h === 24 ? " tg-tick-end" : "");
      // nhãn 00:00 bắt đầu bên trong khung nhìn, 24:00 nằm gọn phía trên đáy
      t.style.top = (h === 0 ? 8 : h * HOUR_HEIGHT) + "px";
      t.textContent = String(h).padStart(2, "0") + ":00";
      timeCol.appendChild(t);
    }
    grid.appendChild(timeCol);

    // cột ngày
    dates.forEach(function (d) {
      const col = document.createElement("div");
      col.className = "tg-daycol";
      if (d.getDay() === 0 || d.getDay() === 6) col.classList.add("weekend");
      col.dataset.iso = Cal.date.toISODate(d);
      col.style.height = gridHeight + "px";
      // hour lines
      for (let h = 0; h <= 24; h++) {
        const line = document.createElement("div");
        line.className = "tg-hourline";
        line.style.top = (h * HOUR_HEIGHT) + "px";
        col.appendChild(line);
      }
      // events
      const iso = Cal.date.toISODate(d);
      const dayEvents = byDate[iso] || [];
      const items = dayEvents.map(function (e) {
        const s = Cal.date.parseTime(e.start);
        const en = Cal.date.parseTime(e.end);
        return { ev: e, startMin: s, endMin: en };
      });
      const info = layoutOverlaps(items);
        items.forEach(function (it) {
          const colIdx = info.itemCol.get(it);
          const total = info.itemTotalCols.get(it) || 1;
          const ev = document.createElement("div");
          ev.className = "tg-event";
          ev.style.background = catColor(it.ev.categoryId) + "24";
          ev.style.borderLeftColor = catColor(it.ev.categoryId);
          ev.style.top = (it.startMin / 60 * HOUR_HEIGHT) + "px";
          const hPx = (it.endMin - it.startMin) / 60 * HOUR_HEIGHT;
          ev.style.height = Math.max(20, hPx) + "px";
          ev.style.left = "calc(" + (colIdx / total * 100) + "% + 1px)";
          ev.style.width = "calc(" + (100 / total) + "% - 3px)";
          const title = document.createElement("div"); title.className = "tg-event-title"; title.textContent = (it.ev.recurrence ? "↻ " : "") + it.ev.title;
          ev.appendChild(title);
          if (hPx < 30) {
            ev.classList.add("tg-event-short");
            ev.setAttribute("title", it.ev.start + " \u2013 " + it.ev.end + " \u00b7 " + it.ev.title);
          } else {
            const time = document.createElement("div"); time.className = "tg-event-time"; time.textContent = it.ev.start + " \u2013 " + it.ev.end;
            ev.appendChild(time);
          }
          const resizeHandle = document.createElement("div");
          resizeHandle.className = "tg-resize-handle";
          ev.appendChild(resizeHandle);
          ev.setAttribute("role", "button");
          ev.setAttribute("tabindex", "0");
          ev.setAttribute("aria-label", eventAriaLabel(it.ev, it.ev.isOccurrence === true ? it.ev.date : null));
          ev.dataset.eventId = it.ev.masterId || it.ev.id;
          ev.dataset.start = it.ev.start;
          ev.dataset.end = it.ev.end;
          if (it.ev.isOccurrence === true) ev.dataset.occDate = it.ev.date;
          col.appendChild(ev);
        });
      grid.appendChild(col);
    });

    body.appendChild(grid);

    // current time line - append inside today's day column
    const now = new Date();
    const todayIso = Cal.date.toISODate(now);
    const idxToday = dates.findIndex(function (d) { return Cal.date.toISODate(d) === todayIso; });
    if (idxToday !== -1) {
      const dayCols = body.querySelectorAll(".tg-daycol");
      const todayCol = dayCols[idxToday];
      if (todayCol) {
        const line = document.createElement("div");
        line.className = "tg-nowline";
        const mins = now.getHours() * 60 + now.getMinutes();
        line.style.top = (mins / 60 * HOUR_HEIGHT) + "px";
        line.style.left = "0";
        line.style.right = "0";
        const badge = document.createElement("span");
        badge.className = "tg-nowline-label";
        badge.textContent = Cal.date.minutesToHHmm(mins);
        line.appendChild(badge);
        todayCol.appendChild(line);
      }
    }

    wrap.appendChild(body);
    container.appendChild(wrap);
  }

  function renderAgenda(container, state, events) {
    container.innerHTML = "";
    const hidden = state.hiddenCategories || [];
    const visibleEvents = events.filter(function (e) { return hidden.indexOf(e.categoryId) === -1; });
    const wrap = document.createElement("div");
    wrap.className = "agenda-view";
    renderEmptyHint(wrap, state, visibleEvents);
    if (visibleEvents.length === 0) {
      container.appendChild(wrap);
      return;
    }
    const byDate = groupEventsByDate(visibleEvents);
    const sortedDates = Object.keys(byDate).sort();
    const todayIso = Cal.date.toISODate(new Date());

    sortedDates.forEach(function (iso) {
      const d = Cal.date.parseISODate(iso);
      const group = document.createElement("div");
      group.className = "agenda-day" + (iso === todayIso ? " today" : "");
      const head = document.createElement("div");
      head.className = "agenda-day-head";
      const label = (iso === todayIso ? "Hôm nay · " : "") + formatDateVN(d);
      head.textContent = label;
      group.appendChild(head);

      const list = document.createElement("div");
      list.className = "agenda-list";
      byDate[iso].forEach(function (e) {
        const item = document.createElement("div");
        item.className = "agenda-item";
        item.setAttribute("role", "button");
        item.setAttribute("tabindex", "0");
        item.dataset.eventId = e.masterId || e.id;
        if (e.isOccurrence === true) item.dataset.occDate = e.date;
        item.setAttribute("aria-label", eventAriaLabel(e, e.isOccurrence === true ? e.date : null));

        const dot = document.createElement("span");
        dot.className = "agenda-dot";
        dot.style.background = catColor(e.categoryId);

        const time = document.createElement("span");
        time.className = "agenda-time";
        time.textContent = e.allDay ? "Cả ngày" : (e.start + " – " + e.end);

        const main = document.createElement("div");
        main.className = "agenda-main";
        const title = document.createElement("div");
        title.className = "agenda-title";
        title.textContent = (e.recurrence ? "↻ " : "") + e.title;
        main.appendChild(title);
        if (e.description) {
          const desc = document.createElement("div");
          desc.className = "agenda-desc";
          desc.textContent = e.description;
          main.appendChild(desc);
        }

        const badge = document.createElement("span");
        badge.className = "agenda-cat";
        badge.textContent = catName(e.categoryId);
        badge.style.color = catColor(e.categoryId);

        item.appendChild(dot);
        item.appendChild(time);
        item.appendChild(main);
        item.appendChild(badge);
        list.appendChild(item);
      });
      group.appendChild(list);
      wrap.appendChild(group);
    });
    container.appendChild(wrap);
  }

  function renderSearchResults(container, query, events) {
    container.innerHTML = "";
    const wrap = document.createElement("div");
    wrap.className = "agenda-view search-results";
    const bar = document.createElement("div");
    bar.className = "search-results-bar";
    bar.textContent = "Kết quả tìm kiếm cho “" + query + "”: " + events.length + " sự kiện";
    wrap.appendChild(bar);
    if (events.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state-bar";
      empty.textContent = "Không tìm thấy sự kiện nào khớp với từ khóa của bạn.";
      wrap.appendChild(empty);
      container.appendChild(wrap);
      return;
    }
    const list = document.createElement("div");
    list.className = "agenda-list";
    events.forEach(function (e) {
      const item = document.createElement("div");
      item.className = "agenda-item";
      item.setAttribute("role", "button");
      item.setAttribute("tabindex", "0");
      item.dataset.eventId = e.masterId || e.id;
      if (e.isOccurrence === true) item.dataset.occDate = e.date;
      const dot = document.createElement("span");
      dot.className = "agenda-dot";
      dot.style.background = catColor(e.categoryId);
      const time = document.createElement("span");
      time.className = "agenda-time";
      const d = Cal.date.parseISODate(e.date);
      const dateStr = d ? new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" }).format(d) : e.date;
      time.textContent = dateStr + " · " + (e.allDay ? "Cả ngày" : (e.start + " – " + e.end));
      const main = document.createElement("div");
      main.className = "agenda-main";
      const title = document.createElement("div");
      title.className = "agenda-title";
      title.textContent = (e.recurrence ? "↻ " : "") + e.title;
      main.appendChild(title);
      if (e.description) {
        const desc = document.createElement("div");
        desc.className = "agenda-desc";
        desc.textContent = e.description;
        main.appendChild(desc);
      }
      const badge = document.createElement("span");
      badge.className = "agenda-cat";
      badge.textContent = catName(e.categoryId);
      badge.style.color = catColor(e.categoryId);
      item.appendChild(dot);
      item.appendChild(time);
      item.appendChild(main);
      item.appendChild(badge);
      list.appendChild(item);
    });
    wrap.appendChild(list);
    container.appendChild(wrap);
  }

  function renderWeek(container, state, events) { renderTimeGrid(container, state, events, "week"); }
  function renderDay(container, state, events) { renderTimeGrid(container, state, events, "day"); }

  Cal.views = {
    renderMonth: renderMonth,
    renderWeek: renderWeek,
    renderDay: renderDay,
    renderAgenda: renderAgenda,
    renderSearchResults: renderSearchResults,
    renderMiniCal: renderMiniCal,
    layoutOverlaps: layoutOverlaps,
    HOUR_HEIGHT: HOUR_HEIGHT
  };
})();
