const { fresh } = require("./helpers.js");
const EMPTY = JSON.stringify({ schemaVersion: 1, events: [], settings: { hiddenCategories: [], sidebarCollapsed: false } });

const KNOWN_FAILING = new Set([
  "B3: corrupted/schemaVersion=2 does not overwrite",
  "B3b: schemaVersion=2 does not overwrite",
  "B4: skips null records on load",
  "B8: updateEvent invalid keeps state unchanged",
  "B18: importEvents dedupes duplicate ids in count"
]);

const results = [];
function test(name, fn) {
  try {
    fn();
    results.push({ name: name, pass: true });
  } catch (e) {
    results.push({ name: name, pass: false, err: e && e.message ? e.message : String(e) });
  }
}
function assert(cond, msg) { if (!cond) throw new Error(msg || "assertion failed"); }

// date.js
test("parseISODate rejects invalid", function () {
  const { Cal } = fresh();
  assert(Cal.date.parseISODate("2026-02-30") === null);
  assert(Cal.date.parseISODate("abc") === null);
  assert(Cal.date.parseISODate(null) === null);
  const d = Cal.date.parseISODate("2026-02-28");
  assert(d && d.getFullYear() === 2026);
});

test("startOfWeek returns Monday including Sunday", function () {
  const { Cal } = fresh();
  const sun = new Date(2026, 0, 4);
  const mon = Cal.date.startOfWeek(sun);
  assert(mon.getDay() === 1);
});

test("addMonths clamps 31/1 -> 28/2", function () {
  const { Cal } = fresh();
  const d = Cal.date.addMonths(new Date(2026, 0, 31), 1);
  assert(d.getDate() === 28 && d.getMonth() === 1);
});

test("parseTime rejects 24:00 and 9:00", function () {
  const { Cal } = fresh();
  assert(Cal.date.parseTime("24:00") === null);
  assert(Cal.date.parseTime("9:00") === null);
  assert(Cal.date.parseTime("09:00") === 540);
});

test("snapMinutes", function () {
  const { Cal } = fresh();
  assert(Cal.date.snapMinutes(10, 15) === 15);
  assert(Cal.date.snapMinutes(7, 15) === 0);
});

test("daysBetween", function () {
  const { Cal } = fresh();
  const a = new Date(2026, 0, 1);
  const b = new Date(2026, 0, 5);
  assert(Cal.date.daysBetween(a, b) === 4);
});

// store.js
test("createEvent valid/invalid", function () {
  const { Cal } = fresh(EMPTY);
  const ev = Cal.store.createEvent({ title: "t", date: "2026-01-01", start: "09:00", end: "10:00", categoryId: "work" });
  assert(ev && ev.id);
  assert(Cal.store.createEvent({ title: "t", date: "2026-01-01", start: "10:00", end: "09:00", categoryId: "work" }) === null);
  assert(Cal.store.createEvent({ title: "t", date: "2026-01-01", start: "09:00", end: "10:00", categoryId: "nope" }) === null);
  assert(Cal.store.createEvent({ title: "t", date: "bad", start: "09:00", end: "10:00", categoryId: "work" }) === null);
});

test("updateEvent", function () {
  const { Cal } = fresh(EMPTY);
  const ev = Cal.store.createEvent({ title: "t", date: "2026-01-01", start: "09:00", end: "10:00", categoryId: "work" });
  const u = Cal.store.updateEvent(ev.id, { title: "x" });
  assert(u && u.title === "x");
  assert(Cal.store.allEvents()[0].title === "x");
});

test("deleteEvent", function () {
  const { Cal } = fresh(EMPTY);
  const ev = Cal.store.createEvent({ title: "t", date: "2026-01-01", start: "09:00", end: "10:00", categoryId: "work" });
  assert(Cal.store.deleteEvent(ev.id) === true);
  assert(Cal.store.allEvents().length === 0);
  assert(Cal.store.deleteEvent("nope") === false);
});

