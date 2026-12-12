(function () {
  "use strict";
  const Cal = (window.Cal = window.Cal || {});

  function pad(n) { return String(n).padStart(2, "0"); }

  function startOfDay(d) {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    return x;
  }

  function startOfWeek(d) {
    const x = startOfDay(d);
    const day = x.getDay(); // 0 Sun .. 6 Sat
    const diff = (day === 0 ? -6 : 1 - day); // Monday
    x.setDate(x.getDate() + diff);
    return x;
  }

  function startOfMonth(d) {
    const x = startOfDay(d);
    x.setDate(1);
    return x;
  }

  function addDays(d, n) {
    const x = new Date(d);
    x.setDate(x.getDate() + n);
    return x;
  }

  function addYears(d, n) {
    const x = new Date(d);
    const origMonth = x.getMonth();
    const origDay = x.getDate();
    const y = x.getFullYear() + n;
    x.setFullYear(y);
    // clamp 29/02 -> 28/02 nếu năm đích không nhuận
    if (origMonth === 1 && origDay === 29 && x.getMonth() !== 1) {
      x.setMonth(1);
      x.setDate(28);
    }
    return x;
  }

  function addMonths(d, n) {
    const x = new Date(d);
    const day = x.getDate();
    x.setMonth(x.getMonth() + n);
    if (x.getDate() !== day) x.setDate(0);
    return x;
  }

  function isSameDay(a, b) {
    return a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() &&
      a.getDate() === b.getDate();
  }

  function toISODate(d) {
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function parseISODate(s) {
    if (typeof s !== "string") return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m) return null;
    const y = +m[1], mo = +m[2] - 1, da = +m[3];
    const d = new Date(y, mo, da);
    if (d.getFullYear() !== y || d.getMonth() !== mo || d.getDate() !== da) return null;
    return d;
  }

  function parseTime(s) {
    if (typeof s !== "string") return null;
    const m = /^(\d{2}):(\d{2})$/.exec(s);
    if (!m) return null;
    const h = +m[1], mi = +m[2];
    if (h < 0 || h > 23 || mi < 0 || mi > 59) return null;
    return h * 60 + mi;
  }

  function toTime(mins) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return pad(h) + ":" + pad(m);
  }

  function formatTime(d) {
    return pad(d.getHours()) + ":" + pad(d.getMinutes());
  }

  function daysBetween(a, b) {
    const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
    const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
    return Math.round((utcB - utcA) / 86400000);
  }

  function monthTitle(d) {
    return "Tháng " + (d.getMonth() + 1) + ", " + d.getFullYear();
  }

  function weekRangeTitle(d) {
    const s = startOfWeek(d);
    const e = addDays(s, 6);
    const f = new Intl.DateTimeFormat("vi-VN", { day: "numeric", month: "numeric" });
    return f.format(s) + " – " + new Intl.DateTimeFormat("vi-VN", { day: "numeric", month: "numeric", year: "numeric" }).format(e);
  }

  function dayTitle(d) {
    return new Intl.DateTimeFormat("vi-VN", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(d);
  }

  function snap30(mins) {
    return Math.round(mins / 30) * 30;
  }

  function yToMinutes(y, pxPerHour) {
    return Math.max(0, Math.min(24 * 60, Math.floor(y / pxPerHour * 60)));
  }

  function snapMinutes(mins, step) {
    return Math.round(mins / step) * step;
  }

  function minutesToHHmm(mins) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
  }

  Cal.date = {
    pad, startOfDay, startOfWeek, startOfMonth, addDays, addYears, addMonths, isSameDay,
    toISODate, parseISODate, parseTime, toTime, formatTime, daysBetween,
    monthTitle, weekRangeTitle, dayTitle, snap30, yToMinutes, snapMinutes, minutesToHHmm
  };
})();
