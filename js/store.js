(function () {
  "use strict";
  const Cal = (window.Cal = window.Cal || {});

  const STORAGE_KEY = "calendar.v1";
  const SCHEMA_VERSION = 1;

  const CATEGORIES = [
    { id: "work", name: "Công việc", color: "#6ea8ff" },
    { id: "personal", name: "Cá nhân", color: "#5fe3a1" },
    { id: "study", name: "Học tập", color: "#ffb86b" }
  ];

  const AI_STORAGE_KEY = "calendar.v1.ai";
  const SYNC_META_KEY = "calendar.v1.sync"; // metadata đồng bộ (uid, lastRemoteMs, dirty, pristineSeed) — KHÔNG chứa dữ liệu lịch
  const BACKUP_PREFIX = "calendar.v1.backup.";
let readOnly = false;
let saveError = false;
let lastReason = null;
let banner = null;
let backupCounter = 0;
let pristineSeed = false; // true khi dữ liệu chỉ là sự kiện mẫu do app tự tạo và chưa bị chỉnh sửa
  function backupKey(){return BACKUP_PREFIX + Date.now() + "-" + (++backupCounter);}
  function pruneBackups(){const keys=[];for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&k.indexOf(BACKUP_PREFIX)===0)keys.push(k);}keys.sort();while(keys.length>3){localStorage.removeItem(keys.shift());}}
  function backupRaw(raw){try{const k=backupKey();localStorage.setItem(k,raw);pruneBackups();return k;}catch(e){return null;}}
  const VALID_VIEWS = ["month", "week", "day", "agenda"];
  function normalizeCustomCategories(arr) {
    if (!Array.isArray(arr)) return [];
    const seen = {};
    CATEGORIES.forEach(function (c) { seen[c.id] = true; });
    const out = [];
    arr.forEach(function (c) {
      if (!c || typeof c !== "object") return;
      const id = typeof c.id === "string" ? c.id.trim() : "";
      const name = typeof c.name === "string" ? c.name.trim().slice(0, 32) : "";
      const color = typeof c.color === "string" && /^#[0-9a-fA-F]{6}$/.test(c.color) ? c.color : "";
      if (!id || !name || !color || seen[id]) return;
      seen[id] = true;
      out.push({ id: id, name: name, color: color, custom: true });
    });
    return out;
  }
  function normalizeSettings(s){
    if(!s||typeof s!=="object")s={};
    if(!Array.isArray(s.hiddenCategories))s.hiddenCategories=[];
    if(typeof s.sidebarCollapsed!=="boolean")s.sidebarCollapsed=false;
    if(VALID_VIEWS.indexOf(s.view)===-1)s.view="month";
    if(s.theme!=="light" && s.theme!=="dark")s.theme="dark";
    s.customCategories = normalizeCustomCategories(s.customCategories);
    return s;
  }
  function getCategories() {
    const custom = (state && state.settings && Array.isArray(state.settings.customCategories)) ? state.settings.customCategories : [];
    return CATEGORIES.concat(custom);
  }
  function filterEvents(parsed){const events=Array.isArray(parsed.events)?parsed.events:[];const valid=[];let dropped=0;events.forEach(function(e){const copy=(e&&typeof e==="object")?Object.assign({},e):e;if(typeof copy.description!=="string")copy.description="";if(typeof copy.createdAt!=="number")copy.createdAt=Date.now();if(typeof copy.updatedAt!=="number")copy.updatedAt=Date.now();if(validateEvent(copy))valid.push(copy);else dropped++;});return {events:valid,dropped:dropped};}

let state = { schemaVersion: SCHEMA_VERSION, events: [], settings: { hiddenCategories: [], sidebarCollapsed: false, view: "month", theme: "dark", customCategories: [] } };
const subscribers = [];

