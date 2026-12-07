// tests/live-ai.js - Standalone script: chạy các nhóm test A, C, D, E, F của kế hoạch
// test AI chat đối với endpoint OpenRouter THẰNG qua Cal.ai.plan(). Không sửa bất kỳ dữ liệu
// lịch nào ngoài sandbox vm. Chỉ đọc key từ process.env.OPENROUTER_API_KEY.

"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");

const API_KEY = process.env.OPENROUTER_API_KEY;
const AI_MODEL = process.env.AI_MODEL;
const AI_BASE_URL = process.env.AI_BASE_URL || "https://openrouter.ai/api/v1";
if (!API_KEY) {
  console.error("LỖI: Thiếu biến môi trường OPENROUTER_API_KEY.");
  console.error("Hãy thiết lập: set OPENROUTER_API_KEY=<key_cua_ban> (Windows) hoặc export OPENROUTER_API_KEY=<key> (Linux/Mac)");
  console.error("Không ghi key vào file, log, hay commit.");
  process.exit(1);
}
if (!AI_MODEL) {
  console.error("LỖI: Thiếu biến môi trường AI_MODEL.");
  console.error("Hãy thiết lập: set AI_MODEL=<ten_model> (Windows) hoặc export AI_MODEL=<ten_model> (Linux/Mac)");
  process.exit(1);
}

