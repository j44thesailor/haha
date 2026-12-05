(function () {
  "use strict";
  const Cal = (window.Cal = window.Cal || {});

  let root = null;
  let currentEventId = null;
  let mode = "view"; // 'new' | 'view' | 'edit'
  let draft = null;

  function ensureRoot() {
    if (root) return root;
    root = document.createElement("div");
    root.id = "modal-root";
    root.className = "modal-root hidden";
    document.body.appendChild(root);
    return root;
  }

  function close() {
    if (!root) return;
    root.classList.add("hidden");
    root.innerHTML = "";
    currentEventId = null;
    mode = "view";
    draft = null;
  }

  function openNew(prefill) {
    mode = "new";
    currentEventId = null;
    draft = {
      title: "",
      date: prefill.date,
      start: prefill.start,
      end: prefill.end,
      categoryId: "work",
      description: ""
    };
    renderForm();
  }

  function openView(id) {
    const ev = Cal.store.allEvents().find(function (e) { return e.id === id; });
    if (!ev) return;
    mode = "view";
    currentEventId = id;
    draft = Object.assign({}, ev);
    renderView(ev);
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
    const title = document.createElement("h3"); title.textContent = ev.title; box.appendChild(title);
    const meta = document.createElement("div"); meta.className = "modal-meta";
    meta.textContent = ev.date + "  " + ev.start + " – " + ev.end; box.appendChild(meta);
    const cat = document.createElement("div"); cat.className = "modal-cat";
    const c = Cal.store.CATEGORIES.find(function (x) { return x.id === ev.categoryId; });
    cat.textContent = c ? c.name : ev.categoryId;
    if (c) cat.style.color = c.color;
    box.appendChild(cat);
    if (ev.description) {
      const desc = document.createElement("div"); desc.className = "modal-desc"; desc.textContent = ev.description; box.appendChild(desc);
    }
    const actions = document.createElement("div"); actions.className = "modal-actions";
    const editBtn = document.createElement("button"); editBtn.textContent = "Sửa"; editBtn.className = "btn";
    editBtn.addEventListener("click", function () { mode = "edit"; renderForm(); });
    const delBtn = document.createElement("button"); delBtn.textContent = "Xóa"; delBtn.className = "btn btn-danger";
    delBtn.addEventListener("click", function () {
      if (confirm("Xóa sự kiện này?")) {
        Cal.store.deleteEvent(currentEventId);
        close();
      }
    });
    const closeBtn = document.createElement("button"); closeBtn.textContent = "Đóng"; closeBtn.className = "btn";
    closeBtn.addEventListener("click", close);
    actions.appendChild(editBtn); actions.appendChild(delBtn); actions.appendChild(closeBtn);
    box.appendChild(actions);
    root.appendChild(backdrop); root.appendChild(box);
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
    const h = document.createElement("h3");
    h.textContent = mode === "new" ? "Sự kiện mới" : "Sửa sự kiện";
    box.appendChild(h);

    const form = document.createElement("form");
    form.className = "modal-form";
    form.noValidate = true;

    function field(labelText, input) {
      const wrap = document.createElement("div");
      wrap.className = "form-field";
      const lab = document.createElement("label"); lab.textContent = labelText;
      wrap.appendChild(lab);
      wrap.appendChild(input);
      const err = document.createElement("div"); err.className = "form-error"; err.dataset.for = input.name;
      wrap.appendChild(err);
      return wrap;
    }

    const titleInput = document.createElement("input");
    titleInput.type = "text"; titleInput.name = "title"; titleInput.value = draft.title || "";
    form.appendChild(field("Tiêu đề", titleInput));

    const dateInput = document.createElement("input");
    dateInput.type = "date"; dateInput.name = "date"; dateInput.value = draft.date;
    form.appendChild(field("Ngày", dateInput));

    const startInput = document.createElement("input");
    startInput.type = "time"; startInput.name = "start"; startInput.value = draft.start;
    form.appendChild(field("Bắt đầu", startInput));

    const endInput = document.createElement("input");
    endInput.type = "time"; endInput.name = "end"; endInput.value = draft.end;
    form.appendChild(field("Kết thúc", endInput));

    const catSelect = document.createElement("select");
    catSelect.name = "categoryId";
    Cal.store.CATEGORIES.forEach(function (c) {
      const opt = document.createElement("option");
      opt.value = c.id; opt.textContent = c.name;
      if (c.id === draft.categoryId) opt.selected = true;
      catSelect.appendChild(opt);
    });
    form.appendChild(field("Danh mục", catSelect));

    const descInput = document.createElement("textarea");
    descInput.name = "description"; descInput.value = draft.description || "";
    form.appendChild(field("Mô tả", descInput));

    const actions = document.createElement("div"); actions.className = "modal-actions";
    const saveBtn = document.createElement("button"); saveBtn.type = "submit"; saveBtn.textContent = "Lưu"; saveBtn.className = "btn btn-primary";
    const cancelBtn = document.createElement("button"); cancelBtn.type = "button"; cancelBtn.textContent = "Hủy"; cancelBtn.className = "btn";
    cancelBtn.addEventListener("click", function () {
      if (mode === "edit") { mode = "view"; renderView(Cal.store.allEvents().find(function (e) { return e.id === currentEventId; })); }
      else close();
    });
    actions.appendChild(saveBtn); actions.appendChild(cancelBtn);
    form.appendChild(actions);

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      // clear errors
      form.querySelectorAll(".form-error").forEach(function (el) { el.textContent = ""; });
      const title = titleInput.value.trim();
      const date = dateInput.value;
      const start = startInput.value;
      const end = endInput.value;
      const categoryId = catSelect.value;
      const description = descInput.value;
      let ok = true;
      if (!title) { form.querySelector('[data-for="title"]').textContent = "Tiêu đề không được để trống"; ok = false; }
      const sMin = Cal.date.parseTime(start);
      const eMin = Cal.date.parseTime(end);
      if (sMin === null) { form.querySelector('[data-for="start"]').textContent = "Giờ bắt đầu không hợp lệ"; ok = false; }
      if (eMin === null) { form.querySelector('[data-for="end"]').textContent = "Giờ kết thúc không hợp lệ"; ok = false; }
      if (sMin !== null && eMin !== null && eMin <= sMin) { form.querySelector('[data-for="end"]').textContent = "Giờ kết thúc phải sau giờ bắt đầu"; ok = false; }
      if (!Cal.date.parseISODate(date)) { form.querySelector('[data-for="date"]').textContent = "Ngày không hợp lệ"; ok = false; }
      if (!ok) return;
      const data = { title: title, date: date, start: start, end: end, categoryId: categoryId, description: description };
      if (mode === "new") {
        Cal.store.createEvent(data);
       } else {
         const res = Cal.store.updateEvent(currentEventId, data);
         if (res === null) {
           // show error
           const err = form.querySelector('[data-for="title"]') || form;
           // Use a generic alert? Requirement: hiển thị lỗi. Use alert.
            if (typeof Cal.toast !== "undefined") Cal.toast.show("Không lưu được: dữ liệu không hợp lệ", { type: "error" });
           return;
         }
       }
       close();
    });

    box.appendChild(form);
    root.appendChild(backdrop); root.appendChild(box);

    // keyboard
    root.onkeydown = function (e) { if (e.key === "Escape") close(); };
  }

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && root && !root.classList.contains("hidden")) close();
  });

  function openQuick(options) {
    const { date, start, end, anchorRect, dateLabel } = options;
    mode = "quick";
    currentEventId = null;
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

    const h = document.createElement("h3");
    h.textContent = "Sự kiện mới";
    box.appendChild(h);

    const meta = document.createElement("div");
    meta.className = "modal-meta";
    meta.textContent = dateLabel;
    box.appendChild(meta);

    const form = document.createElement("form");
    form.className = "modal-form";
    form.noValidate = true;

    function field(labelText, input) {
      const wrap = document.createElement("div");
      wrap.className = "form-field";
      const lab = document.createElement("label");
      lab.textContent = labelText;
      wrap.appendChild(lab);
      wrap.appendChild(input);
      const err = document.createElement("div");
      err.className = "form-error";
      err.dataset.for = input.name;
      wrap.appendChild(err);
      return wrap;
    }

    const titleInput = document.createElement("input");
    titleInput.type = "text";
    titleInput.name = "title";
    titleInput.placeholder = "Thêm tiêu đề";
    titleInput.value = "";
    form.appendChild(field("Tiêu đề", titleInput));

    const catSelect = document.createElement("select");
    catSelect.name = "categoryId";
    Cal.store.CATEGORIES.forEach(function (c) {
      const opt = document.createElement("option");
      opt.value = c.id;
      opt.textContent = c.name;
      if (c.id === "work") opt.selected = true;
      catSelect.appendChild(opt);
    });
    form.appendChild(field("Danh mục", catSelect));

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
      const title = titleInput.value.trim();
      const categoryId = catSelect.value;
      const finalTitle = title || "(Không có tiêu đề)";
      const data = { title: finalTitle, date: date, start: start, end: end, categoryId: categoryId, description: "" };
      Cal.store.createEvent(data);
      close();
      Cal.interactions && Cal.interactions.cancelGhost && Cal.interactions.cancelGhost();
    });

    box.appendChild(form);
    root.appendChild(backdrop);
    root.appendChild(box);

    positionQuickPopover(box, anchorRect);

    titleInput.focus();

    root.onkeydown = function (e) {
      if (e.key === "Escape") {
        close();
        Cal.interactions && Cal.interactions.cancelGhost && Cal.interactions.cancelGhost();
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
    const h = document.createElement("h3"); h.textContent = "Nhập JSON"; box.appendChild(h);
    const stats = document.createElement("div");
    stats.className = "modal-meta";
    stats.textContent = (info.fileName || "") + " — tổng: " + (info.total||0) + ", hợp lệ: " + (info.valid||0) + ", sai: " + (info.invalid||0) + ", trùng id: " + (info.duplicates||0);
    box.appendChild(stats);
    const actions = document.createElement("div"); actions.className = "modal-actions";
    const mergeBtn = document.createElement("button"); mergeBtn.textContent = "Gộp"; mergeBtn.className = "btn btn-primary";
    mergeBtn.addEventListener("click", function () { close(); if (typeof info.onMerge === "function") info.onMerge(); });
    const replaceBtn = document.createElement("button"); replaceBtn.textContent = "Thay thế (xóa " + (info.existingCount||0) + " sự kiện hiện có)"; replaceBtn.className = "btn btn-danger";
    if ((info.valid||0) === 0) replaceBtn.disabled = true;
    replaceBtn.addEventListener("click", function () { close(); if (typeof info.onReplace === "function") info.onReplace(); });
    const cancelBtn = document.createElement("button"); cancelBtn.textContent = "Hủy"; cancelBtn.className = "btn";
    cancelBtn.addEventListener("click", function () { close(); if (typeof info.onCancel === "function") info.onCancel(); });
    actions.appendChild(mergeBtn); actions.appendChild(replaceBtn); actions.appendChild(cancelBtn);
    box.appendChild(actions);
    root.appendChild(backdrop); root.appendChild(box);
    root.onkeydown = function (e) { if (e.key === "Escape") { close(); if (typeof info.onCancel === "function") info.onCancel(); } };
    mergeBtn.focus();
  }
  Cal.modal = { openNew: openNew, openView: openView, close: close, openQuick: openQuick, openImport: openImport };
})();