function snapshotState() { return JSON.parse(JSON.stringify(state)); }
function restoreState(snap) { state = snap; }
function snapshotSettings() { return JSON.parse(JSON.stringify(state.settings)); }
function restoreSettings(snap) { state.settings = snap; }

  function load() {
    // returns object with special flags handled by init/reload
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return { __seed: true };
    let parsed;
    try { parsed = JSON.parse(raw); } catch (e) {
      backupRaw(raw); banner = "Dữ liệu cũ bị lỗi, đã sao lưu"; return { __empty: true };
    }
    if (!parsed || typeof parsed !== "object") { backupRaw(raw); banner="Dữ liệu cũ bị lỗi, đã sao lưu"; return { __empty:true }; }
    if (typeof parsed.schemaVersion === "number" && parsed.schemaVersion > SCHEMA_VERSION) {
      banner = "Dữ liệu từ phiên bản mới hơn, đang ở chế độ chỉ đọc"; readOnly = true;
      const filtered = filterEvents(parsed);
      return { schemaVersion: parsed.schemaVersion, events: filtered.events, settings: normalizeSettings(parsed.settings), __readonly: true };
    }
    if (typeof parsed.schemaVersion === "number" && parsed.schemaVersion < SCHEMA_VERSION) {
      backupRaw(raw);
      const migrated = migrate(parsed);
      return migrated;
    }
    if (parsed.schemaVersion === undefined) parsed.schemaVersion = SCHEMA_VERSION;
    if (parsed.schemaVersion !== SCHEMA_VERSION) { backupRaw(raw); banner="Dữ liệu cũ bị lỗi, đã sao lưu"; return {__empty:true}; }
    if (!Array.isArray(parsed.events)) { backupRaw(raw); banner="Dữ liệu cũ bị lỗi, đã sao lưu"; return {__empty:true}; }
    const filtered = filterEvents(parsed);
    if (filtered.dropped > 0) { backupRaw(raw); banner = "Đã bỏ " + filtered.dropped + " bản ghi không hợp lệ"; }
    return { schemaVersion: SCHEMA_VERSION, events: filtered.events, settings: normalizeSettings(parsed.settings) };
  }

  function save() {
    if (readOnly) { saveError = true; lastReason = "readonly"; return false; }
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); saveError = false; lastReason = null; return true; }
    catch (e) { saveError = true; lastReason = (e && e.name === "QuotaExceededError") ? "quota" : "other"; return false; }
  }

  function lastSaveReason() { return lastReason; }

  function markUserModified() {
    if (pristineSeed) { pristineSeed = false; setSyncMeta({ pristineSeed: false }); }
  }

  // source: undefined = thay đổi cục bộ; "remote" = áp dụng từ đám mây (sync KHÔNG được đẩy lại);
  // "storage" = tab khác của cùng trình duyệt đã ghi localStorage.
  function notify(source) {
    subscribers.forEach(function (fn) { try { fn(state, source); } catch (e) {} });
  }

  function init() {
    const loaded = load();
    if (loaded && loaded.__seed) {
      state = { schemaVersion: SCHEMA_VERSION, events: [], settings: normalizeSettings({}) };
      seedSampleEvents(); save();
      pristineSeed = true; setSyncMeta({ pristineSeed: true });
    } else if (loaded && loaded.__empty) {
      state = { schemaVersion: SCHEMA_VERSION, events: [], settings: normalizeSettings({}) };
    } else if (loaded) {
      state = { schemaVersion: loaded.schemaVersion || SCHEMA_VERSION, events: loaded.events || [], settings: normalizeSettings(loaded.settings) };
      if (loaded.__readonly) readOnly = true;
      pristineSeed = readSyncMeta().pristineSeed;
    } else {
      state = { schemaVersion: SCHEMA_VERSION, events: [], settings: normalizeSettings({}) };
      seedSampleEvents(); save();
      pristineSeed = true; setSyncMeta({ pristineSeed: true });
    }
  }

  function seedSampleEvents() {
    const today = new Date();
    const monday = Cal.date.startOfWeek(today);
    const mk = function (dayOffset, start, end, cat, title, desc) {
      const d = Cal.date.addDays(monday, dayOffset);
      return {
        id: (typeof crypto !== "undefined" && crypto.randomUUID) ? crypto.randomUUID() : "id-" + Math.random().toString(36).slice(2),
        title: title,
        date: Cal.date.toISODate(d),
        start: start,
        end: end,
        categoryId: cat,
        description: desc || "",
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
    };
    state.events = [
      mk(0, "09:00", "10:00", "work", "Họp nhóm", "Họp đầu tuần"),
      mk(1, "14:00", "15:30", "study", "Học JavaScript", ""),
      mk(2, "10:00", "11:00", "personal", "Gym", ""),
      mk(3, "16:00", "17:00", "work", "Review code", ""),
      mk(4, "09:30", "10:30", "study", "Ôn thi", "")
    ];
  }

  function validateRecurrence(r, baseDate) {
    if (r == null) return true;
    if (!r || typeof r !== "object") return false;
    if (!["daily", "weekly", "monthly", "yearly"].includes(r.freq)) return false;
    if (!Number.isInteger(r.interval) || r.interval < 1 || r.interval > 365) return false;
    if (r.count != null) {
      if (!Number.isInteger(r.count) || r.count < 1 || r.count > 999) return false;
    }
    if (r.until != null && r.until !== "") {
      var ud = Cal.date.parseISODate(r.until);
      var bd = Cal.date.parseISODate(baseDate);
      if (!ud || !bd || ud.getTime() < bd.getTime()) return false;
    }
    if (r.byWeekdays !== undefined) {
      if (!Array.isArray(r.byWeekdays)) return false;
      for (var i = 0; i < r.byWeekdays.length; i++) {
        var w = r.byWeekdays[i];
        if (!Number.isInteger(w) || w < 0 || w > 6) return false;
      }
    }
    if (r.exdates !== undefined) {
      if (!Array.isArray(r.exdates)) return false;
      var validExdates = r.exdates.filter(function (s) { return typeof s === "string" && Cal.date.parseISODate(s) !== null; });
      if (validExdates.length !== r.exdates.length) return false;
    }
    return true;
  }

  function validateEvent(e) {
    if (!e || typeof e !== "object") return false;
    if (typeof e.id !== "string" || !e.id) return false;
    if (typeof e.title !== "string") return false;
    const trimmedTitle = e.title.trim();
    if (trimmedTitle.length === 0) return false;
    if (e.title.length > 120) return false;
    const startD = Cal.date.parseISODate(e.date);
    if (!startD) return false;
    const isAllDay = e.allDay === true;
    let isMultiDay = false;
    if (e.endDate != null && e.endDate !== "") {
      const endD = Cal.date.parseISODate(e.endDate);
      if (!endD || endD.getTime() < startD.getTime()) return false;
      isMultiDay = endD.getTime() > startD.getTime();
    }
    if (Cal.date.parseTime(e.start) === null) return false;
    if (Cal.date.parseTime(e.end) === null) return false;
    if (!isAllDay && !isMultiDay && Cal.date.parseTime(e.end) <= Cal.date.parseTime(e.start)) return false;
    if (!getCategories().some(function (c) { return c.id === e.categoryId; })) return false;
    if (typeof e.description !== "string") return false;
    if (e.description.length > 2000) return false;
    if (typeof e.createdAt !== "number") return false;
    if (typeof e.updatedAt !== "number") return false;
    if (!validateRecurrence(e.recurrence, e.date)) return false;
    return true;
  }

  function allEvents() { return state.events.slice(); }

  function stepDate(d, r) {
    if (r.freq === "daily") return Cal.date.addDays(d, r.interval);
    if (r.freq === "monthly") return Cal.date.addMonths(d, r.interval);
    return Cal.date.addDays(d, r.interval * 7);
  }

  const SAFE_STEPS = 2000;

  function expandEventInRange(ev, startISO, endISO) {
    if (!ev.recurrence) {
      if (ev.endDate && ev.endDate > ev.date) {
        if (ev.endDate < startISO || ev.date > endISO) return [];
        const baseD = Cal.date.parseISODate(ev.date);
        const endDateObj = Cal.date.parseISODate(ev.endDate);
        const rangeStartD = Cal.date.parseISODate(startISO);
        const rangeEndD = Cal.date.parseISODate(endISO);
        const spanDays = Math.min(366, Cal.date.daysBetween(baseD, endDateObj));
        const segments = [];
        for (let i = 0; i <= spanDays; i++) {
          const cur = Cal.date.addDays(baseD, i);
          if (cur < rangeStartD || cur > rangeEndD) continue;
          const iso = Cal.date.toISODate(cur);
          const isFirst = i === 0;
          const isLast = i === spanDays;
          const segAllDay = ev.allDay === true || (!isFirst && !isLast);
          const segStart = segAllDay ? "00:00" : (isFirst ? ev.start : "00:00");
          const segEnd = segAllDay ? "23:59" : (isLast ? ev.end : "23:59");
          segments.push(Object.assign({}, ev, {
            date: iso,
            start: segStart,
            end: segEnd,
            allDay: segAllDay,
            masterId: ev.id,
            origDate: ev.date,
            origEndDate: ev.endDate,
            isMultiDaySegment: true
          }));
        }
        return segments;
      }
      return (ev.date >= startISO && ev.date <= endISO) ? [ev] : [];
    }
    const r = ev.recurrence;
    const out = [];
    const exdates = {};
    if (Array.isArray(r.exdates)) {
      r.exdates.forEach(function (d) { if (typeof d === "string") exdates[d] = true; });
    }
    const startD = Cal.date.parseISODate(startISO);
    const endD = Cal.date.parseISODate(endISO);
    const base = Cal.date.parseISODate(ev.date);
    const untilD = r.until ? Cal.date.parseISODate(r.until) : null;
    const maxCount = (Number.isInteger(r.count) && r.count > 0) ? r.count : null;
    let totalGenerated = 0;

    function emit(d) {
      totalGenerated++;
      const iso = Cal.date.toISODate(d);
      if (d >= startD && d <= endD && !exdates[iso]) {
        out.push(Object.assign({}, ev, { date: iso, masterId: ev.id, isOccurrence: true }));
      }
    }

    if (r.freq === "weekly" && Array.isArray(r.byWeekdays) && r.byWeekdays.length > 0) {
      const uniqueWeekdays = [];
      r.byWeekdays.forEach(function (w) { if (uniqueWeekdays.indexOf(w) === -1) uniqueWeekdays.push(w); });
      uniqueWeekdays.sort(function (a, b) { return (a === 0 ? 7 : a) - (b === 0 ? 7 : b); });
      const weekStart = Cal.date.startOfWeek(base);
      const startWeek = Cal.date.startOfWeek(startD);
      const weeksBetween = Cal.date.daysBetween(weekStart, startWeek) / 7;
      let w = maxCount ? 0 : Math.max(0, Math.floor(weeksBetween / r.interval) - 1);
      let steps = 0;
      for (;; w++) {
        if (steps++ > SAFE_STEPS) break;
        const ws = Cal.date.addDays(weekStart, w * r.interval * 7);
        if (ws > endD || (untilD && ws > untilD)) break;
        for (let i = 0; i < uniqueWeekdays.length; i++) {
          const wd = uniqueWeekdays[i];
          const pos = wd === 0 ? 6 : wd - 1;
          const cand = Cal.date.addDays(ws, pos);
          if (cand < base) continue;
          if (untilD && cand > untilD) continue;
          if (maxCount && totalGenerated >= maxCount) return out;
          if (cand > endD) {
            if (maxCount) return out;
            continue;
          }
          emit(cand);
        }
      }
    } else {
      let k;
      if (maxCount) {
        k = 0;
      } else if (r.freq === "yearly") {
        const yearsBetween = startD.getFullYear() - base.getFullYear();
        k = Math.max(0, Math.floor(yearsBetween / r.interval) - 1);
      } else if (r.freq === "monthly") {
        const monthsBetween = (startD.getFullYear() - base.getFullYear()) * 12 + (startD.getMonth() - base.getMonth());
        k = Math.max(0, Math.floor(monthsBetween / r.interval) - 1);
      } else {
        const stepDays = r.freq === "daily" ? r.interval : r.interval * 7;
        k = Math.max(0, Math.floor(Cal.date.daysBetween(base, startD) / stepDays) - 1);
      }
      let steps = 0;
      for (;; k++) {
        if (steps++ > SAFE_STEPS) break;
        if (maxCount && totalGenerated >= maxCount) break;
        let cur;
        if (r.freq === "daily") cur = Cal.date.addDays(base, k * r.interval);
        else if (r.freq === "monthly") cur = Cal.date.addMonths(base, k * r.interval);
        else if (r.freq === "yearly") cur = Cal.date.addYears(base, k * r.interval);
        else cur = Cal.date.addDays(base, k * r.interval * 7);
        if (untilD && cur > untilD) break;
        if (cur > endD) break;
        emit(cur);
      }
    }
    return out;
  }

  function eventsForDate(iso) {
    return eventsInRange(iso, iso);
  }

  function eventsInRange(startISO, endISO) {
    const out = [];
    state.events.forEach(function (ev) {
      const expanded = expandEventInRange(ev, startISO, endISO);
      for (let i = 0; i < expanded.length; i++) { out.push(expanded[i]); }
    });
    out.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      if (a.start !== b.start) return a.start < b.start ? -1 : 1;
      if (a.end !== b.end) return a.end < b.end ? -1 : 1;
      return a.title.localeCompare(b.title);
    });
    return out;
  }

  function excludeOccurrence(masterId, isoDate) {
    if (readOnly) { saveError = true; return false; }
    const ev = state.events.find(function (e) { return e.id === masterId; });
    if (!ev || !ev.recurrence) return false;
    if (!Array.isArray(ev.recurrence.exdates)) ev.recurrence.exdates = [];
    if (ev.recurrence.exdates.indexOf(isoDate) === -1) {
      const snap = snapshotState();
      ev.recurrence.exdates.push(isoDate);
      ev.updatedAt = Date.now();
      if (!save()) { restoreState(snap); return false; }
      markUserModified();
      notify();
    }
    return true;
  }

  function unexcludeOccurrence(masterId, isoDate) {
    if (readOnly) { saveError = true; return false; }
    const ev = state.events.find(function (e) { return e.id === masterId; });
    if (!ev || !ev.recurrence || !Array.isArray(ev.recurrence.exdates)) return false;
    const idx = ev.recurrence.exdates.indexOf(isoDate);
    if (idx === -1) return false;
    const snap = snapshotState();
    ev.recurrence.exdates.splice(idx, 1);
    ev.updatedAt = Date.now();
    if (!save()) { restoreState(snap); return false; }
    markUserModified();
    notify();
    return true;
  }

  function restoreEvent(ev) {
    if (readOnly) { saveError = true; return false; }
    if (!validateEvent(ev)) return false;
    if (state.events.some(function (e) { return e.id === ev.id; })) return false;
    const snap = snapshotState();
    state.events.push(ev);
    if (!save()) { restoreState(snap); return false; }
    markUserModified();
    notify();
    return true;
  }

  function createEvent(data) {
    if (readOnly) { saveError = true; return null; }
    let rec = data.recurrence !== undefined ? data.recurrence : null;
    if (rec && Array.isArray(rec.byWeekdays)) {
      rec = Object.assign({}, rec, { byWeekdays: rec.byWeekdays.filter(function (v, i, a) { return a.indexOf(v) === i; }) });
    }
    const isAllDay = data.allDay === true;
    const endDate = (data.endDate && data.endDate !== data.date) ? data.endDate : null;
    const ev = {
      id: (typeof crypto !== "undefined" && crypto.randomUUID) ? crypto.randomUUID() : "id-" + Math.random().toString(36).slice(2),
      title: String(data.title || "").trim(),
      date: data.date,
      start: isAllDay ? (data.start || "00:00") : data.start,
      end: isAllDay ? (data.end || "23:59") : data.end,
      categoryId: data.categoryId,
      description: String(data.description || ""),
      recurrence: rec,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    if (isAllDay) ev.allDay = true;
    if (endDate) ev.endDate = endDate;
    if (!validateEvent(ev)) return null;
    const snap = snapshotState();
    state.events.push(ev);
    if (!save()) { restoreState(snap); return null; }
    markUserModified();
    notify();
    return ev;
  }

  function updateEvent(id, data) {
    if (readOnly) { saveError = true; return null; }
    const idx = state.events.findIndex(function (e) { return e.id === id; });
    if (idx === -1) return null;
    const ev = state.events[idx];
    const copy = Object.assign({}, ev);
    if (data.title !== undefined) copy.title = String(data.title).trim();
    if (data.date !== undefined) copy.date = data.date;
    if (data.allDay !== undefined) {
      if (data.allDay) copy.allDay = true;
      else delete copy.allDay;
    }
    if (data.endDate !== undefined) {
      if (data.endDate && data.endDate !== copy.date) copy.endDate = data.endDate;
      else delete copy.endDate;
    }
    if (data.start !== undefined) copy.start = data.start;
    if (data.end !== undefined) copy.end = data.end;
    if (data.categoryId !== undefined) copy.categoryId = data.categoryId;
    if (data.description !== undefined) copy.description = String(data.description);
    if (data.recurrence !== undefined) {
      let rec = data.recurrence;
      if (rec && Array.isArray(rec.byWeekdays)) {
        rec = Object.assign({}, rec, { byWeekdays: rec.byWeekdays.filter(function (v, i, a) { return a.indexOf(v) === i; }) });
      }
      copy.recurrence = rec;
    }
    copy.updatedAt = Date.now();
    if (!validateEvent(copy)) return null;
    const snap = snapshotState();
    state.events[idx] = copy;
    if (!save()) { restoreState(snap); return null; }
    markUserModified();
    notify();
    return copy;
  }

  function deleteEvent(id) {
    if (readOnly) { saveError = true; return false; }
    const before = state.events.length;
    const snap = snapshotState();
    state.events = state.events.filter(function (e) { return e.id !== id; });
    if (state.events.length !== before) {
      if (!save()) { restoreState(snap); return false; }
      markUserModified();
      notify();
      return true;
    }
    return false;
  }

  function setHiddenCategories(arr) {
    const snap = snapshotSettings();
    state.settings.hiddenCategories = Array.isArray(arr) ? arr.slice() : [];
    if (!save()) { restoreSettings(snap); return; }
    notify();
  }

  function setSidebarCollapsed(v) {
    const snap = snapshotSettings();
    state.settings.sidebarCollapsed = !!v;
    if (!save()) { restoreSettings(snap); return; }
    notify();
  }

  function setSettings(partial) {
    if (!partial || typeof partial !== "object") partial = {};
    const snap = snapshotSettings();
    if (partial.hiddenCategories !== undefined) state.settings.hiddenCategories = Array.isArray(partial.hiddenCategories) ? partial.hiddenCategories.slice() : state.settings.hiddenCategories;
    if (partial.sidebarCollapsed !== undefined) state.settings.sidebarCollapsed = !!partial.sidebarCollapsed;
    if (partial.view !== undefined && VALID_VIEWS.indexOf(partial.view) !== -1) state.settings.view = partial.view;
    if (partial.theme !== undefined && (partial.theme === "dark" || partial.theme === "light")) state.settings.theme = partial.theme;
    if (partial.customCategories !== undefined) state.settings.customCategories = normalizeCustomCategories(partial.customCategories);
    if (!save()) { restoreSettings(snap); return; }
    notify();
  }

  function addCategory(cat) {
    if (readOnly) { saveError = true; return null; }
    if (!cat || typeof cat !== "object") return null;
    const name = String(cat.name || "").trim().slice(0, 32);
    const color = typeof cat.color === "string" && /^#[0-9a-fA-F]{6}$/.test(cat.color) ? cat.color : "#c084fc";
    if (!name) return null;
    const id = "cat-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 5);
    const snap = snapshotSettings();
    if (!Array.isArray(state.settings.customCategories)) state.settings.customCategories = [];
    const created = { id: id, name: name, color: color, custom: true };
    state.settings.customCategories.push(created);
    if (!save()) { restoreSettings(snap); return null; }
    notify();
    return created;
  }

  function deleteCategory(id) {
    if (readOnly) { saveError = true; return false; }
    if (CATEGORIES.some(function (c) { return c.id === id; })) return false;
    const list = state.settings.customCategories || [];
    if (!list.some(function (c) { return c.id === id; })) return false;
    const snap = snapshotState();
    state.settings.customCategories = list.filter(function (c) { return c.id !== id; });
    state.settings.hiddenCategories = (state.settings.hiddenCategories || []).filter(function (x) { return x !== id; });
    state.events.forEach(function (ev) {
      if (ev.categoryId === id) { ev.categoryId = "personal"; ev.updatedAt = Date.now(); }
    });
    if (!save()) { restoreState(snap); return false; }
    notify();
    return true;
  }
  function reload() {
    const loaded = load();
    if (loaded && !loaded.__seed && !loaded.__empty) {
      state = { schemaVersion: loaded.schemaVersion || SCHEMA_VERSION, events: loaded.events || [], settings: loaded.settings || state.settings };
      if (loaded.__readonly) readOnly = true;
      else readOnly = false;
    } else if (loaded && loaded.__empty) {
      state = { schemaVersion: SCHEMA_VERSION, events: [], settings: normalizeSettings({}) };
      readOnly = false;
    }
    notify("storage");
  }
  function getSettings() { return state.settings; }

  // Cài đặt AI (API key...) lưu RIÊNG khỏi state: không bị xuất JSON, không bị import ghi đè.
  function defaultAISettings() { return { provider: "gemini", baseUrl: "", model: "", apiKey: "" }; }
  function getAISettings() {
    const out = defaultAISettings();
    try {
      const raw = localStorage.getItem(AI_STORAGE_KEY);
      if (!raw) return out;
      const p = JSON.parse(raw);
      if (p && typeof p === "object") {
        ["provider", "baseUrl", "model", "apiKey"].forEach(function (k) { if (typeof p[k] === "string") out[k] = p[k]; });
      }
    } catch (e) {}
    return out;
  }
  function setAISettings(partial) {
    const next = Object.assign(getAISettings(), partial || {});
    const clean = {};
    ["provider", "baseUrl", "model", "apiKey"].forEach(function (k) { clean[k] = String(next[k] == null ? "" : next[k]).trim(); });
    try { localStorage.setItem(AI_STORAGE_KEY, JSON.stringify(clean)); return true; } catch (e) { return false; }
  }

  function subscribe(fn) {
    if (typeof fn === "function") subscribers.push(fn);
    return function unsubscribe() {
      const i = subscribers.indexOf(fn);
      if (i !== -1) subscribers.splice(i, 1);
    };
  }

  function exportJSON() {
    const out = Object.assign({}, state, { exportedAt: new Date().toISOString(), app: "haha-calendar" });
    return JSON.stringify(out, null, 2);
  }

  function importEvents(records, mode) {
    if (readOnly) { saveError = true; lastReason = "readonly"; return { added: 0, updated: 0, skipped: records ? records.length : 0, duplicatesInFile: 0, saved: false }; }
    if (!Array.isArray(records)) return { added: 0, updated: 0, skipped: 0, duplicatesInFile: 0, saved: false };
    let skipped = 0;
    const seen = {};
    const deduped = [];
    let duplicatesInFile = 0;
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
      if (!validateEvent(copy)) { skipped++; return; }
      if (seen[copy.id]) { duplicatesInFile++; }
      seen[copy.id] = copy;
      // replace in deduped array
      let idx = -1;
      for (let i = 0; i < deduped.length; i++) { if (deduped[i].id === copy.id) { idx = i; break; } }
      if (idx !== -1) deduped[idx] = copy; else deduped.push(copy);
    });
    const snap = snapshotState();
    function failImport() { restoreState(snap); return { added: 0, updated: 0, skipped: records.length, duplicatesInFile: 0, saved: false }; }
    if (mode === "replace") {
      state.events = deduped.slice();
      if (!save()) return failImport();
      markUserModified();
      notify();
      return { added: deduped.length, updated: 0, skipped: skipped, duplicatesInFile: duplicatesInFile, saved: true };
    }
    const map = {};
    state.events.forEach(function (e) { map[e.id] = e; });
    let added = 0, updated = 0;
    deduped.forEach(function (e) {
      if (map[e.id]) updated++; else added++;
      map[e.id] = e;
    });
    state.events = Object.keys(map).map(function (k) { return map[k]; });
    if (!save()) return failImport();
    markUserModified();
    notify();
    return { added: added, updated: updated, skipped: skipped, duplicatesInFile: duplicatesInFile, saved: true };
  }

  function migrate(data) {
    let out = Object.assign({}, data);
    if (!out.schemaVersion) out.schemaVersion = 1;
    backupRaw(JSON.stringify(data));
    out.schemaVersion = SCHEMA_VERSION;
    if (!Array.isArray(out.events)) out.events = [];
    const filtered = filterEvents(out);
    out.events = filtered.events;
    out.settings = normalizeSettings(out.settings);
    return out;
  }

  // ===== Đồng bộ đám mây (Firebase) — store chỉ cung cấp API thuần; không biết gì về Firebase =====
  function readSyncMeta() {
    const out = { uid: null, lastRemoteMs: 0, dirty: false, pristineSeed: false };
    try {
      const raw = localStorage.getItem(SYNC_META_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        if (p && typeof p === "object") {
          if (typeof p.uid === "string" && p.uid) out.uid = p.uid;
          if (typeof p.lastRemoteMs === "number" && isFinite(p.lastRemoteMs)) out.lastRemoteMs = p.lastRemoteMs;
          out.dirty = p.dirty === true;
          out.pristineSeed = p.pristineSeed === true;
        }
      }
    } catch (e) {}
    return out;
  }
  function getSyncMeta() { return readSyncMeta(); }
  function setSyncMeta(partial) {
    const next = Object.assign(readSyncMeta(), partial || {});
    const clean = { uid: next.uid ? String(next.uid) : null, lastRemoteMs: (typeof next.lastRemoteMs === "number" && isFinite(next.lastRemoteMs)) ? next.lastRemoteMs : 0, dirty: !!next.dirty, pristineSeed: !!next.pristineSeed };
    try { localStorage.setItem(SYNC_META_KEY, JSON.stringify(clean)); return true; } catch (e) { return false; }
  }
  function isPristineSeed() { return pristineSeed; }

  // Kiểm tra + chuẩn hóa danh sách sự kiện từ nguồn ngoài (cùng quy tắc importEvents: cắt title/description, bù trường thiếu, validateEvent, khử trùng id).
  function sanitizeRecords(records) {
    const byId = {};
    const order = [];
    let skipped = 0, duplicates = 0;
    records.forEach(function (r) {
      if (!r || typeof r !== "object") { skipped++; return; }
      let copy;
      try { copy = JSON.parse(JSON.stringify(r)); } catch (e) { skipped++; return; }
      if (typeof copy.title === "string" && copy.title.length > 120) copy.title = copy.title.slice(0, 120);
      if (typeof copy.description === "string" && copy.description.length > 2000) copy.description = copy.description.slice(0, 2000);
      if (typeof copy.description !== "string") copy.description = "";
      if (typeof copy.createdAt !== "number") copy.createdAt = Date.now();
      if (typeof copy.updatedAt !== "number") copy.updatedAt = Date.now();
      if (!validateEvent(copy)) { skipped++; return; }
      if (byId[copy.id]) { duplicates++; if (copy.updatedAt >= byId[copy.id].updatedAt) byId[copy.id] = copy; }
      else { byId[copy.id] = copy; order.push(copy.id); }
    });
    return { events: order.map(function (id) { return byId[id]; }), skipped: skipped, duplicates: duplicates };
  }
  function cleanHidden(arr) {
    return arr.filter(function (id) { return typeof id === "string" && getCategories().some(function (c) { return c.id === id; }); });
  }

  // Dữ liệu được phép đẩy lên đám mây: CHỈ events hợp lệ + cài đặt không phụ thuộc thiết bị (hiddenCategories).
  // Không bao giờ gồm cài đặt AI (calendar.v1.ai), sidebarCollapsed, view.
  function getSyncPayload() {
    const events = [];
    state.events.forEach(function (e) { if (validateEvent(e)) events.push(JSON.parse(JSON.stringify(e))); });
    return { schemaVersion: SCHEMA_VERSION, events: events, settings: { hiddenCategories: (state.settings.hiddenCategories || []).slice() } };
  }

  // Áp dụng trạng thái từ đám mây: validate như importEvents, lưu localStorage, notify("remote") (sync bỏ qua → không echo).
  function applyRemoteState(remote) {
    if (readOnly) return { applied: false, reason: "readonly" };
    if (!remote || typeof remote !== "object" || !Array.isArray(remote.events)) return { applied: false, reason: "invalid" };
    if (remote.schemaVersion !== undefined) {
      if (!Number.isInteger(remote.schemaVersion) || remote.schemaVersion < 1) return { applied: false, reason: "invalid" };
      if (remote.schemaVersion > SCHEMA_VERSION) return { applied: false, reason: "too_new" };
    }
    const clean = sanitizeRecords(remote.events);
    if (remote.events.length > 0 && clean.events.length === 0) return { applied: false, reason: "invalid", skipped: clean.skipped };
    const snap = snapshotState();
    state.events = clean.events;
    if (remote.settings && Array.isArray(remote.settings.hiddenCategories)) state.settings.hiddenCategories = cleanHidden(remote.settings.hiddenCategories);
    if (!save()) { restoreState(snap); return { applied: false, reason: lastReason || "save" }; }
    markUserModified();
    notify("remote");
    return { applied: true, count: clean.events.length, skipped: clean.skipped };
  }

  // Sao lưu trạng thái hiện tại vào cơ chế backup có sẵn (tối đa 3 bản) → trả về key để khôi phục.
  function backupState() { return backupRaw(JSON.stringify(state)); }
  function restoreBackup(key) {
    if (readOnly) return false;
    if (typeof key !== "string" || key.indexOf(BACKUP_PREFIX) !== 0) return false;
    let p;
    try { p = JSON.parse(localStorage.getItem(key)); } catch (e) { return false; }
    if (!p || typeof p !== "object" || !Array.isArray(p.events)) return false;
    const clean = sanitizeRecords(p.events);
    const snap = snapshotState();
    state.events = clean.events;
    if (p.settings && Array.isArray(p.settings.hiddenCategories)) state.settings.hiddenCategories = cleanHidden(p.settings.hiddenCategories);
    if (!save()) { restoreState(snap); return false; }
    markUserModified();
    notify();
    return true;
  }

  init();

  Cal.store = {
    CATEGORIES: CATEGORIES,
    getCategories: getCategories,
    addCategory: addCategory,
    deleteCategory: deleteCategory,
    init: init,
    allEvents: allEvents,
    eventsForDate: eventsForDate,
    eventsInRange: eventsInRange,
    expandEventInRange: expandEventInRange,
    getAISettings: getAISettings,
    setAISettings: setAISettings,
    createEvent: createEvent,
    updateEvent: updateEvent,
    deleteEvent: deleteEvent,
    excludeOccurrence: excludeOccurrence,
    unexcludeOccurrence: unexcludeOccurrence,
    restoreEvent: restoreEvent,
    setHiddenCategories: setHiddenCategories,
    setSidebarCollapsed: setSidebarCollapsed,
    setSettings: setSettings,
    getSettings: getSettings,
    subscribe: subscribe,
    exportJSON: exportJSON,
    importEvents: importEvents,
    validateEvent: validateEvent,
    migrate: migrate,
    reload: reload,
    applyRemoteState: applyRemoteState,
    getSyncPayload: getSyncPayload,
    getSyncMeta: getSyncMeta,
    setSyncMeta: setSyncMeta,
    isPristineSeed: isPristineSeed,
    backupState: backupState,
    restoreBackup: restoreBackup,
    getState: function () { return state; },
    isReadOnly: function () { return readOnly; },
    saveError: function () { return saveError; },
    lastSaveReason: lastSaveReason,
    getBanner: function () { return banner; }
  };
})();
