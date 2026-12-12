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
    prefill = prefill || {};
    mode = "new";
    currentEventId = null;
    currentOccDate = null;
    draft = {
      title: prefill.title || "",
      date: prefill.date,
      start: prefill.start,
      end: prefill.end,
      categoryId: prefill.categoryId || "work",
      description: prefill.description || ""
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

  function showSaveFailure() {
    const reason = typeof Cal.store.lastSaveReason === "function" ? Cal.store.lastSaveReason() : null;
    if (reason === "quota") {
      if (typeof Cal.toast !== "undefined") Cal.toast.show("Không lưu được: bộ nhớ trình duyệt đã đầy.", { type: "error" });
    } else if (reason === "readonly") {
      if (typeof Cal.toast !== "undefined") Cal.toast.show("Không lưu: chế độ chỉ đọc.", { type: "error" });
    } else {
      if (typeof Cal.toast !== "undefined") Cal.toast.show("Không lưu được sự kiện (dữ liệu lỗi).", { type: "error" });
    }
  }

  function formatDateShort(isoDate) {
    const d = Cal.date.parseISODate(isoDate);
    if (!d) return isoDate;
    return Cal.date.pad(d.getDate()) + "/" + Cal.date.pad(d.getMonth() + 1) + "/" + d.getFullYear();
  }

  function getCats() {
    return (Cal.store && typeof Cal.store.getCategories === "function") ? Cal.store.getCategories() : Cal.store.CATEGORIES;
  }

  function describeRecurrence(r) {
    if (!r) return "";
    var unit = r.freq === "daily" ? "ngày" : r.freq === "weekly" ? "tuần" : r.freq === "yearly" ? "năm" : "tháng";
    var text;
    if (r.freq === "weekly" && Array.isArray(r.byWeekdays) && r.byWeekdays.length > 0) {
      var days = WEEKDAY_ORDER.filter(function (d) { return r.byWeekdays.indexOf(d) !== -1; })
        .map(function (d) { return WEEKDAY_NAMES[d]; });
      var head = r.interval === 1 ? "hàng tuần" : "mỗi " + r.interval + " tuần";
      text = "↻ Lặp " + head + " (" + days.join(", ") + ")";
    } else if (r.interval === 1 && r.freq === "yearly") {
      text = "↻ Lặp hàng năm";
    } else {
      text = "↻ Lặp mỗi " + r.interval + " " + unit;
    }
    if (r.until) text += ", đến " + formatDateShort(r.until);
    else if (r.count) text += ", " + r.count + " lần";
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
    const hasEndDate = ev.endDate && ev.endDate > ev.date;
    if (ev.allDay) {
      meta.textContent = hasEndDate
        ? (formatDateVN(shownDate) + " → " + formatDateVN(ev.endDate) + " · Cả ngày")
        : (formatDateVN(shownDate) + " · Cả ngày");
    } else if (hasEndDate) {
      meta.textContent = formatDateVN(shownDate) + " " + ev.start + " → " + formatDateVN(ev.endDate) + " " + ev.end;
    } else {
      meta.textContent = formatDateVN(shownDate) + "  " + ev.start + " – " + ev.end + " (" + formatDuration(ev.start, ev.end) + ")";
    }
    box.appendChild(meta);

    if (ev.recurrence) {
      const rec = document.createElement("div");
      rec.className = "modal-recurrence";
      rec.textContent = describeRecurrence(ev.recurrence);
      box.appendChild(rec);
    }

    const cat = document.createElement("div");
    cat.className = "modal-cat";
    const c = getCats().find(function (x) { return x.id === ev.categoryId; });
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

    function deleteNonRecurring() {
      const snapEv = Object.assign({}, ev);
      const id = currentEventId;
      const ok = Cal.store.deleteEvent(id);
      close();
      if (ok) {
        Cal.toast.show("Đã xóa sự kiện", {
          type: "info",
          timeout: 8000,
          actionLabel: "Hoàn tác",
          onAction: function () { Cal.store.restoreEvent(snapEv); }
        });
      }
    }

    function buildDefaultActions() {
      actions.innerHTML = "";
      const readOnly = typeof Cal.store.isReadOnly === "function" && Cal.store.isReadOnly();
      if (!readOnly) {
        const editBtn = document.createElement("button");
        editBtn.textContent = "S\u1eeda";
        editBtn.className = "btn";
        editBtn.addEventListener("click", function () { mode = "edit"; renderForm(); });
        const delBtn = document.createElement("button");
        delBtn.textContent = "X\u00f3a";
        delBtn.className = "btn btn-danger";
        delBtn.addEventListener("click", function () {
          if (ev.recurrence) buildDeleteOptions();
          else deleteNonRecurring();
        });
        actions.appendChild(editBtn);
        actions.appendChild(delBtn);
      }
      const closeBtn = document.createElement("button");
      closeBtn.textContent = "\u0110\u00f3ng";
      closeBtn.className = "btn";
      closeBtn.addEventListener("click", close);
      actions.appendChild(closeBtn);
      setupFocusTrap(box);
      const firstBtn = actions.querySelector("button");
      if (firstBtn) firstBtn.focus();
    }

    function buildDeleteOptions() {
      actions.innerHTML = "";
      const iso = currentOccDate || ev.date;
      const id = currentEventId;

      const onlyBtn = document.createElement("button");
      onlyBtn.textContent = "X\u00f3a ch\u1ec9 ng\u00e0y n\u00e0y";
      onlyBtn.className = "btn btn-danger";
      onlyBtn.addEventListener("click", function () {
        const ok = Cal.store.excludeOccurrence(id, iso);
        close();
        if (ok) {
          Cal.toast.show("Đã xóa sự kiện ngày " + formatDateShort(iso), {
            type: "info",
            timeout: 8000,
            actionLabel: "Hoàn tác",
            onAction: function () { Cal.store.unexcludeOccurrence(id, iso); }
          });
        }
      });
      const allBtn = document.createElement("button");
      allBtn.textContent = "Xóa toàn bộ chuỗi";
      allBtn.className = "btn btn-danger";
      allBtn.addEventListener("click", function () {
        const snapEv = Object.assign({}, ev);
        const ok = Cal.store.deleteEvent(id);
        close();
        if (ok) {
          Cal.toast.show("Đã xóa sự kiện", {
            type: "info",
            timeout: 8000,
            actionLabel: "Hoàn tác",
            onAction: function () { Cal.store.restoreEvent(snapEv); }
          });
        }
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
    const targetId = input.id || (input.hiddenInput && input.hiddenInput.id) || (input.trigger && input.trigger.id);
    if (targetId) lab.setAttribute("for", targetId);
    wrap.appendChild(lab);
    wrap.appendChild(input.element || input);
    const err = document.createElement("div");
    err.className = "form-error";
    err.id = errorId;
    err.setAttribute("aria-live", "polite");
    wrap.appendChild(err);
    return wrap;
  }

  function createPickerField(labelText, picker, errorId) {
    const wrap = document.createElement("div");
    wrap.className = "form-field";
    const lab = document.createElement("label");
    lab.textContent = labelText;
    const targetId = picker.id || (picker.hiddenInput && picker.hiddenInput.id) || (picker.trigger && picker.trigger.id);
    if (targetId) lab.setAttribute("for", targetId);
    wrap.appendChild(lab);
    wrap.appendChild(picker.element);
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
    titleInput.placeholder = "Thêm tiêu đề sự kiện...";
    titleInput.maxLength = MAX_TITLE_LENGTH;
    titleInput.setAttribute("aria-describedby", titleErrId + " modal-title-counter");
    titleInput.setAttribute("aria-required", "true");
    form.appendChild(createField("Ti\u00eau \u0111\u1ec1", titleInput, titleErrId));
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

    // Tùy chọn Cả ngày & Ngày kết thúc (hỗ trợ sự kiện cả ngày, vắt qua nửa đêm, nhiều ngày)
    const allDayRow = document.createElement("label");
    allDayRow.className = "allday-toggle";
    const allDayCb = document.createElement("input");
    allDayCb.type = "checkbox";
    allDayCb.id = "modal-allday-input";
    allDayCb.checked = draft.allDay === true;
    const allDayTxt = document.createElement("span");
    allDayTxt.textContent = "Sự kiện cả ngày";
    allDayRow.appendChild(allDayCb);
    allDayRow.appendChild(allDayTxt);
    form.appendChild(allDayRow);

    const dateTimeRow = document.createElement("div");
    dateTimeRow.className = "form-row-datetime";

    const datePicker = Cal.pickers.createDatePicker({
      id: "modal-date-input",
      name: "date",
      value: draft.date,
      ariaDescribedBy: "modal-date-error",
      ariaRequired: true
    });
    const dateRow = createPickerField("Ngày", datePicker, "modal-date-error");
    dateRow.classList.add("form-row-datetime-item");
    dateTimeRow.appendChild(dateRow);

    const startPicker = Cal.pickers.createTimePicker({
      id: "modal-start-input",
      name: "start",
      value: draft.start || "09:00",
      ariaDescribedBy: "modal-start-error",
      ariaRequired: true
    });
    const startRow = createPickerField("Bắt đầu", startPicker, "modal-start-error");
    startRow.classList.add("form-row-datetime-item");
    dateTimeRow.appendChild(startRow);

    const endPicker = Cal.pickers.createTimePicker({
      id: "modal-end-input",
      name: "end",
      value: draft.end || "10:00",
      ariaDescribedBy: "modal-end-error",
      ariaRequired: true
    });
    const endRow = createPickerField("Kết thúc", endPicker, "modal-end-error");
    endRow.classList.add("form-row-datetime-item");
    dateTimeRow.appendChild(endRow);

    form.appendChild(dateTimeRow);

    const endDatePicker = Cal.pickers.createDatePicker({
      id: "modal-enddate-input",
      name: "endDate",
      value: draft.endDate || draft.date,
      ariaDescribedBy: "modal-enddate-error",
      ariaRequired: false
    });
    const endDateRow = createPickerField("Ngày kết thúc (nếu nhiều ngày / qua đêm)", endDatePicker, "modal-enddate-error");
    form.appendChild(endDateRow);

    let userEditedEndDate = !!(draft.endDate && draft.endDate !== draft.date);
    datePicker.addEventListener("change", function () {
      if (!userEditedEndDate) endDatePicker.value = datePicker.value;
    });
    endDatePicker.addEventListener("change", function () {
      userEditedEndDate = endDatePicker.value !== datePicker.value;
    });

    function syncAllDayUI() {
      const isAll = allDayCb.checked;
      startRow.style.display = isAll ? "none" : "";
      endRow.style.display = isAll ? "none" : "";
      if (box.isConnected) setupFocusTrap(box);
    }
    allDayCb.addEventListener("change", syncAllDayUI);
    syncAllDayUI();

    let userEditedEnd = false;
    const originalDuration = Cal.date.parseTime(draft.end) - Cal.date.parseTime(draft.start);

    startPicker.addEventListener("change", function () {
      if (!userEditedEnd) {
        const sMin = Cal.date.parseTime(startPicker.value);
        if (sMin !== null) {
          let newEndMin = sMin + originalDuration;
          if (newEndMin > 23 * 60 + 59) newEndMin = 23 * 60 + 59;
          endPicker.value = Cal.date.toTime(newEndMin);
        }
      }
    });

    endPicker.addEventListener("input", function () {
      userEditedEnd = true;
    });

    const catPicker = Cal.pickers.createSelect({
      id: "modal-category-input",
      name: "categoryId",
      options: getCats().map(function (c) { return { value: c.id, label: c.name, color: c.color }; }),
      value: draft.categoryId,
      ariaDescribedBy: "modal-category-error",
      ariaRequired: true
    });
    form.appendChild(createPickerField("Danh m\u1ee5c", catPicker, "modal-category-error"));

    const existingRec = draft.recurrence || null;
    let editScope = "series";
    const showEditScope = mode === "edit" && !!existingRec && !!currentOccDate;
    if (showEditScope) {
      const scopeWrap = document.createElement("div");
      scopeWrap.className = "form-field edit-scope-box";
      const scopeLab = document.createElement("label");
      scopeLab.textContent = "Phạm vi áp dụng";
      scopeWrap.appendChild(scopeLab);
      const pills = document.createElement("div");
      pills.className = "edit-scope-pills";
      const scopeOptions = [
        { value: "occurrence", label: "Chỉ buổi " + formatDateShort(currentOccDate) },
        { value: "following", label: "Từ buổi này trở đi" },
        { value: "series", label: "Toàn bộ chuỗi" }
      ];
      scopeOptions.forEach(function (opt) {
        const pill = document.createElement("label");
        pill.className = "weekday-pill";
        const radio = document.createElement("input");
        radio.type = "radio";
        radio.name = "editScope";
        radio.value = opt.value;
        if (opt.value === editScope) radio.checked = true;
        radio.addEventListener("change", function () {
          if (!radio.checked) return;
          editScope = opt.value;
          if (editScope === "occurrence") {
            datePicker.value = currentOccDate;
            recField.style.display = "none";
            recBox.style.display = "none";
          } else {
            datePicker.value = editScope === "following" ? currentOccDate : draft.date;
            recField.style.display = "";
            updateRecurrenceUI();
          }
          if (box.isConnected) setupFocusTrap(box);
        });
        const sp = document.createElement("span");
        sp.textContent = opt.label;
        pill.appendChild(radio);
        pill.appendChild(sp);
        pills.appendChild(pill);
      });
      scopeWrap.appendChild(pills);
      form.appendChild(scopeWrap);
    }

    const recPicker = Cal.pickers.createSelect({
      id: "modal-recurrence-input",
      name: "recurrence",
      options: [
        { value: "none", label: "Không lặp" },
        { value: "daily", label: "Hàng ngày" },
        { value: "weekly", label: "Hàng tuần" },
        { value: "monthly", label: "Hàng tháng" },
        { value: "yearly", label: "Hàng năm" }
      ],
      value: existingRec ? existingRec.freq : "none",
      ariaDescribedBy: "",
      ariaRequired: false
    });
    const recField = document.createElement("div");
    recField.className = "form-field";
    const recLab = document.createElement("label");
    recLab.textContent = "Lặp lại";
    recLab.setAttribute("for", recPicker.id);
    recField.appendChild(recLab);
    recField.appendChild(recPicker.element);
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

    const untilPicker = Cal.pickers.createSelect({
      id: "modal-recurrence-until",
      name: "recurrenceUntil",
      options: [
        { value: "never", label: "Không bao giờ" },
        { value: "until", label: "Vào ngày" },
        { value: "count", label: "Sau số lần" }
      ],
      value: (existingRec && existingRec.until) ? "until" : ((existingRec && existingRec.count) ? "count" : "never"),
      ariaDescribedBy: "",
      ariaRequired: false
    });
    const untilRow = document.createElement("div");
    untilRow.className = "recurrence-row";
    const untilLabel = document.createElement("label");
    untilLabel.textContent = "Kết thúc";
    untilLabel.setAttribute("for", untilPicker.id);
    untilRow.appendChild(untilLabel);
    untilRow.appendChild(untilPicker.element);
    recBox.appendChild(untilRow);

    const untilDatePicker = Cal.pickers.createDatePicker({
      id: "modal-recurrence-until-date",
      name: "recurrenceUntilDate",
      value: (existingRec && existingRec.until) ? existingRec.until : (function () {
        const d = Cal.date.parseISODate(draft.date);
        return d ? Cal.date.toISODate(Cal.date.addMonths(d, 1)) : "";
      })(),
      ariaDescribedBy: "modal-recurrence-until-error",
      ariaRequired: false
    });
    const untilDateRow = document.createElement("div");
    untilDateRow.className = "recurrence-row";
    untilDateRow.appendChild(untilDatePicker.element);
    recBox.appendChild(untilDateRow);

    const countRow = document.createElement("div");
    countRow.className = "recurrence-row";
    const countInput = document.createElement("input");
    countInput.type = "number";
    countInput.id = "modal-recurrence-count";
    countInput.name = "recurrenceCount";
    countInput.min = "1";
    countInput.max = "999";
    countInput.value = String((existingRec && existingRec.count) || 10);
    countInput.className = "recurrence-interval";
    const countUnit = document.createElement("span");
    countUnit.className = "recurrence-unit";
    countUnit.textContent = "lần";
    countRow.appendChild(countInput);
    countRow.appendChild(countUnit);
    recBox.appendChild(countRow);

    const untilErr = document.createElement("div");
    untilErr.className = "form-error";
    untilErr.id = "modal-recurrence-until-error";
    untilErr.setAttribute("aria-live", "polite");
    recBox.appendChild(untilErr);

    form.appendChild(recBox);

    function updateRecurrenceUI() {
      const freq = recPicker.value;
      if (freq === "none" || (showEditScope && editScope === "occurrence")) {
        recBox.style.display = "none";
        if (box.isConnected) setupFocusTrap(box);
        return;
      }
      recBox.style.display = "block";
      unitLabel.textContent = freq === "daily" ? "ngày" : freq === "weekly" ? "tuần" : freq === "yearly" ? "năm" : "tháng";
      weekdayWrap.style.display = freq === "weekly" ? "flex" : "none";
      const showUntilDate = untilPicker.value === "until";
      const showCount = untilPicker.value === "count";
      untilDateRow.style.display = showUntilDate ? "flex" : "none";
      countRow.style.display = showCount ? "flex" : "none";
      if (!showUntilDate && !showCount) untilErr.textContent = "";
      if (box.isConnected) setupFocusTrap(box);
    }
    recPicker.addEventListener("change", updateRecurrenceUI);
    untilPicker.addEventListener("change", updateRecurrenceUI);
    updateRecurrenceUI();

    const descId = "modal-desc-input";
    const descErrId = "modal-desc-error";
    const descInput = document.createElement("textarea");
    descInput.id = descId;
    descInput.name = "description";
    descInput.value = draft.description || "";
    descInput.placeholder = "Ghi chú, địa điểm hoặc đường dẫn họp...";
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
      const date = datePicker.value;
      const isAllDay = allDayCb.checked;
      const endDateRaw = endDatePicker.value;
      const endDate = (endDateRaw && endDateRaw !== date) ? endDateRaw : null;
      const start = isAllDay ? "00:00" : startPicker.value;
      const end = isAllDay ? "23:59" : endPicker.value;
      const categoryId = catPicker.value;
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

      const baseDateObj = Cal.date.parseISODate(date);
      if (!baseDateObj) {
        document.getElementById("modal-date-error").textContent = "Ngày không hợp lệ";
        datePicker.trigger.setAttribute("aria-invalid", "true");
        ok = false;
        if (!firstErrorInput) firstErrorInput = datePicker.trigger;
      }
      let isMultiDay = false;
      if (endDate) {
        const endDateObj = Cal.date.parseISODate(endDate);
        if (!endDateObj || (baseDateObj && endDateObj.getTime() < baseDateObj.getTime())) {
          document.getElementById("modal-enddate-error").textContent = "Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu";
          endDatePicker.trigger.setAttribute("aria-invalid", "true");
          ok = false;
          if (!firstErrorInput) firstErrorInput = endDatePicker.trigger;
        } else {
          isMultiDay = true;
        }
      }
      if (!isAllDay) {
        const sMin = Cal.date.parseTime(start);
        const eMin = Cal.date.parseTime(end);
        if (sMin === null) {
          document.getElementById("modal-start-error").textContent = "Giờ bắt đầu không hợp lệ";
          startPicker.trigger.setAttribute("aria-invalid", "true");
          ok = false;
          if (!firstErrorInput) firstErrorInput = startPicker.trigger;
        }
        if (eMin === null) {
          document.getElementById("modal-end-error").textContent = "Giờ kết thúc không hợp lệ";
          endPicker.trigger.setAttribute("aria-invalid", "true");
          ok = false;
          if (!firstErrorInput) firstErrorInput = endPicker.trigger;
        }
        if (sMin !== null && eMin !== null && !isMultiDay && eMin <= sMin) {
          document.getElementById("modal-end-error").textContent = "Giờ kết thúc phải sau giờ bắt đầu";
          endPicker.trigger.setAttribute("aria-invalid", "true");
          ok = false;
          if (!firstErrorInput) firstErrorInput = endPicker.trigger;
        }
      }
      if (description.length > MAX_DESC_LENGTH) {
        document.getElementById(descErrId).textContent = "Mô tả tối đa " + MAX_DESC_LENGTH + " ký tự";
        descInput.setAttribute("aria-invalid", "true");
        ok = false;
        if (!firstErrorInput) firstErrorInput = descInput;
      }

      let recurrence = null;
      const freq = recPicker.value;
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
        if (untilPicker.value === "until") {
          const ud = untilDatePicker.value;
          const udDate = Cal.date.parseISODate(ud);
          if (!udDate) {
            untilErr.textContent = "Ngày kết thúc không hợp lệ";
            untilDatePicker.trigger.setAttribute("aria-invalid", "true");
            ok = false;
            if (!firstErrorInput) firstErrorInput = untilDatePicker.trigger;
          } else if (baseDateObj && udDate.getTime() < baseDateObj.getTime()) {
            untilErr.textContent = "Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu";
            untilDatePicker.trigger.setAttribute("aria-invalid", "true");
            ok = false;
            if (!firstErrorInput) firstErrorInput = untilDatePicker.trigger;
          } else {
            recurrence.until = ud;
          }
        } else if (untilPicker.value === "count") {
          const cnt = parseInt(countInput.value, 10);
          if (!Number.isInteger(cnt) || cnt < 1 || cnt > 999) {
            untilErr.textContent = "Số lần lặp phải từ 1 đến 999";
            countInput.setAttribute("aria-invalid", "true");
            ok = false;
            if (!firstErrorInput) firstErrorInput = countInput;
          } else {
            recurrence.count = cnt;
            recurrence.until = null;
          }
        } else {
          recurrence.until = null;
        }
        if (mode === "edit" && draft.recurrence && Array.isArray(draft.recurrence.exdates) && draft.recurrence.exdates.length > 0) {
          recurrence.exdates = draft.recurrence.exdates.slice();
        }
      }
      if (!ok) {
        if (firstErrorInput) firstErrorInput.focus();
        return;
      }

      const data = { title: title, date: date, endDate: endDate, allDay: isAllDay, start: start, end: end, categoryId: categoryId, description: description, recurrence: recurrence };
      if (mode === "new") {
        const created = Cal.store.createEvent(data);
        if (!created) { showSaveFailure(); return; }
      } else if (showEditScope && editScope === "occurrence") {
        const singleData = Object.assign({}, data, { recurrence: null });
        const created = Cal.store.createEvent(singleData);
        if (!created) { showSaveFailure(); return; }
        const excluded = Cal.store.excludeOccurrence(currentEventId, currentOccDate);
        if (!excluded) {
          Cal.store.deleteEvent(created.id);
          showSaveFailure();
          return;
        }
      } else if (showEditScope && editScope === "following" && currentOccDate !== draft.date) {
        const nextRec = recurrence ? Object.assign({}, recurrence) : null;
        if (nextRec && nextRec.exdates) delete nextRec.exdates;
        const newSeriesData = Object.assign({}, data, { recurrence: nextRec });
        const created = Cal.store.createEvent(newSeriesData);
        if (!created) { showSaveFailure(); return; }
        const prevDay = Cal.date.toISODate(Cal.date.addDays(Cal.date.parseISODate(currentOccDate), -1));
        const trimmedRec = Object.assign({}, existingRec, { until: prevDay });
        const updatedOld = Cal.store.updateEvent(currentEventId, { recurrence: trimmedRec });
        if (updatedOld === null) {
          Cal.store.deleteEvent(created.id);
          showSaveFailure();
          return;
        }
      } else {
        const res = Cal.store.updateEvent(currentEventId, data);
        if (res === null) { showSaveFailure(); return; }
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

    const catPicker = Cal.pickers.createSelect({
      id: "modal-quick-category-input",
      name: "categoryId",
      options: getCats().map(function (c) { return { value: c.id, label: c.name, color: c.color }; }),
      value: "work",
      ariaDescribedBy: "modal-quick-category-error",
      ariaRequired: true
    });
    form.appendChild(createPickerField("Danh m\u1ee5c", catPicker, "modal-quick-category-error"));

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
      const typedTitle = titleInput.value;
      const chosenCat = catPicker.value;
      close();
      Cal.interactions && Cal.interactions.cancelGhost && Cal.interactions.cancelGhost();
      Cal.modal.openNew({ date: date, start: start, end: end, title: typedTitle, categoryId: chosenCat });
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
      const categoryId = catPicker.value;
      let ok = true;
      let firstErrorInput = null;

      if (!title) {
        document.getElementById(titleErrId).textContent = "Tiêu đề không được để trống";
        titleInput.setAttribute("aria-invalid", "true");
        ok = false;
        firstErrorInput = titleInput;
      } else if (title.length > MAX_TITLE_LENGTH) {
        document.getElementById(titleErrId).textContent = "Tiêu đề tối đa " + MAX_TITLE_LENGTH + " ký tự";
        titleInput.setAttribute("aria-invalid", "true");
        ok = false;
        firstErrorInput = titleInput;
      }

      if (!ok) {
        if (firstErrorInput) firstErrorInput.focus();
        return;
      }

      const data = { title: title, date: date, start: start, end: end, categoryId: categoryId, description: "" };
      const created = Cal.store.createEvent(data);
      if (!created) { showSaveFailure(); return; }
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
    if (window.matchMedia && window.matchMedia("(max-width: 768px)").matches) {
      box.style.left = "";
      box.style.top = "";
      box.style.position = "";
      box.style.margin = "";
      return;
    }
    const gap = 8;
    const boxRect = box.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    let left = anchorRect.right + gap;
    let top = anchorRect.top;

    if (left + boxRect.width > viewportWidth - gap) {
      left = anchorRect.left - boxRect.width - gap;
    }
    if (left < gap) left = gap;
    if (left + boxRect.width > viewportWidth - gap) {
      left = Math.max(gap, viewportWidth - boxRect.width - gap);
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

  function openShortcuts() {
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
    box.setAttribute("aria-labelledby", "modal-shortcuts-title");

    const h = document.createElement("h3");
    h.id = "modal-shortcuts-title";
    h.textContent = "Phím tắt nhanh";
    box.appendChild(h);

    const list = document.createElement("div");
    list.className = "shortcuts-list";
    const items = [
      ["T", "Về Hôm nay"],
      ["M", "Chế độ Tháng"],
      ["W", "Chế độ Tuần"],
      ["D", "Chế độ Ngày"],
      ["A", "Chế độ Lịch trình (Agenda)"],
      ["← / K", "Lùi kỳ xem"],
      ["→ / J", "Tiến kỳ xem"],
      ["C", "Tạo sự kiện mới"],
      ["/", "Tìm kiếm sự kiện"],
      ["?", "Mở bảng phím tắt"]
    ];
    items.forEach(function (pair) {
      const row = document.createElement("div");
      row.className = "shortcut-row";
      const k = document.createElement("kbd");
      k.textContent = pair[0];
      const lbl = document.createElement("span");
      lbl.textContent = pair[1];
      row.appendChild(k);
      row.appendChild(lbl);
      list.appendChild(row);
    });
    box.appendChild(list);

    const actions = document.createElement("div");
    actions.className = "modal-actions";
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "btn btn-primary";
    closeBtn.textContent = "Đóng";
    closeBtn.addEventListener("click", close);
    actions.appendChild(closeBtn);
    box.appendChild(actions);

    root.appendChild(backdrop);
    root.appendChild(box);
    setupFocusTrap(box);
    closeBtn.focus();
    root.onkeydown = function (e) {
      if (e.key === "Escape") close();
      else if (e.key === "Tab") handleTabKey(e);
    };
  }

  function openAddCategory() {
    ensureRoot();
    root.classList.remove("hidden");
    root.innerHTML = "";
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    backdrop.addEventListener("click", close);
    const box = document.createElement("div");
    box.className = "modal-box modal-quick";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-labelledby", "modal-cat-title");

    const h = document.createElement("h3");
    h.id = "modal-cat-title";
    h.textContent = "Thêm danh mục mới";
    box.appendChild(h);

    const form = document.createElement("form");
    form.className = "modal-form";
    form.noValidate = true;

    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.id = "modal-new-cat-name";
    nameInput.maxLength = 32;
    nameInput.placeholder = "Vd: Gia đình, Thể thao, Dự án...";
    form.appendChild(createField("Tên danh mục", nameInput, "modal-new-cat-error"));

    const colors = ["#c084fc", "#f472b6", "#fb7185", "#38bdf8", "#34d399", "#facc15", "#fb923c", "#a78bfa"];
    let chosenColor = colors[0];
    const colorWrap = document.createElement("div");
    colorWrap.className = "form-field";
    const colorLab = document.createElement("label");
    colorLab.textContent = "Màu sắc";
    colorWrap.appendChild(colorLab);
    const swatches = document.createElement("div");
    swatches.className = "color-swatches";
    colors.forEach(function (hex, idx) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "color-swatch" + (idx === 0 ? " selected" : "");
      btn.style.background = hex;
      btn.setAttribute("aria-label", "Màu " + hex);
      btn.addEventListener("click", function () {
        chosenColor = hex;
        swatches.querySelectorAll(".color-swatch").forEach(function (s) { s.classList.remove("selected"); });
        btn.classList.add("selected");
      });
      swatches.appendChild(btn);
    });
    colorWrap.appendChild(swatches);
    form.appendChild(colorWrap);

    const actions = document.createElement("div");
    actions.className = "modal-actions";
    const saveBtn = document.createElement("button");
    saveBtn.type = "submit";
    saveBtn.className = "btn btn-primary";
    saveBtn.textContent = "Thêm";
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn";
    cancelBtn.textContent = "Hủy";
    cancelBtn.addEventListener("click", close);
    actions.appendChild(saveBtn);
    actions.appendChild(cancelBtn);
    form.appendChild(actions);

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      const name = nameInput.value.trim();
      if (!name) {
        document.getElementById("modal-new-cat-error").textContent = "Tên danh mục không được để trống";
        nameInput.focus();
        return;
      }
      const created = Cal.store.addCategory({ name: name, color: chosenColor });
      if (!created) { showSaveFailure(); return; }
      close();
      if (Cal.toast) Cal.toast.show("Đã thêm danh mục “" + created.name + "”", { type: "success" });
    });

    box.appendChild(form);
    root.appendChild(backdrop);
    root.appendChild(box);
    setupFocusTrap(box);
    nameInput.focus();
    root.onkeydown = function (e) {
      if (e.key === "Escape") close();
      else if (e.key === "Tab") handleTabKey(e);
    };
  }

  Cal.modal = { openNew: openNew, openView: openView, close: close, openQuick: openQuick, openImport: openImport, openShortcuts: openShortcuts, openAddCategory: openAddCategory };
})();