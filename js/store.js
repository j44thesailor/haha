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

  let state = { schemaVersion: SCHEMA_VERSION, events: [], settings: { hiddenCategories: [], sidebarCollapsed: false } };
  const subscribers = [];

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return null;
      if (parsed.schemaVersion !== SCHEMA_VERSION) return null;
      if (!Array.isArray(parsed.events)) return null;
      if (!parsed.settings || typeof parsed.settings !== "object") parsed.settings = {};
      if (!Array.isArray(parsed.settings.hiddenCategories)) parsed.settings.hiddenCategories = [];
      if (typeof parsed.settings.sidebarCollapsed !== "boolean") parsed.settings.sidebarCollapsed = false;
      return parsed;
    } catch (e) {
      return null;
    }
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {}
  }

  function notify() {
    subscribers.forEach(function (fn) { try { fn(state); } catch (e) {} });
  }

  function init() {
    const loaded = load();
    if (loaded) {
      state = loaded;
    } else {
      state = { schemaVersion: SCHEMA_VERSION, events: [], settings: { hiddenCategories: [], sidebarCollapsed: false } };
      seedSampleEvents();
      save();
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

  function validateEvent(e) {
    if (!e || typeof e !== "object") return false;
    if (typeof e.id !== "string" || !e.id) return false;
    if (typeof e.title !== "string") return false;
    if (!Cal.date.parseISODate(e.date)) return false;
    if (Cal.date.parseTime(e.start) === null) return false;
    if (Cal.date.parseTime(e.end) === null) return false;
    if (Cal.date.parseTime(e.end) <= Cal.date.parseTime(e.start)) return false;
    if (!CATEGORIES.some(function (c) { return c.id === e.categoryId; })) return false;
    if (typeof e.description !== "string") e.description = "";
    if (typeof e.createdAt !== "number") e.createdAt = Date.now();
    if (typeof e.updatedAt !== "number") e.updatedAt = Date.now();
    return true;
  }

  function allEvents() { return state.events.slice(); }

  function eventsForDate(iso) {
    return state.events.filter(function (e) { return e.date === iso; });
  }

  function eventsInRange(startISO, endISO) {
    return state.events.filter(function (e) { return e.date >= startISO && e.date <= endISO; });
  }

  function createEvent(data) {
    const ev = {
      id: (typeof crypto !== "undefined" && crypto.randomUUID) ? crypto.randomUUID() : "id-" + Math.random().toString(36).slice(2),
      title: String(data.title || "").trim(),
      date: data.date,
      start: data.start,
      end: data.end,
      categoryId: data.categoryId,
      description: String(data.description || ""),
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    if (!validateEvent(ev)) return null;
    state.events.push(ev);
    save();
    notify();
    return ev;
  }

  function updateEvent(id, data) {
    const idx = state.events.findIndex(function (e) { return e.id === id; });
    if (idx === -1) return null;
    const ev = state.events[idx];
    if (data.title !== undefined) ev.title = String(data.title).trim();
    if (data.date !== undefined) ev.date = data.date;
    if (data.start !== undefined) ev.start = data.start;
    if (data.end !== undefined) ev.end = data.end;
    if (data.categoryId !== undefined) ev.categoryId = data.categoryId;
    if (data.description !== undefined) ev.description = String(data.description);
    ev.updatedAt = Date.now();
    if (!validateEvent(ev)) return null;
    save();
    notify();
    return ev;
  }

  function deleteEvent(id) {
    const before = state.events.length;
    state.events = state.events.filter(function (e) { return e.id !== id; });
    if (state.events.length !== before) {
      save();
      notify();
      return true;
    }
    return false;
  }

  function setHiddenCategories(arr) {
    state.settings.hiddenCategories = Array.isArray(arr) ? arr.slice() : [];
    save();
    notify();
  }

  function setSidebarCollapsed(v) {
    state.settings.sidebarCollapsed = !!v;
    save();
    notify();
  }

  function getSettings() { return state.settings; }

  function subscribe(fn) {
    if (typeof fn === "function") subscribers.push(fn);
    return function unsubscribe() {
      const i = subscribers.indexOf(fn);
      if (i !== -1) subscribers.splice(i, 1);
    };
  }

  function exportJSON() {
    return JSON.stringify(state, null, 2);
  }

  function importEvents(records, mode) {
    // records: array of event objects. mode: 'merge' | 'replace'
    if (!Array.isArray(records)) return { added: 0, skipped: 0 };
    let skipped = 0;
    const valid = [];
    records.forEach(function (r) {
      const copy = Object.assign({}, r);
      if (!validateEvent(copy)) { skipped++; return; }
      valid.push(copy);
    });
    if (mode === "replace") {
      state.events = valid;
    } else {
      const map = {};
      state.events.forEach(function (e) { map[e.id] = e; });
      valid.forEach(function (e) { map[e.id] = e; });
      state.events = Object.keys(map).map(function (k) { return map[k]; });
    }
    save();
    notify();
    return { added: valid.length, skipped: skipped };
  }

  function migrate() { /* placeholder for future schema versions */ }

  init();

  Cal.store = {
    CATEGORIES: CATEGORIES,
    init: init,
    allEvents: allEvents,
    eventsForDate: eventsForDate,
    eventsInRange: eventsInRange,
    createEvent: createEvent,
    updateEvent: updateEvent,
    deleteEvent: deleteEvent,
    setHiddenCategories: setHiddenCategories,
    setSidebarCollapsed: setSidebarCollapsed,
    getSettings: getSettings,
    subscribe: subscribe,
    exportJSON: exportJSON,
    importEvents: importEvents,
    validateEvent: validateEvent,
    migrate: migrate,
    getState: function () { return state; }
  };
})();
