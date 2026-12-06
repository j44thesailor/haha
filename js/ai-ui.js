(function () {
  "use strict";
  const Cal = (window.Cal = window.Cal || {});

  const WD_SHORT = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
  let hooks = {};
  let history = [];   // các lượt chat gần nhất, để AI hiểu câu trả lời làm rõ
  let busy = false;
  let pending = null; // kết quả AI đang chờ xác nhận
  let panel, input, sendBtn, form;

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function fmtDate(iso) {
    const d = Cal.date.parseISODate(iso);
    return new Intl.DateTimeFormat("vi-VN", { weekday: "short", day: "2-digit", month: "2-digit" }).format(d);
  }
  function fmtDateFull(iso) {
    const d = Cal.date.parseISODate(iso);
    return new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
  }

  function recurrenceLabel(r) {
    if (!r) return "";
    let s;
    if (r.freq === "daily") s = r.interval > 1 ? "mỗi " + r.interval + " ngày" : "hằng ngày";
    else if (r.freq === "monthly") s = r.interval > 1 ? "mỗi " + r.interval + " tháng" : "hằng tháng";
    else {
      const days = (r.byWeekdays || []).slice().sort(function (a, b) { return ((a + 6) % 7) - ((b + 6) % 7); })
        .map(function (w) { return WD_SHORT[w]; }).join(", ");
      s = (r.interval > 1 ? "mỗi " + r.interval + " tuần" : "hằng tuần") + (days ? " (" + days + ")" : "");
    }
    if (r.until) s += ", đến " + fmtDateFull(r.until);
    return "↻ " + s;
  }

  function catColor(id) {
    const c = Cal.store.CATEGORIES.filter(function (x) { return x.id === id; })[0];
    return c ? c.color : "#8b7bff";
  }

  // ---------- Panel ----------
  function showPanel(node) {
    panel.textContent = "";
    panel.appendChild(node);
    panel.classList.remove("hidden");
  }
  function hidePanel() {
    panel.classList.add("hidden");
    panel.textContent = "";
    pending = null;
  }

  function renderMessage(text, type, extraBtn) {
    const box = el("div", "ai-msg ai-msg-" + (type || "info"));
    box.appendChild(el("span", "ai-msg-text", text));
    const actions = el("div", "ai-actions");
    if (extraBtn) actions.appendChild(extraBtn);
    const close = el("button", "btn", "Đóng");
    close.type = "button";
    close.addEventListener("click", hidePanel);
    actions.appendChild(close);
    box.appendChild(actions);
    showPanel(box);
  }

  function renderPreview(result) {
    pending = result;
    const box = el("div", "ai-preview");
    if (result.reply) box.appendChild(el("div", "ai-note", "✦ " + result.reply));
    const list = el("ul", "ai-events");
    result.events.forEach(function (ev, i) {
      const li = el("li", "ai-event");
      const dot = el("span", "cat-dot");
      dot.style.setProperty("--cat", catColor(ev.categoryId));
      li.appendChild(dot);
      const main = el("div", "ai-event-main");
      main.appendChild(el("div", "ai-event-title", ev.title));
      let when = fmtDate(ev.date) + " · " + ev.start + "–" + ev.end;
      const rl = recurrenceLabel(ev.recurrence);
      if (rl) when += " · " + rl;
      main.appendChild(el("div", "ai-event-when", when));
      const conf = result.conflicts && result.conflicts[i];
      if (conf && conf.length) {
        const txt = "⚠ trùng: " + conf.map(function (c) { return c.title + " (" + fmtDate(c.date) + ")"; }).join(", ");
        main.appendChild(el("div", "ai-event-conflict", txt));
      }
      li.appendChild(main);
      list.appendChild(li);
    });
    box.appendChild(list);
    if (result.dropped > 0) box.appendChild(el("div", "ai-note ai-note-warn", "Bỏ qua " + result.dropped + " mục AI trả về không hợp lệ."));
    const actions = el("div", "ai-actions");
    const ok = el("button", "btn btn-primary", "Thêm " + result.events.length + " sự kiện");
    ok.type = "button";
    ok.addEventListener("click", apply);
    const no = el("button", "btn", "Hủy");
    no.type = "button";
    no.addEventListener("click", function () { history = []; hidePanel(); input.focus(); });
    actions.appendChild(ok);
    actions.appendChild(no);
    box.appendChild(actions);
    showPanel(box);
    ok.focus();
  }

  function renderSettings(note) {
    const cur = Cal.store.getAISettings();
    const box = el("form", "ai-settings");
    box.setAttribute("aria-label", "Cài đặt AI");
    if (note) box.appendChild(el("div", "ai-note ai-note-warn", note));

    function field(labelText, control) {
      const wrap = el("label", "ai-field");
      wrap.appendChild(el("span", "ai-field-label", labelText));
      wrap.appendChild(control);
      return wrap;
    }
    const provider = document.createElement("select");
    Object.keys(Cal.ai.PRESETS).forEach(function (k) {
      const o = document.createElement("option");
      o.value = k; o.textContent = Cal.ai.PRESETS[k].label;
      if (k === cur.provider) o.selected = true;
      provider.appendChild(o);
    });
    const baseUrl = el("input"); baseUrl.type = "text"; baseUrl.autocomplete = "off"; baseUrl.spellcheck = false;
    const model = el("input"); model.type = "text"; model.autocomplete = "off"; model.spellcheck = false;
    const key = el("input"); key.type = "password"; key.autocomplete = "off"; key.spellcheck = false;
    key.placeholder = "dán API key vào đây";
    baseUrl.value = cur.baseUrl || Cal.ai.PRESETS[cur.provider].baseUrl;
    model.value = cur.model || Cal.ai.PRESETS[cur.provider].model;
    key.value = cur.apiKey;
    provider.addEventListener("change", function () {
      const p = Cal.ai.PRESETS[provider.value];
      baseUrl.value = p.baseUrl; model.value = p.model;
    });

    box.appendChild(field("Nhà cung cấp", provider));
    box.appendChild(field("Base URL", baseUrl));
    box.appendChild(field("Model", model));
    box.appendChild(field("API key", key));
    box.appendChild(el("div", "ai-note", "Key chỉ lưu trong trình duyệt này (không nằm trong file xuất JSON) và gửi thẳng tới nhà cung cấp. Dùng key cá nhân/free, đừng dùng key nhạy cảm."));

    const actions = el("div", "ai-actions");
    const save = el("button", "btn btn-primary", "Lưu"); save.type = "submit";
    const cancel = el("button", "btn", "Đóng"); cancel.type = "button";
    cancel.addEventListener("click", hidePanel);
    actions.appendChild(save); actions.appendChild(cancel);
    box.appendChild(actions);
    box.addEventListener("submit", function (e) {
      e.preventDefault();
      const ok = Cal.store.setAISettings({ provider: provider.value, baseUrl: baseUrl.value, model: model.value, apiKey: key.value });
      if (!ok) { Cal.toast.show("Không lưu được cài đặt AI (bộ nhớ trình duyệt).", { type: "error" }); return; }
      Cal.toast.show("Đã lưu cài đặt AI", { type: "success" });
      hidePanel();
      input.focus();
    });
    showPanel(box);
    (key.value ? provider : key).focus();
  }

  function settingsBtn(label) {
    const b = el("button", "btn", label || "Mở cài đặt");
    b.type = "button";
    b.addEventListener("click", function () { renderSettings(); });
    return b;
  }

  // ---------- Actions ----------
  function setBusy(v) {
    busy = v;
    input.disabled = v;
    sendBtn.disabled = v;
    sendBtn.textContent = v ? "…" : "Gửi";
  }

  async function submit() {
    if (busy) return;
    const text = input.value.trim();
    if (!text) return;
    if (Cal.store.isReadOnly()) { renderMessage("Lịch đang ở chế độ chỉ đọc, không thêm được sự kiện.", "error"); return; }
    const settings = Cal.store.getAISettings();
    if (!settings.apiKey) { renderSettings("Cần API key trước khi dùng trợ lý AI."); return; }

    setBusy(true);
    pending = null;
    showPanel(el("div", "ai-msg ai-msg-info", "Đang xếp lịch…"));
    try {
      const result = await Cal.ai.plan(text, history, new Date(), settings);
      history.push({ role: "user", content: text });
      history.push({ role: "assistant", content: result.assistantRaw });
      history = history.slice(-8);
      input.value = "";
      if (result.events.length === 0) {
        renderMessage(result.reply || "Mình chưa hiểu bạn muốn xếp gì. Thử nói rõ ngày và giờ nhé.", "info");
      } else {
        renderPreview(result);
      }
    } catch (e) {
      const needSettings = e && (e.code === "auth" || e.code === "no_key" || e.code === "no_config" || e.code === "model");
      renderMessage((e && e.message) || "Có lỗi khi gọi AI.", "error", needSettings ? settingsBtn() : null);
    } finally {
      setBusy(false);
      if (pending === null) input.focus();
    }
  }

  function apply() {
    if (!pending) return;
    const created = [];
    pending.events.forEach(function (ev) {
      const c = Cal.store.createEvent(ev);
      if (c) created.push(c);
    });
    const total = pending.events.length;
    const firstDate = pending.events[0].date;
    history = [];
    hidePanel();
    if (created.length === 0) {
      const quota = Cal.store.lastSaveReason() === "quota";
      Cal.toast.show(quota ? "Không lưu được: bộ nhớ trình duyệt đã đầy." : "Không thêm được sự kiện nào.", { type: "error" });
      return;
    }
    if (hooks.onNavigate) hooks.onNavigate(firstDate);
    const msg = created.length === total ? "Đã thêm " + total + " sự kiện" : "Đã thêm " + created.length + "/" + total + " sự kiện";
    Cal.toast.show(msg, {
      type: created.length === total ? "success" : "error",
      actionLabel: "Hoàn tác",
      timeout: 12000,
      onAction: function () { created.forEach(function (c) { Cal.store.deleteEvent(c.id); }); }
    });
    input.focus();
  }

  function init(h) {
    hooks = h || {};
    panel = document.getElementById("ai-panel");
    input = document.getElementById("ai-input");
    sendBtn = document.getElementById("ai-send");
    form = document.getElementById("ai-form");
    if (!panel || !input || !sendBtn || !form) return;
    form.addEventListener("submit", function (e) { e.preventDefault(); submit(); });
    document.getElementById("ai-settings").addEventListener("click", function () { renderSettings(); });
    panel.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { e.stopPropagation(); hidePanel(); input.focus(); }
    });
  }

  Cal.aiUI = { init: init, recurrenceLabel: recurrenceLabel };
})();
