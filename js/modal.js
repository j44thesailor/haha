(function () {
  "use strict";
  const Cal = (window.Cal = window.Cal || {});

  let root = null;
  let currentEventId = null;
  let currentOccDate = null;
  let mode = "view";
  let draft = null;
  let lastFocusedElement = null;
  let focusTrapElements = [];

  const MAX_TITLE_LENGTH = 120;
  const MAX_DESC_LENGTH = 2000;

  function ensureRoot() {
    if (root) return root;
    root = document.getElementById("modal-root");
    if (!root) {
      root = document.createElement("div");
      root.id = "modal-root";
      root.className = "modal-root hidden";
      document.body.appendChild(root);
    }
    return root;
  }

  function close() {
    if (!root) return;
    root.classList.add("hidden");
    root.innerHTML = "";
    currentEventId = null;
    currentOccDate = null;
    mode = "view";
    draft = null;
    focusTrapElements = [];
    if (lastFocusedElement && typeof lastFocusedElement.focus === "function") {
      lastFocusedElement.focus();
    }
    lastFocusedElement = null;
  }

  function setupFocusTrap(box) {
    focusTrapElements = Array.from(
      box.querySelectorAll(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      )
    ).filter((el) => !el.disabled && el.offsetParent !== null);
  }

  function handleTabKey(e) {
    if (e.key !== "Tab" || focusTrapElements.length === 0) return;
    const first = focusTrapElements[0];
    const last = focusTrapElements[focusTrapElements.length - 1];
    if (e.shiftKey) {
      if (document.activeElement === first) {
        e.preventDefault();
        last.focus();
      }
    } else {
      if (document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  }

  function openNew(prefill) {
    mode = "new";
    currentEventId = null;
    currentOccDate = null;
    draft = {
      title: "",
      date: prefill.date,
      start: prefill.start,
      end: prefill.end,
      categoryId: "work",
      description: ""
    };
    lastFocusedElement = document.activeElement;
    renderForm();
  }

  function openView(id, occDate) {
    const ev = Cal.store.allEvents().find(function (e) { return e.id === id; });
    if (!ev) return;
    mode = "view";
    currentEventId = id;
    currentOccDate = occDate || null;
    draft = Object.assign({}, ev);
    lastFocusedElement = document.activeElement;
    renderView(ev);
  }

  function formatDuration(start, end) {
    const s = Cal.date.parseTime(start);
    const e = Cal.date.parseTime(end);
    if (s === null || e === null) return "";
    const diff = e - s;
    const hours = Math.floor(diff / 60);
    const mins = diff % 60;
    if (hours > 0 && mins > 0) return hours + " giờ " + mins + " phút";
    if (hours > 0) return hours + " giờ";
    return mins + " phút";
  }

  function formatDateVN(isoDate) {
    const d = Cal.date.parseISODate(isoDate);
    if (!d) return isoDate;
    return new Intl.DateTimeFormat("vi-VN", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric"
    }).format(d);
  }

  var WEEKDAY_NAMES = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
  var WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

  function formatDateShort(isoDate) {
    const d = Cal.date.parseISODate(isoDate);
    if (!d) return isoDate;
    return Cal.date.pad(d.getDate()) + "/" + Cal.date.pad(d.getMonth() + 1) + "/" + d.getFullYear();
  }

  function describeRecurrence(r) {
    if (!r) return "";
    var unit = r.freq === "daily" ? "ngày" : r.freq === "weekly" ? "tuần" : "tháng";
    var text;
    if (r.freq === "weekly" && Array.isArray(r.byWeekdays) && r.byWeekdays.length > 0) {
      var days = WEEKDAY_ORDER.filter(function (d) { return r.byWeekdays.indexOf(d) !== -1; })
        .map(function (d) { return WEEKDAY_NAMES[d]; });
      var head = r.interval === 1 ? "hàng tuần" : "mỗi " + r.interval + " tuần";
      text = "↻ Lặp " + head + " (" + days.join(", ") + ")";
    } else {
      text = "↻ Lặp mỗi " + r.interval + " " + unit;
    }
    if (r.until) text += ", đến " + formatDateShort(r.until);
    return text;
  }

  function renderView(ev) {
    ensureRoot();
    root.classList.remove("hidden");
    root.innerHTML = "";
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    backdrop.addEventListener("click", close);
    const box = document.createElement("div");
    box.className = "modal-box";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-labelledby", "modal-view-title");

    const title = document.createElement("h3");
    title.id = "modal-view-title";
    title.textContent = ev.title;
    box.appendChild(title);

    const shownDate = currentOccDate || ev.date;
    const meta = document.createElement("div");
    meta.className = "modal-meta";
    meta.textContent = formatDateVN(shownDate) + "  " + ev.start + " – " + ev.end + " (" + formatDuration(ev.start, ev.end) + ")";
    box.appendChild(meta);

    if (ev.recurrence) {
      const rec = document.createElement("div");
      rec.className = "modal-recurrence";
      rec.textContent = describeRecurrence(ev.recurrence);
      box.appendChild(rec);
    }

    const cat = document.createElement("div");
    cat.className = "modal-cat";
    const c = Cal.store.CATEGORIES.find(function (x) { return x.id === ev.categoryId; });
    const dot = document.createElement("span");
    dot.className = "cat-dot";
    if (c) {
      dot.style.background = c.color;
      dot.style.borderColor = c.color;
      cat.appendChild(dot);
      cat.appendChild(document.createTextNode(" " + c.name));
    } else {
      cat.textContent = ev.categoryId;
    }
    box.appendChild(cat);

    if (ev.description) {
      const desc = document.createElement("div");
      desc.className = "modal-desc";
      desc.textContent = ev.description;
      box.appendChild(desc);
    }

    const actions = document.createElement("div");
    actions.className = "modal-actions";

    function buildDefaultActions() {
      actions.innerHTML = "";
      const editBtn = document.createElement("button");
      editBtn.textContent = "Sửa";
      editBtn.className = "btn";
      editBtn.addEventListener("click", function () { mode = "edit"; renderForm(); });
      const delBtn = document.createElement("button");
      delBtn.textContent = "Xóa";
      delBtn.className = "btn btn-danger";
      delBtn.addEventListener("click", function () {
        if (ev.recurrence) buildDeleteOptions();
        else if (confirm("Xóa sự kiện này?")) { Cal.store.deleteEvent(currentEventId); close(); }
      });
      const closeBtn = document.createElement("button");
      closeBtn.textContent = "Đóng";
      closeBtn.className = "btn";
      closeBtn.addEventListener("click", close);
      actions.appendChild(editBtn);
      actions.appendChild(delBtn);
      actions.appendChild(closeBtn);
      setupFocusTrap(box);
      editBtn.focus();
    }

    function buildDeleteOptions() {
      actions.innerHTML = "";
      const onlyBtn = document.createElement("button");
      onlyBtn.textContent = "Xóa chỉ ngày này";
      onlyBtn.className = "btn btn-danger";
      onlyBtn.addEventListener("click", function () {
        Cal.store.excludeOccurrence(currentEventId, currentOccDate || ev.date);
        close();
      });
      const allBtn = document.createElement("button");
      allBtn.textContent = "Xóa toàn bộ chuỗi";
      allBtn.className = "btn btn-danger";
      allBtn.addEventListener("click", function () {
        Cal.store.deleteEvent(currentEventId);
        close();
      });
      const cancelBtn = document.createElement("button");
      cancelBtn.textContent = "Hủy";
      cancelBtn.className = "btn";
      cancelBtn.addEventListener("click", function () { buildDefaultActions(); });
      actions.appendChild(onlyBtn);
      actions.appendChild(allBtn);
      actions.appendChild(cancelBtn);
      setupFocusTrap(box);
      onlyBtn.focus();
    }

    buildDefaultActions();
    box.appendChild(actions);

    root.appendChild(backdrop);
    root.appendChild(box);

    setupFocusTrap(box);

    root.onkeydown = function (e) {
      if (e.key === "Escape") close();
      else if (e.key === "Tab") handleTabKey(e);
    };
  }

  function createField(labelText, input, errorId) {
    const wrap = document.createElement("div");
    wrap.className = "form-field";
    const lab = document.createElement("label");
    lab.textContent = labelText;
    lab.setAttribute("for", input.id);
    wrap.appendChild(lab);
    wrap.appendChild(input);
    const err = document.createElement("div");
    err.className = "form-error";
    err.id = errorId;
    err.setAttribute("aria-live", "polite");
    wrap.appendChild(err);
    return wrap;
  }

  function updateCharCounter(input, counterId, maxLength) {
    const counter = document.getElementById(counterId);
    if (!counter) return;
    const remaining = maxLength - input.value.length;
    counter.textContent = remaining + "/" + maxLength;
    counter.style.display = remaining < 20 ? "block" : "none";
    counter.style.color = remaining < 0 ? "#ff6b6b" : "var(--muted)";
  }

  function renderForm() {
    ensureRoot();
    root.classList.remove("hidden");
    root.innerHTML = "";
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    backdrop.addEventListener("click", close);
    const box = document.createElement("div");
    box.className = "modal-box";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-labelledby", "modal-form-title");

    const h = document.createElement("h3");
    h.id = "modal-form-title";
    h.textContent = mode === "new" ? "Sự kiện mới" : "Sửa sự kiện";
    box.appendChild(h);

    const form = document.createElement("form");
    form.className = "modal-form";
    form.noValidate = true;

    const titleId = "modal-title-input";
    const titleErrId = "modal-title-error";
    const titleInput = document.createElement("input");
    titleInput.type = "text";
    titleInput.id = titleId;
    titleInput.name = "title";
    titleInput.value = draft.title || "";
    titleInput.maxLength = MAX_TITLE_LENGTH;
    titleInput.setAttribute("aria-describedby", titleErrId + " modal-title-counter");
    titleInput.setAttribute("aria-required", "true");
    form.appendChild(createField("Tiêu đề", titleInput, titleErrId));
    const titleCounter = document.createElement("div");
    titleCounter.id = "modal-title-counter";
    titleCounter.className = "char-counter";
    titleCounter.style.display = "none";
    titleCounter.style.fontSize = "11px";
    titleCounter.style.marginTop = "2px";
    form.querySelector(".form-field:last-child").appendChild(titleCounter);
    titleInput.addEventListener("input", function () {
      updateCharCounter(titleInput, "modal-title-counter", MAX_TITLE_LENGTH);
    });

    const dateId = "modal-date-input";
    const dateErrId = "modal-date-error";
    const dateInput = document.createElement("input");
    dateInput.type = "date";
    dateInput.id = dateId;
    dateInput.name = "date";
    dateInput.value = draft.date;
    dateInput.setAttribute("aria-describedby", dateErrId);
    dateInput.setAttribute("aria-required", "true");
    form.appendChild(createField("Ngày", dateInput, dateErrId));

    const startId = "modal-start-input";
    const startErrId = "modal-start-error";
    const startInput = document.createElement("input");
    startInput.type = "time";
    startInput.id = startId;
    startInput.name = "start";
    startInput.value = draft.start;
    startInput.setAttribute("aria-describedby", startErrId);
    startInput.setAttribute("aria-required", "true");
    form.appendChild(createField("Bắt đầu", startInput, startErrId));

    const endId = "modal-end-input";
    const endErrId = "modal-end-error";
    const endInput = document.createElement("input");
    endInput.type = "time";
    endInput.id = endId;
    endInput.name = "end";
    endInput.value = draft.end;
    endInput.setAttribute("aria-describedby", endErrId);
    endInput.setAttribute("aria-required", "true");
    form.appendChild(createField("Kết thúc", endInput, endErrId));

    let userEditedEnd = false;
    const originalDuration = Cal.date.parseTime(draft.end) - Cal.date.parseTime(draft.start);

    startInput.addEventListener("change", function () {
      if (!userEditedEnd) {
        const sMin = Cal.date.parseTime(startInput.value);
        if (sMin !== null) {
          let newEndMin = sMin + originalDuration;
          if (newEndMin > 23 * 60 + 59) newEndMin = 23 * 60 + 59;
          endInput.value = Cal.date.toTime(newEndMin);
        }
      }
    });

    endInput.addEventListener("input", function () {
      userEditedEnd = true;
    });

    const catId = "modal-category-input";
    const catErrId = "modal-category-error";
    const catSelect = document.createElement("select");
    catSelect.id = catId;
    catSelect.name = "categoryId";
    catSelect.setAttribute("aria-describedby", catErrId);
    catSelect.setAttribute("aria-required", "true");
    Cal.store.CATEGORIES.forEach(function (c) {
      const opt = document.createElement("option");
      opt.value = c.id;
      opt.textContent = c.name;
      if (c.id === draft.categoryId) opt.selected = true;
      catSelect.appendChild(opt);
    });
    form.appendChild(createField("Danh mục", catSelect, catErrId));

    const existingRec = draft.recurrence || null;

    const recField = document.createElement("div");
    recField.className = "form-field";
    const recLab = document.createElement("label");
    recLab.textContent = "Lặp lại";
    recLab.setAttribute("for", "modal-recurrence-input");
    const recSelect = document.createElement("select");
    recSelect.id = "modal-recurrence-input";
    recSelect.name = "recurrence";
    [["none", "Không lặp"], ["daily", "Hàng ngày"], ["weekly", "Hàng tuần"], ["monthly", "Hàng tháng"]]
      .forEach(function (pair) {
        const opt = document.createElement("option");
        opt.value = pair[0];
        opt.textContent = pair[1];
        if (existingRec ? pair[0] === existingRec.freq : pair[0] === "none") opt.selected = true;
        recSelect.appendChild(opt);
      });
    recField.appendChild(recLab);
    recField.appendChild(recSelect);
    form.appendChild(recField);

    const recBox = document.createElement("div");
    recBox.className = "recurrence-box";

    const recRow = document.createElement("div");
    recRow.className = "recurrence-row";
    const intervalLabel = document.createElement("label");
    intervalLabel.textContent = "Lặp mỗi";
    intervalLabel.setAttribute("for", "modal-recurrence-interval");
    const intervalInput = document.createElement("input");
    intervalInput.type = "number";
    intervalInput.id = "modal-recurrence-interval";
    intervalInput.name = "recurrenceInterval";
    intervalInput.min = "1";
    intervalInput.max = "365";
    intervalInput.value = String((existingRec && existingRec.interval) || 1);
    intervalInput.className = "recurrence-interval";
    intervalInput.setAttribute("aria-describedby", "modal-recurrence-interval-error");
    const unitLabel = document.createElement("span");
    unitLabel.className = "recurrence-unit";
    recRow.appendChild(intervalLabel);
    recRow.appendChild(intervalInput);
    recRow.appendChild(unitLabel);
    recBox.appendChild(recRow);
    const intervalErr = document.createElement("div");
    intervalErr.className = "form-error";
    intervalErr.id = "modal-recurrence-interval-error";
    intervalErr.setAttribute("aria-live", "polite");
    recBox.appendChild(intervalErr);

    const weekdayWrap = document.createElement("div");
    weekdayWrap.className = "weekday-pills";
    const startDow = (function () { const d = Cal.date.parseISODate(draft.date); return d ? d.getDay() : 1; })();
    const selectedDays = (existingRec && Array.isArray(existingRec.byWeekdays)) ? existingRec.byWeekdays.slice() : [startDow];
    WEEKDAY_ORDER.forEach(function (wd) {
      const lab = document.createElement("label");
      lab.className = "weekday-pill";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.value = String(wd);
      cb.id = "modal-recurrence-wd-" + wd;
      if (selectedDays.indexOf(wd) !== -1) cb.checked = true;
      const span = document.createElement("span");
      span.textContent = WEEKDAY_NAMES[wd];
      lab.appendChild(cb);
      lab.appendChild(span);
      weekdayWrap.appendChild(lab);
    });
    recBox.appendChild(weekdayWrap);

    const untilRow = document.createElement("div");
    untilRow.className = "recurrence-row";
    const untilLabel = document.createElement("label");
    untilLabel.textContent = "Kết thúc";
    untilLabel.setAttribute("for", "modal-recurrence-until");
    const untilSelect = document.createElement("select");
    untilSelect.id = "modal-recurrence-until";
    untilSelect.name = "recurrenceUntil";
    [["never", "Không bao giờ"], ["until", "Vào ngày"]].forEach(function (pair) {
      const opt = document.createElement("option");
      opt.value = pair[0];
      opt.textContent = pair[1];
      if (existingRec && existingRec.until ? pair[0] === "until" : pair[0] === "never") opt.selected = true;
      untilSelect.appendChild(opt);
    });
    untilRow.appendChild(untilLabel);
    untilRow.appendChild(untilSelect);
    recBox.appendChild(untilRow);

    const untilDateRow = document.createElement("div");
    untilDateRow.className = "recurrence-row";
    const untilDateInput = document.createElement("input");
    untilDateInput.type = "date";
    untilDateInput.id = "modal-recurrence-until-date";
    untilDateInput.name = "recurrenceUntilDate";
    untilDateInput.setAttribute("aria-describedby", "modal-recurrence-until-error");
    untilDateInput.value = (existingRec && existingRec.until) ? existingRec.until : (function () {
      const d = Cal.date.parseISODate(draft.date);
      return d ? Cal.date.toISODate(Cal.date.addMonths(d, 1)) : "";
    })();
    untilDateRow.appendChild(untilDateInput);
    recBox.appendChild(untilDateRow);
    const untilErr = document.createElement("div");
    untilErr.className = "form-error";
    untilErr.id = "modal-recurrence-until-error";
    untilErr.setAttribute("aria-live", "polite");
    recBox.appendChild(untilErr);

    form.appendChild(recBox);

    function updateRecurrenceUI() {
      const freq = recSelect.value;
      if (freq === "none") {
        recBox.style.display = "none";
        return;
      }
      recBox.style.display = "block";
      unitLabel.textContent = freq === "daily" ? "ngày" : freq === "weekly" ? "tuần" : "tháng";
      weekdayWrap.style.display = freq === "weekly" ? "flex" : "none";
      const showUntilDate = untilSelect.value === "until";
      untilDateRow.style.display = showUntilDate ? "flex" : "none";
      if (!showUntilDate) untilErr.textContent = "";
    }
    recSelect.addEventListener("change", updateRecurrenceUI);
    untilSelect.addEventListener("change", updateRecurrenceUI);
    updateRecurrenceUI();

    const descId = "modal-desc-input";
    const descErrId = "modal-desc-error";
    const descInput = document.createElement("textarea");
    descInput.id = descId;
    descInput.name = "description";
    descInput.value = draft.description || "";
    descInput.maxLength = MAX_DESC_LENGTH;
    descInput.setAttribute("aria-describedby", descErrId + " modal-desc-counter");
    descInput.rows = 4;
    form.appendChild(createField("Mô tả", descInput, descErrId));
    const descCounter = document.createElement("div");
    descCounter.id = "modal-desc-counter";
    descCounter.className = "char-counter";
    descCounter.style.display = "none";
    descCounter.style.fontSize = "11px";
    descCounter.style.marginTop = "2px";
    form.querySelector(".form-field:last-child").appendChild(descCounter);
    descInput.addEventListener("input", function () {
      updateCharCounter(descInput, "modal-desc-counter", MAX_DESC_LENGTH);
    });

    const actions = document.createElement("div");
    actions.className = "modal-actions";
    const saveBtn = document.createElement("button");
    saveBtn.type = "submit";
    saveBtn.textContent = "Lưu";
    saveBtn.className = "btn btn-primary";
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.textContent = "Hủy";
    cancelBtn.className = "btn";
    cancelBtn.addEventListener("click", function () {
      if (mode === "edit") {
        mode = "view";
        renderView(Cal.store.allEvents().find(function (e) { return e.id === currentEventId; }));
      } else {
        close();
      }
    });
    actions.appendChild(saveBtn);
    actions.appendChild(cancelBtn);
    form.appendChild(actions);

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      form.querySelectorAll(".form-error").forEach(function (el) { el.textContent = ""; });
      form.querySelectorAll("[aria-invalid]").forEach(function (el) { el.removeAttribute("aria-invalid"); });

      const title = titleInput.value.trim();
      const date = dateInput.value;
      const start = startInput.value;
      const end = endInput.value;
      const categoryId = catSelect.value;
      const description = descInput.value;
      let ok = true;
      let firstErrorInput = null;

      if (!title) {
        const errEl = document.getElementById(titleErrId);
        errEl.textContent = "Tiêu đề không được để trống";
        titleInput.setAttribute("aria-invalid", "true");
        titleInput.setAttribute("aria-describedby", titleErrId + " modal-title-counter");
        ok = false;
        firstErrorInput = titleInput;
      } else if (title.length > MAX_TITLE_LENGTH) {
        const errEl = document.getElementById(titleErrId);
        errEl.textContent = "Tiêu đề tối đa " + MAX_TITLE_LENGTH + " ký tự";
        titleInput.setAttribute("aria-invalid", "true");
        titleInput.setAttribute("aria-describedby", titleErrId + " modal-title-counter");
        ok = false;
        firstErrorInput = titleInput;
      }

      const sMin = Cal.date.parseTime(start);
      const eMin = Cal.date.parseTime(end);
      if (sMin === null) {
        document.getElementById(startErrId).textContent = "Giờ bắt đầu không hợp lệ";
        startInput.setAttribute("aria-invalid", "true");
        ok = false;
        if (!firstErrorInput) firstErrorInput = startInput;
      }
      if (eMin === null) {
        document.getElementById(endErrId).textContent = "Giờ kết thúc không hợp lệ";
        endInput.setAttribute("aria-invalid", "true");
        ok = false;
        if (!firstErrorInput) firstErrorInput = endInput;
      }
      if (sMin !== null && eMin !== null && eMin <= sMin) {
        document.getElementById(endErrId).textContent = "Giờ kết thúc phải sau giờ bắt đầu";
        endInput.setAttribute("aria-invalid", "true");
        ok = false;
        if (!firstErrorInput) firstErrorInput = endInput;
      }
      if (!Cal.date.parseISODate(date)) {
        document.getElementById(dateErrId).textContent = "Ngày không hợp lệ";
        dateInput.setAttribute("aria-invalid", "true");
        ok = false;
        if (!firstErrorInput) firstErrorInput = dateInput;
      }
      if (description.length > MAX_DESC_LENGTH) {
        document.getElementById(descErrId).textContent = "Mô tả tối đa " + MAX_DESC_LENGTH + " ký tự";
        descInput.setAttribute("aria-invalid", "true");
        ok = false;
        if (!firstErrorInput) firstErrorInput = descInput;
      }

      let recurrence = null;
      const freq = recSelect.value;
      if (freq !== "none") {
        const interval = parseInt(intervalInput.value, 10);
        const intervalValid = Number.isInteger(interval) && interval >= 1 && interval <= 365;
        if (!intervalValid) {
          intervalErr.textContent = "Lặp mỗi phải là số nguyên từ 1 đến 365";
          intervalInput.setAttribute("aria-invalid", "true");
          ok = false;
          if (!firstErrorInput) firstErrorInput = intervalInput;
        }
        recurrence = { freq: freq, interval: intervalValid ? interval : 1 };
        if (freq === "weekly") {
          const days = [];
          weekdayWrap.querySelectorAll("input[type=checkbox]").forEach(function (cb) {
            if (cb.checked) days.push(parseInt(cb.value, 10));
          });
          recurrence.byWeekdays = days;
        }
        if (untilSelect.value === "until") {
          const ud = untilDateInput.value;
          const udDate = Cal.date.parseISODate(ud);
          const baseDate = Cal.date.parseISODate(date);
          if (!udDate) {
            untilErr.textContent = "Ngày kết thúc không hợp lệ";
            untilDateInput.setAttribute("aria-invalid", "true");
            ok = false;
            if (!firstErrorInput) firstErrorInput = untilDateInput;
          } else if (baseDate && udDate.getTime() < baseDate.getTime()) {
            untilErr.textContent = "Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu";
            untilDateInput.setAttribute("aria-invalid", "true");
            ok = false;
            if (!firstErrorInput) firstErrorInput = untilDateInput;
          } else {
            recurrence.until = ud;
          }
        } else {
          recurrence.until = null;
        }
      }
      if (!ok) {
        if (firstErrorInput) firstErrorInput.focus();
        return;
      }

      const data = { title: title, date: date, start: start, end: end, categoryId: categoryId, description: description, recurrence: recurrence };
      if (mode === "new") {
        const created = Cal.store.createEvent(data);
        if (!created) {
          if (typeof Cal.toast !== "undefined") Cal.toast.show("Không lưu được sự kiện (chế độ chỉ đọc hoặc dữ liệu lỗi)", { type: "error" });
          return;
        }
      } else {
        const res = Cal.store.updateEvent(currentEventId, data);
        if (res === null) {
          if (typeof Cal.toast !== "undefined") Cal.toast.show("Không lưu được: dữ liệu không hợp lệ", { type: "error" });
          return;
        }
      }
      close();
    });

    box.appendChild(form);
    root.appendChild(backdrop);
    root.appendChild(box);

    setupFocusTrap(box);
    titleInput.focus();

    updateCharCounter(titleInput, "modal-title-counter", MAX_TITLE_LENGTH);
    updateCharCounter(descInput, "modal-desc-counter", MAX_DESC_LENGTH);

    root.onkeydown = function (e) {
      if (e.key === "Escape") close();
      else if (e.key === "Tab") handleTabKey(e);
    };
  }

  function openQuick(options) {
    const { date, start, end, anchorRect, dateLabel } = options;
    mode = "quick";
    currentEventId = null;
    currentOccDate = null;
    draft = { title: "", date: date, start: start, end: end, categoryId: "work", description: "" };

    ensureRoot();
    root.classList.remove("hidden");
    root.innerHTML = "";

    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    backdrop.addEventListener("click", function (e) {
      if (e.target === backdrop) {
        close();
        Cal.interactions && Cal.interactions.cancelGhost && Cal.interactions.cancelGhost();
      }
    });

    const box = document.createElement("div");
    box.className = "modal-box modal-quick";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-labelledby", "modal-quick-title");

    const h = document.createElement("h3");
    h.id = "modal-quick-title";
    h.textContent = "Sự kiện mới";
    box.appendChild(h);

    const meta = document.createElement("div");
    meta.className = "modal-meta";
    meta.textContent = dateLabel;
    box.appendChild(meta);

    const form = document.createElement("form");
    form.className = "modal-form";
    form.noValidate = true;

    const titleId = "modal-quick-title-input";
    const titleErrId = "modal-quick-title-error";
    const titleInput = document.createElement("input");
    titleInput.type = "text";
    titleInput.id = titleId;
    titleInput.name = "title";
    titleInput.placeholder = "Thêm tiêu đề";
    titleInput.value = "";
    titleInput.maxLength = MAX_TITLE_LENGTH;
    titleInput.setAttribute("aria-describedby", titleErrId + " modal-quick-title-counter");
    titleInput.setAttribute("aria-required", "true");
    form.appendChild(createField("Tiêu đề", titleInput, titleErrId));
    const titleCounter = document.createElement("div");
    titleCounter.id = "modal-quick-title-counter";
    titleCounter.className = "char-counter";
    titleCounter.style.display = "none";
    titleCounter.style.fontSize = "11px";
    titleCounter.style.marginTop = "2px";
    form.querySelector(".form-field:last-child").appendChild(titleCounter);
    titleInput.addEventListener("input", function () {
      updateCharCounter(titleInput, "modal-quick-title-counter", MAX_TITLE_LENGTH);
    });

    const catId = "modal-quick-category-input";
    const catErrId = "modal-quick-category-error";
    const catSelect = document.createElement("select");
    catSelect.id = catId;
    catSelect.name = "categoryId";
    catSelect.setAttribute("aria-describedby", catErrId);
    catSelect.setAttribute("aria-required", "true");
    Cal.store.CATEGORIES.forEach(function (c) {
      const opt = document.createElement("option");
      opt.value = c.id;
      opt.textContent = c.name;
      if (c.id === "work") opt.selected = true;
      catSelect.appendChild(opt);
    });
    form.appendChild(createField("Danh mục", catSelect, catErrId));

    const actions = document.createElement("div");
    actions.className = "modal-actions";

    const saveBtn = document.createElement("button");
    saveBtn.type = "submit";
    saveBtn.textContent = "Lưu";
    saveBtn.className = "btn btn-primary";

    const otherLink = document.createElement("a");
    otherLink.href = "#";
    otherLink.className = "btn btn-link";
    otherLink.textContent = "Tùy chọn khác";
    otherLink.addEventListener("click", function (e) {
      e.preventDefault();
      close();
      Cal.interactions && Cal.interactions.cancelGhost && Cal.interactions.cancelGhost();
      Cal.modal.openNew({ date: date, start: start, end: end });
    });

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.textContent = "Hủy";
    cancelBtn.className = "btn";
    cancelBtn.addEventListener("click", function () {
      close();
      Cal.interactions && Cal.interactions.cancelGhost && Cal.interactions.cancelGhost();
    });

    actions.appendChild(saveBtn);
    actions.appendChild(otherLink);
    actions.appendChild(cancelBtn);
    form.appendChild(actions);

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      form.querySelectorAll(".form-error").forEach(function (el) { el.textContent = ""; });
      form.querySelectorAll("[aria-invalid]").forEach(function (el) { el.removeAttribute("aria-invalid"); });

      const title = titleInput.value.trim();
      const categoryId = catSelect.value;
      const finalTitle = title || "(Không có tiêu đề)";
      let ok = true;
      let firstErrorInput = null;

      if (finalTitle.length > MAX_TITLE_LENGTH) {
        document.getElementById(titleErrId).textContent = "Tiêu đề tối đa " + MAX_TITLE_LENGTH + " ký tự";
        titleInput.setAttribute("aria-invalid", "true");
        ok = false;
        firstErrorInput = titleInput;
      }

      if (!ok) {
        if (firstErrorInput) firstErrorInput.focus();
        return;
      }

      const data = { title: finalTitle, date: date, start: start, end: end, categoryId: categoryId, description: "" };
      const created = Cal.store.createEvent(data);
      if (!created) {
        if (typeof Cal.toast !== "undefined") Cal.toast.show("Không lưu được sự kiện (chế độ chỉ đọc hoặc dữ liệu lỗi)", { type: "error" });
        return;
      }
      close();
      Cal.interactions && Cal.interactions.cancelGhost && Cal.interactions.cancelGhost();
    });

    box.appendChild(form);
    root.appendChild(backdrop);
    root.appendChild(box);

    setupFocusTrap(box);
    positionQuickPopover(box, anchorRect);
    titleInput.focus();
    updateCharCounter(titleInput, "modal-quick-title-counter", MAX_TITLE_LENGTH);

    root.onkeydown = function (e) {
      if (e.key === "Escape") {
        close();
        Cal.interactions && Cal.interactions.cancelGhost && Cal.interactions.cancelGhost();
      } else if (e.key === "Tab") {
        handleTabKey(e);
      }
    };
  }

  function positionQuickPopover(box, anchorRect) {
    const gap = 8;
    const boxRect = box.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    let left = anchorRect.right + gap;
    let top = anchorRect.top;

    if (left + boxRect.width > viewportWidth - gap) {
      left = anchorRect.left - boxRect.width - gap;
    }
    if (top + boxRect.height > viewportHeight - gap) {
      top = viewportHeight - boxRect.height - gap;
    }
    if (top < gap) top = gap;

    box.style.left = left + "px";
    box.style.top = top + "px";
    box.style.position = "fixed";
    box.style.margin = "0";
  }

  function openImport(info) {
    info = info || {};
    ensureRoot();
    root.classList.remove("hidden");
    root.innerHTML = "";
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    backdrop.addEventListener("click", function () { close(); if (typeof info.onCancel === "function") info.onCancel(); });
    const box = document.createElement("div");
    box.className = "modal-box";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-labelledby", "modal-import-title");
    const h = document.createElement("h3");
    h.id = "modal-import-title";
    h.textContent = "Nhập JSON";
    box.appendChild(h);
    const stats = document.createElement("div");
    stats.className = "modal-meta";
    stats.textContent = (info.fileName || "") + " — tổng: " + (info.total||0) + ", hợp lệ: " + (info.valid||0) + ", sai: " + (info.invalid||0) + ", trùng id: " + (info.duplicates||0);
    box.appendChild(stats);
    const actions = document.createElement("div");
    actions.className = "modal-actions";
    const mergeBtn = document.createElement("button");
    mergeBtn.textContent = "Gộp";
    mergeBtn.className = "btn btn-primary";
    mergeBtn.addEventListener("click", function () { close(); if (typeof info.onMerge === "function") info.onMerge(); });
    const replaceBtn = document.createElement("button");
    replaceBtn.textContent = "Thay thế (xóa " + (info.existingCount||0) + " sự kiện hiện có)";
    replaceBtn.className = "btn btn-danger";
    if ((info.valid||0) === 0) replaceBtn.disabled = true;
    replaceBtn.addEventListener("click", function () { close(); if (typeof info.onReplace === "function") info.onReplace(); });
    const cancelBtn = document.createElement("button");
    cancelBtn.textContent = "Hủy";
    cancelBtn.className = "btn";
    cancelBtn.addEventListener("click", function () { close(); if (typeof info.onCancel === "function") info.onCancel(); });
    actions.appendChild(mergeBtn);
    actions.appendChild(replaceBtn);
    actions.appendChild(cancelBtn);
    box.appendChild(actions);
    root.appendChild(backdrop);
    root.appendChild(box);

    setupFocusTrap(box);
    mergeBtn.focus();

    root.onkeydown = function (e) {
      if (e.key === "Escape") { close(); if (typeof info.onCancel === "function") info.onCancel(); }
      else if (e.key === "Tab") handleTabKey(e);
    };
  }

  Cal.modal = { openNew: openNew, openView: openView, close: close, openQuick: openQuick, openImport: openImport };
})();