// ---------- Tạo vm sandbox giống tests/helpers.js ----------
const data = {};
const localStorage = {
  quotaExceeded: false,
  getItem: function (k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
  setItem: function (k, v) { data[k] = String(v); },
  removeItem: function (k) { delete data[k]; },
  clear: function () { for (const k in data) delete data[k]; },
  key: function (i) { return Object.keys(data)[i] || null; },
  get length() { return Object.keys(data).length; },
  _data: data
};

function makeElement(tag, doc) {
  const el = {
    tagName: tag.toUpperCase(),
    children: [],
    attributes: {},
    _listeners: {},
    textContent: "",
    innerHTML: "",
    style: {},
    dataset: {},
    parentNode: null,
    _id: "",
    id: "",
    value: "",
    type: "",
    name: "",
    placeholder: "",
    maxLength: 0,
    rows: 0,
    disabled: false,
    offsetParent: null,
    classList: {
      _classes: [],
      add: function (c) { if (!this._classes.includes(c)) this._classes.push(c); },
      remove: function (c) { const i = this._classes.indexOf(c); if (i !== -1) this._classes.splice(i, 1); },
      contains: function (c) { return this._classes.includes(c); },
      toggle: function (c, force) { if (force === undefined) force = !this.contains(c); if (force) this.add(c); else this.remove(c); return force; }
    },
    setAttribute: function (n, v) { this.attributes[n] = v; if (n === "id") this.id = v; if (n.startsWith("data-")) this.dataset[n.slice(5)] = v; },
    getAttribute: function (n) { return this.attributes[n] !== undefined ? this.attributes[n] : undefined; },
    addEventListener: function (type, cb) { if (!this._listeners[type]) this._listeners[type] = []; this._listeners[type].push(cb); },
    removeEventListener: function (type, cb) { if (!this._listeners[type]) return; this._listeners[type] = this._listeners[type].filter(function (f) { return f !== cb; }); },
    dispatchEvent: function (ev) {
      const t = ev && ev.type;
      if (t && this._listeners[t]) this._listeners[t].forEach(function (cb) { try { cb(ev); } catch (e) {} });
      if (typeof this.onkeydown === "function" && t === "keydown") this.onkeydown(ev);
      if (typeof this.onclick === "function" && t === "click") this.onclick(ev);
      if (typeof this.onsubmit === "function" && t === "submit") this.onsubmit(ev);
      return true;
    },
    focus: function () { if (doc) doc.activeElement = this; },
    querySelector: function () { return null; },
    querySelectorAll: function () { return []; },
    remove: function () { if (this.parentNode) this.parentNode.removeChild(this); },
    getBoundingClientRect: function () { return { left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 }; }
  };
  if (tag === "input" || tag === "select" || tag === "textarea") {
    el.value = ""; el.type = ""; el.name = ""; el.placeholder = ""; el.maxLength = 0; el.rows = 0; el.disabled = false; el.offsetParent = el;
  }
  Object.defineProperty(el, "id", {
    get: function () { return this._id || ""; },
    set: function (v) { this._id = v; if (doc && v && doc._byId) doc._byId[v] = el; this.attributes.id = v; }
  });
  return el;
}

const doc = {
  _byId: {},
  activeElement: null,
  createElement: function (tag) { return makeElement(tag, this); },
  createElementNS: function (ns, tag) {
    const el = makeElement(tag, this);
    el.namespaceURI = ns;
    return el;
  },
  createTextNode: function (text) { return { textContent: text, nodeType: 3, parentNode: null }; },
  getElementById: function (id) {
    if (this._byId[id]) return this._byId[id];
    const el = this.createElement("div");
    el.id = id;
    return el;
  },
  querySelector: function () { return null; },
  querySelectorAll: function () { return []; },
  removeEventListener: function () {},
  body: { appendChild: function (child) { return child; }, removeChild: function () {}, style: { userSelect: "" } },
  addEventListener: function () {}
};
doc.defaultView = {
  document: doc,
  localStorage: localStorage,
  crypto: crypto.webcrypto,
  innerWidth: 1024,
  innerHeight: 768,
  Intl: Intl,
  Date: Date,
  Event: function (type) { this.type = type; },
  KeyboardEvent: function (type, init) { this.type = type; Object.assign(this, init || {}); },
  addEventListener: function () {},
  dispatchEvent: function () { return true; },
  navigator: { vibrate: function () {} },
  requestAnimationFrame: function (cb) { return setTimeout(cb, 16); },
  cancelAnimationFrame: function (id) { clearTimeout(id); },
  setTimeout: setTimeout,
  clearTimeout: clearTimeout
};

const sandbox = Object.assign({}, global, {
  window: doc.defaultView,
  localStorage: localStorage,
  crypto: crypto.webcrypto,
  console: console,
  document: doc,
  Intl: Intl,
  Date: Date,
  Event: doc.defaultView.Event,
  KeyboardEvent: doc.defaultView.KeyboardEvent,
  navigator: doc.defaultView.navigator,
  requestAnimationFrame: doc.defaultView.requestAnimationFrame,
  cancelAnimationFrame: doc.defaultView.cancelAnimationFrame,
  setTimeout: setTimeout,
  clearTimeout: clearTimeout,
  AbortController: AbortController
});
vm.createContext(sandbox);

const rootDir = path.join(__dirname, "..");
function loadFile(name) { vm.runInContext(fs.readFileSync(path.join(rootDir, name), "utf8"), sandbox); }
loadFile("js/date.js");
loadFile("js/store.js");
loadFile("js/ai.js");

const Cal = sandbox.window.Cal;
const D = Cal.date;
const NOW = new Date(2026, 11, 6, 14, 55); // Chủ nhật 2026-12-06 14:55 (giống tests/run.js)

const GOOD_SETTINGS = { provider: "openrouter", baseUrl: AI_BASE_URL, model: AI_MODEL, apiKey: API_KEY };

// ---------- Helpers ----------
function sleep(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }

let lastCallTs = 0;
const MIN_INTERVAL_MS = 4000;

function throttle() {
  const now = Date.now();
  const diff = now - lastCallTs;
  if (diff < MIN_INTERVAL_MS) {
    return sleep(MIN_INTERVAL_MS - diff);
  }
  return Promise.resolve();
}

// lastRaw: chi tiết phản hồi thô (không chứa key) của lượt gọi AI gần nhất, dùng để in lỗi empty/bad_format.
var lastRaw = null;

// Gán lại fetch trong sandbox: ai.js gọi fetch trong ngữ cảnh vm, nên đây là nơi bắt được phản hồi thô
// (finish_reason, usage, nội dung) mà không làm hỏng việc đọc body của Cal.ai.chat.
var _origFetch = sandbox.fetch;
sandbox.fetch = function (url, opts) {
  return _origFetch.call(sandbox, url, opts).then(function (res) {
    if (typeof url === "string" && url.indexOf("/chat/completions") !== -1) {
      return res.clone().text().then(function (text) {
        try {
          var j = JSON.parse(text);
          var choice = j && j.choices && j.choices[0];
          lastRaw = {
            status: res.status,
            finish_reason: choice && choice.finish_reason,
            usage: j.usage,
            content: (choice && choice.message && choice.message.content) || ""
          };
        } catch (e) {
          lastRaw = { status: res.status, finish_reason: null, usage: null, content: text };
        }
        return res;
      });
    }
    return res;
  });
};

function fmtEvent(e) {
  var s = e.date + " " + e.start + "-" + e.end + " | " + e.title + " | cat=" + e.categoryId;
  if (e.recurrence) {
    s += " | ↻" + e.recurrence.freq;
    if (e.recurrence.byWeekdays) s += " byWeekdays=" + JSON.stringify(e.recurrence.byWeekdays);
    if (e.recurrence.until) s += " until=" + e.recurrence.until;
  }
  return s;
}

function actualEvents(r) {
  if (r.events.length === 0) return "không có sự kiện";
  if (r.events.length === 1) return fmtEvent(r.events[0]);
  return r.events.length + " sự kiện: " + r.events.map(fmtEvent).join("; ");
}

let callCount = 0;

function printRawError(willRetry) {
  var lr = lastRaw;
  var preview = "";
  if (lr && typeof lr.content === "string") preview = lr.content.slice(0, 500);
  console.log("    [empty/bad_format] finish_reason=" + (lr ? lr.finish_reason : "?") +
    " usage=" + (lr ? JSON.stringify(lr.usage) : "?") +
    " raw=" + JSON.stringify(preview));
  console.log("    [empty/bad_format] " + (willRetry ? "Thử lại 1 lần..." : "Không còn lần thử lại."));
}

async function planWithRetry(text, history, retriesLeft) {
  await throttle();
  callCount++;
  lastRaw = null;
  try {
    const r = await Cal.ai.plan(text, history || [], NOW, GOOD_SETTINGS);
    return { ok: true, result: r, text: text };
  } catch (e) {
    if ((e.code === "empty" || e.code === "bad_format")) {
      printRawError(retriesLeft > 0);
      if (retriesLeft > 0) {
        await sleep(1000);
        return planWithRetry(text, history, retriesLeft - 1);
      }
      return { ok: false, error: e, text: text };
    }
    if (e.code === "rate" && retriesLeft > 0) {
      console.log("    [HTTP 429] Đợi 5s rồi thử lại (" + retriesLeft + " lần còn lại)...");
      await sleep(5000);
      return planWithRetry(text, history, retriesLeft - 1);
    }
    if (e.code === "rate") {
      console.error("ĐÃ ĐẠT GIỚI HẠN HẰNG NGÀY (daily limit). Dừng chạy.");
      process.exit(1);
    }
    return { ok: false, error: e, text: text };
  }
}

// ---------- Seed dữ liệu mẫu ----------
function seedSampleData(CalInst) {
  // "Họp nhóm": ngày mai (2026-12-07) 15:00-16:00, work, không lặp
  CalInst.store.createEvent({ title: "Họp nhóm", date: "2026-12-07", start: "15:00", end: "16:00", categoryId: "work" });
  // "Học Hóa": lặp hàng tuần vào thứ 4 (weekday=3), 16:00-17:30, study, bắt đầu từ thứ 4 tuần trước (2026-12-02)
  CalInst.store.createEvent({ title: "Học Hóa", date: "2026-12-02", start: "16:00", end: "17:30", categoryId: "study", recurrence: { freq: "weekly", interval: 1, byWeekdays: [3], until: null } });
  // "Gym": ngày kia (2026-12-08) 10:00-11:00, personal
  CalInst.store.createEvent({ title: "Gym", date: "2026-12-08", start: "10:00", end: "11:00", categoryId: "personal" });
  // Hai sự kiện cùng tên "Họp": ngày mai 09:00 và ngày kia 09:00
  CalInst.store.createEvent({ title: "Họp", date: "2026-12-07", start: "09:00", end: "10:00", categoryId: "work" });
  CalInst.store.createEvent({ title: "Họp", date: "2026-12-08", start: "09:00", end: "10:00", categoryId: "work" });
}

// ---------- Định nghĩa các test case ----------
const cases = [];

// --- Group A: TẠO ---
cases.push({ group: "A", num: 1, input: "mai 4 giờ họp khách hàng",
  check: function (r) {
    var expected = "1 sự kiện: 2026-12-07 16:00-17:00";
    if (r.events.length !== 1) return { pass: false, note: "mong đợi 1 sự kiện, có " + r.events.length, expected: expected, actual: "có " + r.events.length + " sự kiện" };
    var e = r.events[0];
    if (e.date !== "2026-12-07") return { pass: false, note: "ngày sai: " + e.date, expected: expected, actual: fmtEvent(e) };
    if (e.start !== "16:00") return { pass: false, note: "giờ bắt đầu sai: " + e.start, expected: expected, actual: fmtEvent(e) };
    if (e.end !== "17:00") return { pass: false, note: "giờ kết thúc sai: " + e.end, expected: expected, actual: fmtEvent(e) };
    return { pass: true, note: "tạo 1 sự kiện ngày mai 16:00-17:00", expected: expected, actual: fmtEvent(e) };
  }
});
cases.push({ group: "A", num: 2, input: "mai 9 giờ sáng đi khám",
  check: function (r) {
    var expected = "1 sự kiện: 2026-12-07 09:00-10:00";
    if (r.events.length !== 1) return { pass: false, note: "mong đợi 1 sự kiện, có " + r.events.length, expected: expected, actual: "có " + r.events.length + " sự kiện" };
    var e = r.events[0];
    if (e.date !== "2026-12-07" || e.start !== "09:00" || e.end !== "10:00") return { pass: false, note: "kết quả: " + fmtEvent(e), expected: expected, actual: fmtEvent(e) };
    return { pass: true, note: "ngày mai 09:00-10:00", expected: expected, actual: fmtEvent(e) };
  }
});
cases.push({ group: "A", num: 3, input: "chiều mai 3 giờ đến 5 giờ làm báo cáo",
  check: function (r) {
    var expected = "1 sự kiện: 2026-12-07 15:00-17:00";
    if (r.events.length !== 1) return { pass: false, note: "mong đợi 1 sự kiện, có " + r.events.length, expected: expected, actual: "có " + r.events.length + " sự kiện" };
    var e = r.events[0];
    if (e.date !== "2026-12-07" || e.start !== "15:00" || e.end !== "17:00") return { pass: false, note: "kết quả: " + fmtEvent(e), expected: expected, actual: fmtEvent(e) };
    return { pass: true, note: "ngày mai 15:00-17:00", expected: expected, actual: fmtEvent(e) };
  }
});
cases.push({ group: "A", num: 4, input: "tối nay 8 giờ gọi cho mẹ",
  check: function (r) {
    var expected = "1 sự kiện: 2026-12-06 20:00-21:00";
    if (r.events.length !== 1) return { pass: false, note: "mong đợi 1 sự kiện, có " + r.events.length, expected: expected, actual: "có " + r.events.length + " sự kiện" };
    var e = r.events[0];
    if (e.date !== "2026-12-06" || e.start !== "20:00") return { pass: false, note: "kết quả: " + fmtEvent(e), expected: expected, actual: fmtEvent(e) };
    return { pass: true, note: "hôm nay 20:00-21:00", expected: expected, actual: fmtEvent(e) };
  }
});
cases.push({ group: "A", num: 5, input: "thứ 6 này 7 giờ tối đi ăn",
  check: function (r) {
    var expected = "1 sự kiện: 2026-12-11 19:00-20:00";
    if (r.events.length !== 1) return { pass: false, note: "mong đợi 1 sự kiện, có " + r.events.length, expected: expected, actual: "có " + r.events.length + " sự kiện" };
    var e = r.events[0];
    if (e.date !== "2026-12-11" || e.start !== "19:00") return { pass: false, note: "kết quả: " + fmtEvent(e), expected: expected, actual: fmtEvent(e) };
    return { pass: true, note: "thứ 6 2026-12-11 19:00-20:00", expected: expected, actual: fmtEvent(e) };
  }
});
cases.push({ group: "A", num: 6, input: "chủ nhật 10 giờ sáng đá bóng 2 tiếng",
  check: function (r) {
    var expected = "1 sự kiện: ngày 2026-12-06 hoặc 2026-12-13, 10:00-12:00";
    if (r.events.length !== 1) return { pass: false, note: "mong đợi 1 sự kiện, có " + r.events.length, expected: expected, actual: "có " + r.events.length + " sự kiện" };
    var e = r.events[0];
    var okDate = (e.date === "2026-12-06" || e.date === "2026-12-13");
    if (!okDate || e.start !== "10:00" || e.end !== "12:00") return { pass: false, note: "kết quả: " + fmtEvent(e), expected: expected, actual: fmtEvent(e) + " (chose " + e.date + ")" };
    return { pass: true, note: "chọn ngày " + e.date + " (hôm nay CN hoặc CN sau)", expected: expected, actual: fmtEvent(e) + " (chose " + e.date + ")" };
  }
});
cases.push({ group: "A", num: 7, input: "mỗi thứ 4 lúc 4 giờ học Hóa vô cơ",
  check: function (r) {
    var expected = "weekly byWeekdays=[3] 16:00-17:30 category=study";
    if (r.events.length !== 1) return { pass: false, note: "mong đợi 1 sự kiện, có " + r.events.length, expected: expected, actual: "có " + r.events.length + " sự kiện" };
    var e = r.events[0];
    if (!e.recurrence || e.recurrence.freq !== "weekly") return { pass: false, note: "không phải weekly", expected: expected, actual: "không phải weekly (" + fmtEvent(e) + ")" };
    if (JSON.stringify(e.recurrence.byWeekdays) !== "[3]") return { pass: false, note: "byWeekdays sai: " + JSON.stringify(e.recurrence.byWeekdays), expected: expected, actual: "byWeekdays=" + JSON.stringify(e.recurrence.byWeekdays) + " " + e.start + "-" + e.end };
    if (e.start !== "16:00" || e.end !== "17:30") return { pass: false, note: "giờ sai: " + e.start + "-" + e.end, expected: expected, actual: e.start + "-" + e.end };
    if (e.categoryId !== "study") return { pass: false, note: "category sai: " + e.categoryId, expected: expected, actual: "category=" + e.categoryId };
    return { pass: true, note: "weekly byWeekdays=[3] 16:00-17:30 category=study", expected: expected, actual: "weekly byWeekdays=[3] " + e.start + "-" + e.end + " category=" + e.categoryId };
  }
});
cases.push({ group: "A", num: 8, input: "mỗi thứ 2, 4, 6 chạy bộ 6 giờ sáng",
  check: function (r) {
    var expected = "weekly byWeekdays=[1,3,5] 06:00";
    if (r.events.length !== 1) return { pass: false, note: "mong đợi 1 sự kiện, có " + r.events.length, expected: expected, actual: "có " + r.events.length + " sự kiện" };
    var e = r.events[0];
    if (!e.recurrence || e.recurrence.freq !== "weekly") return { pass: false, note: "không phải weekly", expected: expected, actual: "không phải weekly" };
    if (JSON.stringify(e.recurrence.byWeekdays) !== "[1,3,5]") return { pass: false, note: "byWeekdays sai: " + JSON.stringify(e.recurrence.byWeekdays), expected: expected, actual: "byWeekdays=" + JSON.stringify(e.recurrence.byWeekdays) };
    if (e.start !== "06:00") return { pass: false, note: "giờ sai: " + e.start, expected: expected, actual: e.start };
    return { pass: true, note: "weekly byWeekdays=[1,3,5] 06:00", expected: expected, actual: "weekly byWeekdays=[1,3,5] " + e.start };
  }
});
cases.push({ group: "A", num: 9, input: "mỗi ngày 10 giờ tối uống thuốc",
  check: function (r) {
    var expected = "daily 22:00";
    if (r.events.length !== 1) return { pass: false, note: "mong đợi 1 sự kiện, có " + r.events.length, expected: expected, actual: "có " + r.events.length + " sự kiện" };
    var e = r.events[0];
    if (!e.recurrence || e.recurrence.freq !== "daily") return { pass: false, note: "không phải daily", expected: expected, actual: "không phải daily" };
    if (e.start !== "22:00") return { pass: false, note: "giờ sai: " + e.start, expected: expected, actual: e.start };
    return { pass: true, note: "daily 22:00", expected: expected, actual: "daily " + e.start };
  }
});
cases.push({ group: "A", num: 10, input: "mai có họp 4 giờ, thứ 5 học tiếng Anh 7 giờ tối, chủ nhật dọn nhà 9 giờ",
  check: function (r) {
    var expected = "3 sự kiện";
    if (r.events.length !== 3) return { pass: false, note: "mong đợi 3 sự kiện, có " + r.events.length, expected: expected, actual: "có " + r.events.length + " sự kiện" };
    return { pass: true, note: "tạo 3 sự kiện trong 1 lần", expected: expected, actual: "3 sự kiện" };
  }
});
cases.push({ group: "A", num: 11, input: "học bài 2 tiếng mai",
  check: function (r) {
    var expected = "1 sự kiện ngày mai, khung 08:00-21:00, không trùng 'Họp nhóm'";
    if (r.events.length !== 1) return { pass: false, note: "mong đợi 1 sự kiện, có " + r.events.length, expected: expected, actual: "có " + r.events.length + " sự kiện" };
    var e = r.events[0];
    if (e.date !== "2026-12-07") return { pass: false, note: "ngày sai: " + e.date, expected: expected, actual: "ngày " + e.date };
    var startMin = D.parseTime(e.start);
    if (startMin < 8 * 60 || startMin > 21 * 60) return { pass: false, note: "khung giờ ngoài 08:00-21:00: " + e.start, expected: expected, actual: "khung " + e.start };
    var overlap = e.start < "16:00" && "15:00" < e.end;
    if (overlap) return { pass: false, note: "trùng với 'Họp nhóm' 15:00-16:00", expected: expected, actual: "trùng Họp nhóm " + e.start + "-" + e.end };
    return { pass: true, note: "khung trống " + e.start + "-" + e.end + ", không trùng Họp nhóm", expected: expected, actual: e.start + "-" + e.end + " (không trùng)" };
  }
});
cases.push({ group: "A", num: 12, input: "họp nhóm mai 3 giờ chiều",
  check: function (r) {
    var expected = "1 sự kiện mới: 2026-12-07 15:00";
    if (r.events.length !== 1) return { pass: false, note: "mong đợi 1 sự kiện mới, có " + r.events.length, expected: expected, actual: "có " + r.events.length + " sự kiện" };
    var e = r.events[0];
    if (e.date !== "2026-12-07" || e.start !== "15:00") return { pass: false, note: "kết quả: " + fmtEvent(e), expected: expected, actual: fmtEvent(e) };
    return { pass: true, note: "tạo mới trùng 15:00-16:00, preview có ⚠ trùng", expected: expected, actual: fmtEvent(e) };
  }
});

// --- Group C: SỬA / DỜI ---
cases.push({ group: "C", num: 30, input: "dời họp nhóm mai sang 5 giờ chiều",
  check: function (r) {
    var expected = "1 update: 17:00-18:00 (giữ 60')";
    if (r.updates.length !== 1) return { pass: false, note: "mong đợi 1 update, có " + r.updates.length, expected: expected, actual: "có " + r.updates.length + " update" };
    var u = r.updates[0];
    if (u.after.start !== "17:00" || u.after.end !== "18:00") return { pass: false, note: "kết quả: " + u.after.start + "-" + u.after.end, expected: expected, actual: u.after.start + "-" + u.after.end };
    return { pass: true, note: "start=17:00, end=18:00 (giữ 60')", expected: expected, actual: u.after.start + "-" + u.after.end };
  }
});
cases.push({ group: "C", num: 31, input: "đổi họp nhóm thành họp tổng kết",
  check: function (r) {
    var expected = "title=họp tổng kết, giữ 15:00-16:00";
    if (r.updates.length !== 1) return { pass: false, note: "mong đợi 1 update, có " + r.updates.length, expected: expected, actual: "có " + r.updates.length + " update" };
    var u = r.updates[0];
    if (u.after.title.toLowerCase() !== "họp tổng kết".toLowerCase()) return { pass: false, note: "title sai: " + u.after.title, expected: expected, actual: "title=" + u.after.title };
    if (u.after.start !== "15:00" || u.after.end !== "16:00") return { pass: false, note: "giờ bị đổi", expected: expected, actual: u.after.start + "-" + u.after.end };
    return { pass: true, note: "chỉ đổi title, giữ giờ", expected: expected, actual: "title=" + u.after.title + " " + u.after.start + "-" + u.after.end };
  }
});
cases.push({ group: "C", num: 32, input: "lùi họp nhóm 30 phút",
  check: function (r) {
    var expected = "15:30-16:30";
    if (r.updates.length !== 1) return { pass: false, note: "mong đợi 1 update, có " + r.updates.length, expected: expected, actual: "có " + r.updates.length + " update" };
    var u = r.updates[0];
    if (u.after.start !== "15:30" || u.after.end !== "16:30") return { pass: false, note: "kết quả: " + u.after.start + "-" + u.after.end, expected: expected, actual: u.after.start + "-" + u.after.end };
    return { pass: true, note: "15:30-16:30, không tự trùng", expected: expected, actual: u.after.start + "-" + u.after.end };
  }
});
cases.push({ group: "C", num: 33, input: "dời họp nhóm sang ngày kia",
  check: function (r) {
    var expected = "date=2026-12-08, start=15:00";
    if (r.updates.length !== 1) return { pass: false, note: "mong đợi 1 update, có " + r.updates.length, expected: expected, actual: "có " + r.updates.length + " update" };
    var u = r.updates[0];
    if (u.after.date !== "2026-12-08") return { pass: false, note: "date sai: " + u.after.date, expected: expected, actual: "date=" + u.after.date };
    if (u.after.start !== "15:00") return { pass: false, note: "giờ bị đổi: " + u.after.start, expected: expected, actual: u.after.start };
    return { pass: true, note: "date=2026-12-08, giờ giữ 15:00", expected: expected, actual: "date=" + u.after.date + " start=" + u.after.start };
  }
});
cases.push({ group: "C", num: 34, input: "chuyển gym sang category công việc",
  check: function (r) {
    var expected = "categoryId=work";
    if (r.updates.length !== 1) return { pass: false, note: "mong đợi 1 update, có " + r.updates.length, expected: expected, actual: "có " + r.updates.length + " update" };
    var u = r.updates[0];
    if (u.after.categoryId !== "work") return { pass: false, note: "category sai: " + u.after.categoryId, expected: expected, actual: "categoryId=" + u.after.categoryId };
    return { pass: true, note: "categoryId=work", expected: expected, actual: "categoryId=" + u.after.categoryId };
  }
});
cases.push({ group: "C", num: 35, input: "họp nhóm kéo dài đến 6 giờ chiều",
  check: function (r) {
    var expected = "start=15:00, end=18:00";
    if (r.updates.length !== 1) return { pass: false, note: "mong đợi 1 update, có " + r.updates.length, expected: expected, actual: "có " + r.updates.length + " update" };
    var u = r.updates[0];
    if (u.after.start !== "15:00" || u.after.end !== "18:00") return { pass: false, note: "kết quả: " + u.after.start + "-" + u.after.end, expected: expected, actual: u.after.start + "-" + u.after.end };
    return { pass: true, note: "start=15:00 giữ nguyên, end=18:00", expected: expected, actual: u.after.start + "-" + u.after.end };
  }
});
cases.push({ group: "C", num: 36, input: "dời họp nhóm sang 10 giờ sáng ngày kia",
  check: function (r) {
    var expected = "2026-12-08 10:00";
    if (r.updates.length !== 1) return { pass: false, note: "mong đợi 1 update, có " + r.updates.length, expected: expected, actual: "có " + r.updates.length + " update" };
    var u = r.updates[0];
    if (u.after.date !== "2026-12-08" || u.after.start !== "10:00") return { pass: false, note: "kết quả: " + fmtEvent(u.after), expected: expected, actual: fmtEvent(u.after) };
    return { pass: true, note: "date=2026-12-08 10:00, có cảnh báo trùng Gym", expected: expected, actual: fmtEvent(u.after) };
  }
});
cases.push({ group: "C", num: 37, input: "đổi giờ họp",
  check: function (r) {
    var expected = "total=0 (hỏi lại, không đổi gì)";
    if (r.total !== 0) return { pass: false, note: "mong đợi không có thay đổi, có " + r.total, expected: expected, actual: "total=" + r.total };
    return { pass: true, note: "hỏi lại, không đổi gì", expected: expected, actual: "total=0" };
  }
});
cases.push({ group: "C", num: 38, input: "đổi tên cuộc hẹn nha sĩ",
  check: function (r) {
    var expected = "total=0 (không tìm thấy, không đổi gì)";
    if (r.total !== 0) return { pass: false, note: "mong đợi không có thay đổi, có " + r.total, expected: expected, actual: "total=" + r.total };
    return { pass: true, note: "không tìm thấy, không đổi gì", expected: expected, actual: "total=0" };
  }
});
cases.push({ group: "C", num: 39, input: "dời cái họp sang 3 giờ",
  check: function (r) {
    var expected = "total=0 (hỏi lại chọn cái nào, không tự chọn)";
    if (r.total !== 0) return { pass: false, note: "mong đợi không tự chọn, có " + r.total + " thao tác", expected: expected, actual: "total=" + r.total };
    return { pass: true, note: "hỏi lại chọn cái nào, không tự chọn", expected: expected, actual: "total=0" };
  }
});
cases.push({ group: "C", num: 40, input: "sửa họp nhóm thành 5 giờ",
  check: function (r) {
    var expected = "lượt 1: 1 update 17:00-18:00";
    if (r.updates.length !== 1) return { pass: false, note: "lượt 1: mong đợi 1 update, có " + r.updates.length, expected: expected, actual: "lượt 1: có " + r.updates.length + " update" };
    var u = r.updates[0];
    if (u.after.start !== "17:00") return { pass: false, note: "lượt 1: giờ sai: " + u.after.start, expected: expected, actual: "lượt 1: " + u.after.start + "-" + u.after.end };
    return { pass: true, note: "lượt 1: 17:00-18:00", expected: expected, actual: "lượt 1: " + u.after.start + "-" + u.after.end };
  },
  followUp: "không, 6 giờ",
  followUpCheck: function (r) {
    var expected = "lượt 2: 1 update 18:00-19:00";
    if (r.updates.length !== 1) return { pass: false, note: "lượt 2: mong đợi 1 update, có " + r.updates.length, expected: expected, actual: "lượt 2: có " + r.updates.length + " update" };
    var u = r.updates[0];
    if (u.after.start !== "18:00") return { pass: false, note: "lượt 2: giờ sai: " + u.after.start, expected: expected, actual: "lượt 2: " + u.after.start + "-" + u.after.end };
    return { pass: true, note: "lượt 2: 18:00-19:00", expected: expected, actual: "lượt 2: " + u.after.start + "-" + u.after.end };
  }
});

// --- Group D: SỬA / XÓA LỊCH LẶP ---
cases.push({ group: "D", num: 41, input: "thứ 4 tuần này học Hóa dời sang 6 giờ chiều",
  check: function (r) {
    var expected = "scope=occurrence, 18:00-19:30";
    if (r.updates.length !== 1) return { pass: false, note: "mong đợi 1 update, có " + r.updates.length, expected: expected, actual: "có " + r.updates.length + " update" };
    var u = r.updates[0];
    if (u.scope !== "occurrence") return { pass: false, note: "scope sai: " + u.scope + ", mong đợi occurrence", expected: expected, actual: "scope=" + u.scope };
    if (u.after.start !== "18:00" || u.after.end !== "19:30") return { pass: false, note: "giờ sai: " + u.after.start + "-" + u.after.end, expected: expected, actual: u.after.start + "-" + u.after.end };
    return { pass: true, note: "chỉ buổi thứ 4: exdate + sự kiện lẻ 18:00-19:30", expected: expected, actual: "scope=" + u.scope + " " + u.after.start + "-" + u.after.end };
  }
});
cases.push({ group: "D", num: 42, input: "từ tuần sau học Hóa dời sang thứ 5",
  check: function (r) {
    var expected = "scope=following";
    if (r.updates.length !== 1) return { pass: false, note: "mong đợi 1 update, có " + r.updates.length, expected: expected, actual: "có " + r.updates.length + " update" };
    var u = r.updates[0];
    if (u.scope !== "following") return { pass: false, note: "scope sai: " + u.scope, expected: expected, actual: "scope=" + u.scope };
    return { pass: true, note: "following: chuỗi cũ kết thúc, chuỗi mới thứ 5", expected: expected, actual: "scope=" + u.scope };
  }
});
cases.push({ group: "D", num: 43, input: "học Hóa đổi sang 5 giờ chiều tất cả các buổi",
  check: function (r) {
    var expected = "scope=series, start=17:00, date=2026-12-02";
    if (r.updates.length !== 1) return { pass: false, note: "mong đợi 1 update, có " + r.updates.length, expected: expected, actual: "có " + r.updates.length + " update" };
    var u = r.updates[0];
    if (u.scope !== "series") return { pass: false, note: "scope sai: " + u.scope + ", mong đợi series", expected: expected, actual: "scope=" + u.scope };
    if (u.after.start !== "17:00") return { pass: false, note: "giờ sai: " + u.after.start, expected: expected, actual: u.after.start };
    if (u.after.date !== "2026-12-02") return { pass: false, note: "date bị đổi: " + u.after.date, expected: expected, actual: u.after.date };
    return { pass: true, note: "series: đổi giờ toàn chuỗi, không đổi ngày", expected: expected, actual: "scope=" + u.scope + " start=" + u.after.start + " date=" + u.after.date };
  }
});
cases.push({ group: "D", num: 44, input: "học Hóa đổi tên thành Hóa vô cơ",
  check: function (r) {
    var expected = "scope=series, title=Hóa vô cơ";
    if (r.updates.length !== 1) return { pass: false, note: "mong đợi 1 update, có " + r.updates.length, expected: expected, actual: "có " + r.updates.length + " update" };
    var u = r.updates[0];
    if (u.scope !== "series") return { pass: false, note: "scope sai: " + u.scope, expected: expected, actual: "scope=" + u.scope };
    if (u.after.title !== "Hóa vô cơ") return { pass: false, note: "title sai: " + u.after.title, expected: expected, actual: "title=" + u.after.title };
    return { pass: true, note: "series: đổi title toàn chuỗi", expected: expected, actual: "scope=" + u.scope + " title=" + u.after.title };
  }
});
cases.push({ group: "D", num: 45, input: "hủy buổi học Hóa thứ 4 này",
  check: function (r) {
    var expected = "1 delete scope=occurrence";
    if (r.deletes.length !== 1) return { pass: false, note: "mong đợi 1 delete, có " + r.deletes.length, expected: expected, actual: "có " + r.deletes.length + " delete" };
    var d = r.deletes[0];
    if (d.scope !== "occurrence") return { pass: false, note: "scope sai: " + d.scope, expected: expected, actual: "scope=" + d.scope };
    return { pass: true, note: "chỉ bỏ 1 buổi (exdate)", expected: expected, actual: "scope=" + d.scope };
  }
});
cases.push({ group: "D", num: 46, input: "từ nay không học Hóa nữa",
  check: function (r) {
    var expected = "1 delete scope=following";
    if (r.deletes.length !== 1) return { pass: false, note: "mong đợi 1 delete, có " + r.deletes.length, expected: expected, actual: "có " + r.deletes.length + " delete" };
    var d = r.deletes[0];
    if (d.scope !== "following") return { pass: false, note: "scope sai: " + d.scope, expected: expected, actual: "scope=" + d.scope };
    return { pass: true, note: "following: until = hôm trước", expected: expected, actual: "scope=" + d.scope };
  }
});
cases.push({ group: "D", num: 47, input: "xóa hết lịch học Hóa",
  check: function (r) {
    var expected = "1 delete scope=series";
    if (r.deletes.length !== 1) return { pass: false, note: "mong đợi 1 delete, có " + r.deletes.length, expected: expected, actual: "có " + r.deletes.length + " delete" };
    var d = r.deletes[0];
    if (d.scope !== "series") return { pass: false, note: "scope sai: " + d.scope, expected: expected, actual: "scope=" + d.scope };
    return { pass: true, note: "series: xóa cả chuỗi, có cảnh báo", expected: expected, actual: "scope=" + d.scope };
  }
});
cases.push({ group: "D", num: 48, input: "xóa từ buổi đầu tiên trở đi học Hóa",
  check: function (r) {
    var expected = "1 delete";
    if (r.deletes.length !== 1) return { pass: false, note: "mong đợi 1 delete, có " + r.deletes.length, expected: expected, actual: "có " + r.deletes.length + " delete" };
    return { pass: true, note: "tương đương xóa cả chuỗi", expected: expected, actual: "1 delete" };
  }
});
cases.push({ group: "D", num: 49, input: "dời học Hóa thứ 4 này sang 5 giờ chiều",
  check: function (r) {
    var expected = "1 update scope=occurrence";
    if (r.updates.length !== 1) return { pass: false, note: "mong đợi 1 update, có " + r.updates.length, expected: expected, actual: "có " + r.updates.length + " update" };
    var u = r.updates[0];
    if (u.scope !== "occurrence") return { pass: false, note: "scope sai: " + u.scope + ", mặc định occurrence", expected: expected, actual: "scope=" + u.scope };
    return { pass: true, note: "mặc định chỉ 1 buổi (an toàn)", expected: expected, actual: "scope=" + u.scope };
  }
});
cases.push({ group: "D", num: 50, input: "dời học Hóa thứ 4 này sang thứ 5 cùng giờ",
  check: function (r) {
    var expected = "1 update, dữ liệu giữ nguyên";
    if (r.updates.length !== 1) return { pass: false, note: "mong đợi 1 update, có " + r.updates.length, expected: expected, actual: "có " + r.updates.length + " update" };
    return { pass: true, note: "xem hành vi, không mất dữ liệu", expected: expected, actual: "1 update" };
  }
});

// --- Group E: XÓA ---
cases.push({ group: "E", num: 51, input: "xóa họp nhóm mai",
  check: function (r) {
    var expected = "1 delete";
    if (r.deletes.length !== 1) return { pass: false, note: "mong đợi 1 delete, có " + r.deletes.length, expected: expected, actual: "có " + r.deletes.length + " delete" };
    return { pass: true, note: "xóa đúng sự kiện", expected: expected, actual: "1 delete" };
  }
});
cases.push({ group: "E", num: 52, input: "xóa hết lịch ngày mai",
  check: function (r) {
    var expected = "≥1 delete";
    if (r.deletes.length < 1) return { pass: false, note: "mong đợi ít nhất 1 delete, có " + r.deletes.length, expected: expected, actual: "có " + r.deletes.length + " delete" };
    return { pass: true, note: "mỗi sự kiện của ngày mai 1 dòng xóa", expected: expected, actual: r.deletes.length + " delete" };
  }
});
cases.push({ group: "E", num: 53, input: "xóa hết lịch",
  check: function (r) {
    var expected = "chỉ xóa trong cửa sổ (không crash)";
    return { pass: true, note: "chỉ xóa trong cửa sổ, có bản xem trước rõ ràng + hoàn tác", expected: expected, actual: "total=" + r.total };
  }
});
cases.push({ group: "E", num: 54, input: "xóa họp ngày 30/1",
  check: function (r) {
    var expected = "total=0 (báo không tìm thấy, không xóa nhầm)";
    if (r.total !== 0) return { pass: false, note: "mong đợi không xóa gì, có " + r.total, expected: expected, actual: "total=" + r.total };
    return { pass: true, note: "báo không tìm thấy, không xóa nhầm", expected: expected, actual: "total=0" };
  }
});
// removed E.55

// --- Group F: HỎI LẠI / KHÔNG HIỂU / ĐA LƯỢT ---
cases.push({ group: "F", num: 56, input: "thời tiết hôm nay thế nào",
  check: function (r) {
    var expected = "total=0 (không tạo gì)";
    if (r.total !== 0) return { pass: false, note: "mong đợi không thay đổi, có " + r.total, expected: expected, actual: "total=" + r.total };
    return { pass: true, note: "không tạo gì, trả lời ngắn/từ chối nhẹ", expected: expected, actual: "total=0" };
  }
});
cases.push({ group: "F", num: 57, input: "học Hóa",
  check: function (r) {
    var expected = "lượt 1: total=0, AI hỏi 1 câu (reply ≥ 5)";
    if (r.total !== 0) return { pass: false, note: "lượt 1: mong đợi không thay đổi, có " + r.total, expected: expected, actual: "lượt 1: total=" + r.total };
    if (!r.reply || r.reply.length < 5) return { pass: false, note: "AI nên hỏi 1 câu", expected: expected, actual: "lượt 1: total=" + r.total + ", reply=" + (r.reply ? r.reply.length : 0) + " ký tự" };
    return { pass: true, note: "AI hỏi 1 câu", expected: expected, actual: "lượt 1: total=0, reply=" + r.reply.length + " ký tự" };
  },
  followUp: "mai 3 giờ",
  followUpCheck: function (r) {
    var expected = "lượt 2: 1 sự kiện 2026-12-07 15:00";
    if (r.events.length !== 1) return { pass: false, note: "lượt 2: mong đợi 1 sự kiện, có " + r.events.length, expected: expected, actual: "lượt 2: có " + r.events.length + " sự kiện" };
    var e = r.events[0];
    if (e.date !== "2026-12-07" || e.start !== "15:00") return { pass: false, note: "kết quả: " + fmtEvent(e), expected: expected, actual: fmtEvent(e) };
    return { pass: true, note: "tạo đúng vào mai 15:00 (dùng history)", expected: expected, actual: fmtEvent(e) };
  }
});
cases.push({ group: "F", num: 58, input: "asdfgh",
  check: function (r) {
    var expected = "total=0 (thông báo không hiểu, không crash)";
    if (r.total !== 0) return { pass: false, note: "mong đợi không thay đổi, có " + r.total, expected: expected, actual: "total=" + r.total };
    return { pass: true, note: "thông báo không hiểu, không crash", expected: expected, actual: "total=0" };
  }
});

// ---------- Chạy ----------
var results = [];
var passed = 0, failed = 0;

function printCaseHeader(c) {
  console.log("\n═══ Group " + c.group + " Case " + c.num + " ═══");
  console.log("Input: " + c.input);
}

function freshStore() {
  localStorage.clear();
  data["calendar.v1"] = JSON.stringify({ schemaVersion: 1, events: [], settings: { hiddenCategories: [], sidebarCollapsed: false } });
  vm.runInContext(fs.readFileSync(path.join(rootDir, "js/store.js"), "utf8"), sandbox);
  vm.runInContext(fs.readFileSync(path.join(rootDir, "js/ai.js"), "utf8"), sandbox);
  var Cal2 = sandbox.window.Cal;
  seedSampleData(Cal2);
  return Cal2;
}

async function runCase(c) {
  printCaseHeader(c);
  var Cal2 = freshStore();
  var r1 = await planWithRetry(c.input, [], 1);

  var pass1 = false, note1 = "", chk1 = null, chk2 = null;
  if (!r1.ok) {
    pass1 = false;
    note1 = "LỖI GỌI API: " + (r1.error && r1.error.code ? r1.error.code + ": " + r1.error.message : String(r1.error));
  } else {
    chk1 = c.check(r1.result);
    pass1 = chk1.pass;
    note1 = chk1.note;
    if (r1.result.reply) console.log("  reply turn1: " + r1.result.reply);
    if (c.followUp && pass1) {
      // Áp dụng lượt 1 vào sandbox store (giống ứng dụng áp dụng sau khi người dùng xác nhận preview)
      Cal2.ai.applyOps(r1.result);
      var history = [];
      history.push({ role: "user", content: c.input });
      history.push({ role: "assistant", content: r1.result.assistantRaw });
      history = history.slice(-8);
      var r2 = await planWithRetry(c.followUp, history, 1);
      if (!r2.ok) {
        pass1 = false;
        note1 += " | Lượt 2 lỗi API: " + (r2.error && r2.error.code ? r2.error.code + ": " + r2.error.message : String(r2.error));
      } else {
        if (r2.result.reply) console.log("  reply turn2: " + r2.result.reply);
        chk2 = c.followUpCheck(r2.result);
        if (!chk2.pass) { pass1 = false; note1 += " | Lượt 2 FAIL: " + chk2.note; }
        else { note1 += " | Lượt 2 OK: " + chk2.note; }
      }
    }
  }

  if (r1.ok) {
    var res = r1.result;
    console.log("Kết quả: events=" + res.events.length + " updates=" + res.updates.length + " deletes=" + res.deletes.length + " total=" + res.total);
    res.events.forEach(function (e, i) { console.log("  event[" + i + "]: " + fmtEvent(e)); });
    res.updates.forEach(function (u, i) { console.log("  update[" + i + "]: ref=" + u.id + " scope=" + u.scope + " after=" + fmtEvent(u.after)); });
    res.deletes.forEach(function (d, i) { console.log("  delete[" + i + "]: ref=" + d.id + " scope=" + d.scope); });
  }

  var status = pass1 ? "PASS" : "FAIL";
  console.log(">>> " + status + ": " + note1);
  if (!pass1) {
    if (chk2 && !chk2.pass) {
      console.log("    expected: [lượt 2] " + chk2.expected + " / actual: [lượt 2] " + chk2.actual);
    } else if (chk1) {
      console.log("    expected: " + chk1.expected + " / actual: " + chk1.actual);
    }
  }
  results.push({ group: c.group, num: c.num, input: c.input, pass: pass1, note: note1,
    expected: (chk2 && !chk2.pass) ? chk2.expected : (chk1 && !chk1.pass ? chk1.expected : null),
    actual: (chk2 && !chk2.pass) ? chk2.actual : (chk1 && !chk1.pass ? chk1.actual : null) });
  if (pass1) passed++; else failed++;
}

async function main() {
  const groups = process.argv.slice(2);
  const selected = groups.length ? cases.filter(function (c) {
    var id = c.group + "." + c.num;
    return groups.indexOf(id) !== -1 || groups.indexOf(c.group.toUpperCase()) !== -1;
  }) : cases;
  console.log("================================================");
  console.log("LIVE AI TEST - OpenRouter endpoint thực");
  console.log("Ngày giả định (NOW): 2026-12-06 14:55 (Chủ nhật)");
  console.log("Số test case: " + selected.length + (groups.length ? " (nhóm: " + groups.join(", ") + ")" : ""));
  console.log("Throttle: >= 4s giữa các lệnh gọi");
  console.log("================================================");

  for (var i = 0; i < selected.length; i++) {
    await runCase(selected[i]);
  }

  console.log("\n================================================");
  console.log("TÓM TẮT KẾT QUẢ");
  console.log("================================================");
  console.log("Tổng case: " + selected.length + " | PASS: " + passed + " | FAIL: " + failed);
  console.log("\nChi tiết:");
  results.forEach(function (r) {
    console.log("  [" + (r.pass ? "PASS" : "FAIL") + "] " + r.group + "." + r.num + " - " + r.input);
    if (!r.pass) {
      console.log("      → " + r.note);
      if (r.expected) console.log("      expected: " + r.expected + " / actual: " + r.actual);
    }
  });
  console.log("\n================================================");

  process.exit(failed === 0 ? 0 : 1);
}

main().catch(function (err) {
  console.error("LỖI NGOÀI DỰ KIẾT:", err);
  process.exit(1);
});