test("importEvents merge/replace counts", function () {
  const { Cal } = fresh(EMPTY);
  Cal.store.createEvent({ title: "a", date: "2026-01-01", start: "09:00", end: "10:00", categoryId: "work" });
  const recs = [
    { id: "r1", title: "b", date: "2026-01-02", start: "09:00", end: "10:00", categoryId: "work" },
    { id: "bad", title: "c", date: "bad", start: "09:00", end: "10:00", categoryId: "work" }
  ];
  const r = Cal.store.importEvents(recs, "merge");
  assert(r.added === 1 && r.skipped === 1, JSON.stringify(r));
  assert(Cal.store.allEvents().length === 2);

  const r2 = Cal.store.importEvents([
    { id: "r2", title: "z", date: "2026-01-03", start: "09:00", end: "10:00", categoryId: "work" }
  ], "replace");
  assert(r2.added === 1);
  assert(Cal.store.allEvents().length === 1);
});

test("exportJSON import roundtrip", function () {
  const { Cal } = fresh(EMPTY);
  Cal.store.createEvent({ title: "t", date: "2026-01-01", start: "09:00", end: "10:00", categoryId: "work", description: "d" });
  const json = Cal.store.exportJSON();
  const { fresh: f2 } = require("./helpers.js");
  const { Cal: Cal2 } = f2(EMPTY);
  const parsed = JSON.parse(json).events;
  const res = Cal2.store.importEvents(parsed, "replace");
  assert(res.added === 1);
  assert(Cal2.store.allEvents()[0].title === "t");
});

test("seed sample when empty", function () {
  const { Cal } = fresh();
  assert(Cal.store.allEvents().length > 0);
});

// KNOWN_FAILING tests
test("B3: corrupted/schemaVersion=2 does not overwrite", function () {
  const raw = "not json {";
  const { data } = fresh(raw);
  assert(data["calendar.v1"] === raw, "overwritten");
});

test("B3b: schemaVersion=2 does not overwrite", function () {
  const raw = JSON.stringify({ schemaVersion: 2, events: [{ id: "x" }], settings: { hiddenCategories: [], sidebarCollapsed: false } });
  const { data } = fresh(raw);
  assert(data["calendar.v1"] === raw, "overwritten");
});

test("B4: skips null records on load", function () {
  const rec = { id: "ok", title: "t", date: "2026-01-01", start: "09:00", end: "10:00", categoryId: "work", description: "", createdAt: 1, updatedAt: 1 };
  const raw = JSON.stringify({ schemaVersion: 1, events: [null, rec], settings: { hiddenCategories: [], sidebarCollapsed: false } });
  const { Cal } = fresh(raw);
  const evs = Cal.store.allEvents();
  assert(evs.length === 1 && evs[0].id === "ok", JSON.stringify(evs));
});

test("B8: updateEvent invalid keeps state unchanged", function () {
  const { Cal } = fresh(EMPTY);
  const ev = Cal.store.createEvent({ title: "t", date: "2026-01-01", start: "09:00", end: "10:00", categoryId: "work" });
  const before = JSON.stringify(Cal.store.allEvents());
  const r = Cal.store.updateEvent(ev.id, { end: "00:00" });
  assert(r === null);
  assert(JSON.stringify(Cal.store.allEvents()) === before, "state changed");
});

test("B18: importEvents dedupes duplicate ids in count", function () {
  const { Cal } = fresh(EMPTY);
  const recs = [
    { id: "dup", title: "a", date: "2026-01-01", start: "09:00", end: "10:00", categoryId: "work" },
    { id: "dup", title: "b", date: "2026-01-02", start: "09:00", end: "10:00", categoryId: "work" }
  ];
  const r = Cal.store.importEvents(recs, "merge");
  assert(r.added === 1, JSON.stringify(r));
});

let pass = 0, fail = 0, knownFail = 0, knownPass = 0;
for (const r of results) {
  const isKnown = KNOWN_FAILING.has(r.name);
  if (r.pass) {
    if (isKnown) { knownPass++; console.log("KNOWN-FAILING PASSED (unexpected): " + r.name); }
    else { pass++; console.log("PASS: " + r.name); }
  } else {
    if (isKnown) { knownFail++; console.log("KNOWN-FAILING (expected): " + r.name + " -> " + r.err); }
    else { fail++; console.log("FAIL: " + r.name + " -> " + r.err); }
  }
}
console.log("");
console.log("pass=" + pass + " fail=" + fail + " known-failing=" + knownFail + " known-passed=" + knownPass);
process.exit(fail === 0 && knownPass === 0 ? 0 : 1);
