import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DATA_KEY, V1_KEYS, emptyData, normalizeData, addCourse, updateCourse,
  ensureCourse, deleteCourse, addFocusSession, createStore,
} from "../js/store.js";

function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

function seq() {
  let n = 0;
  return (prefix) => `${prefix}${++n}`;
}

test("addCourse validates the name", () => {
  const data = emptyData();
  assert.deepEqual(addCourse(data, { name: "   " }), { ok: false, error: "name-required" });
  assert.deepEqual(addCourse(data, { name: "x".repeat(121) }), { ok: false, error: "name-too-long" });
  const ok = addCourse(data, { name: " Calculus II " });
  assert.equal(ok.ok, true);
  assert.equal(ok.course.name, "Calculus II");
  assert.match(ok.course.color, /^#[0-9a-fA-F]{6}$/);
  assert.ok(!Number.isNaN(Date.parse(ok.course.createdAt)));
  assert.deepEqual(addCourse(data, { name: "calculus ii" }), { ok: false, error: "name-taken" });
  assert.equal(addCourse(data, { name: "x".repeat(120) }).ok, true);
  assert.equal(data.courses.length, 2);
});

test("addCourse cleans optional fields", () => {
  const data = emptyData();
  const a = addCourse(data, { name: "A", color: "bad", credits: 31, focusGoalHours: 0, code: " M1 ", instructor: "" }).course;
  assert.equal(a.credits, null);
  assert.equal(a.focusGoalHours, null);
  assert.equal(a.code, "M1");
  assert.equal(a.instructor, "");
  assert.notEqual(a.color, "bad");
  const b = addCourse(data, { name: "B", color: "#112233", credits: "2.5", focusGoalHours: 168 }).course;
  assert.equal(b.color, "#112233");
  assert.equal(b.credits, 2.5);
  assert.equal(b.focusGoalHours, 168);
  const c = addCourse(data, { name: "C", credits: 0, focusGoalHours: 169 }).course;
  assert.equal(c.credits, 0);
  assert.equal(c.focusGoalHours, null);
  assert.equal(addCourse(data, { name: "D", credits: "" }).course.credits, null);
});

test("addCourse uses injected id and time", () => {
  const data = emptyData();
  const r = addCourse(data, { name: "A" }, { id: "c_fixed", now: new Date("2026-01-02T03:04:05Z") });
  assert.equal(r.course.id, "c_fixed");
  assert.equal(r.course.createdAt, "2026-01-02T03:04:05.000Z");
});

test("updateCourse edits, excludes itself from uniqueness, reports not-found", () => {
  const data = emptyData();
  const a = addCourse(data, { name: "Alpha" }).course;
  addCourse(data, { name: "Beta" });
  assert.deepEqual(updateCourse(data, "nope", { name: "Z" }), { ok: false, error: "not-found" });
  assert.equal(updateCourse(data, a.id, { name: "ALPHA", color: "#000000" }).ok, true);
  assert.equal(data.courses[0].name, "ALPHA");
  assert.equal(data.courses[0].color, "#000000");
  assert.deepEqual(updateCourse(data, a.id, { name: "beta" }), { ok: false, error: "name-taken" });
  assert.deepEqual(updateCourse(data, a.id, { name: "" }), { ok: false, error: "name-required" });
  assert.equal(data.courses[0].name, "ALPHA");
});

test("ensureCourse matches ignoring case and spacing, else creates", () => {
  const data = emptyData();
  const id = addCourse(data, { name: "Calculus II" }).course.id;
  assert.equal(ensureCourse(data, " Calculus II ", "#000000"), id);
  assert.equal(ensureCourse(data, "calculus ii", "#000000"), id);
  assert.equal(data.courses.length, 1);
  const id2 = ensureCourse(data, "Physics", "#123456");
  assert.notEqual(id2, id);
  assert.equal(data.courses.length, 2);
  assert.equal(data.courses[1].color, "#123456");
});

test("deleteCourse removes classes and unassigns the rest", () => {
  const data = emptyData();
  const id = addCourse(data, { name: "Calc" }).course.id;
  const other = addCourse(data, { name: "Other" }).course.id;
  data.classes.push(
    { id: "k1", courseId: id }, { id: "k2", courseId: id }, { id: "k3", courseId: other },
  );
  data.exams.push({ id: "e1", name: "M", date: "2027-01-01", courseId: id });
  data.todos.push({ id: "t1", title: "T", deadline: "", done: false, courseId: id });
  data.notes.push({ id: "n1", title: "N", content: "", courseId: id });
  data.focusSessions.push({ id: "f1", courseId: id, minutes: 25, endedAt: "x" });
  data.lastFocusCourseId = id;
  assert.deepEqual(deleteCourse(data, id), { removedClasses: 2 });
  assert.equal(data.courses.length, 1);
  assert.deepEqual(data.classes.map((c) => c.id), ["k3"]);
  assert.equal(data.exams[0].courseId, null);
  assert.equal(data.todos[0].courseId, null);
  assert.equal(data.notes[0].courseId, null);
  assert.equal(data.focusSessions[0].courseId, null);
  assert.equal(data.lastFocusCourseId, null);
  assert.deepEqual(deleteCourse(data, "missing"), { removedClasses: 0 });
});

test("addFocusSession appends a session", () => {
  const data = emptyData();
  addFocusSession(data, { courseId: null, minutes: 25, endedAt: "2026-12-16T10:00:00.000Z" }, { id: "f1" });
  assert.deepEqual(data.focusSessions, [{ id: "f1", courseId: null, minutes: 25, endedAt: "2026-12-16T10:00:00.000Z" }]);
  addFocusSession(data, { courseId: "c", minutes: 10, endedAt: "z" });
  assert.equal(data.focusSessions.length, 2);
  assert.ok(data.focusSessions[1].id);
});

test("normalizeData survives bad input", () => {
  assert.deepEqual(normalizeData(null), emptyData());
  assert.deepEqual(normalizeData(undefined), emptyData());
  assert.deepEqual(normalizeData("junk"), emptyData());
  assert.deepEqual(normalizeData([]), emptyData());
  const d = normalizeData({ version: 2, exams: "x", classes: [{ courseId: "missing" }] });
  assert.deepEqual(d.exams, []);
  assert.deepEqual(d.classes, []);
  assert.equal(d.version, 2);
  assert.doesNotThrow(() => normalizeData({ courses: [null, 5, "x", { name: {} }], classes: [null], notes: [[]], focusSessions: 3 }));
});

test("normalizeData keeps valid items and repairs references", () => {
  const good = { id: "k1", courseId: "c1", type: "lecture", format: "physical", venue: "R1", day: 0, start: "10:00", end: "11:30" };
  const d = normalizeData({
    version: 2,
    courses: [
      { id: "c1", name: "Calc", color: "#112233", code: "", instructor: "", credits: 4, focusGoalHours: 5, createdAt: "2026-01-01T00:00:00.000Z" },
      { id: "c2", name: "Physics" },
      { id: "c3", name: "  " },
      { id: "c4", name: "CALC" },
      { id: "c1", name: "Dup id" },
    ],
    classes: [
      good,
      { ...good, id: "k2", day: 7 },
      { ...good, id: "k3", start: "07:00" },
      { ...good, id: "k4", end: "20:30" },
      { ...good, id: "k5", start: "11:00", end: "11:00" },
      { ...good, id: "k6", courseId: "zzz" },
    ],
    exams: [
      { id: "e1", name: "Mid", date: "2027-01-12", courseId: "gone" },
      { id: "e2", name: "Final", date: "2027-02-01", courseId: "c1" },
      null,
    ],
    todos: [{ id: "t1", title: "PS", deadline: "2026-12-18", done: true, courseId: "c1" }, { title: 4 }],
    notes: [{ id: "n1", title: "N", content: "<p>x</p>", courseId: "gone", createdAt: "a", updatedAt: "b" }],
    focusSessions: [{ id: "f1", courseId: "gone", minutes: 25, endedAt: "x" }, { id: "f2", courseId: "c1", minutes: -5, endedAt: "x" }],
    openNoteId: "n1",
    lastFocusCourseId: "gone",
  });
  assert.deepEqual(d.courses.map((c) => c.id), ["c1", "c2"]);
  assert.equal(d.courses[1].color.length, 7);
  assert.deepEqual(d.classes.map((c) => c.id), ["k1"]);
  assert.deepEqual(d.exams.map((e) => [e.id, e.courseId]), [["e1", null], ["e2", "c1"]]);
  assert.equal(d.todos.length, 1);
  assert.equal(d.todos[0].done, true);
  assert.equal(d.notes[0].courseId, null);
  assert.deepEqual(d.focusSessions.map((f) => [f.id, f.courseId]), [["f1", null]]);
  assert.equal(d.openNoteId, "n1");
  assert.equal(d.lastFocusCourseId, null);
});

test("normalizeData clears openNoteId for a missing note", () => {
  assert.equal(normalizeData({ notes: [], openNoteId: "x" }).openNoteId, null);
});

test("createStore starts empty, persists updates and notifies", () => {
  const storage = fakeStorage();
  const store = createStore({ storage, newId: seq(), now: () => new Date("2026-12-16T00:00:00Z") });
  assert.deepEqual(store.get(), emptyData());
  const seen = [];
  const off = store.subscribe((data, meta) => seen.push([data.courses.length, meta]));
  assert.equal(store.update((d) => { addCourse(d, { name: "Calc" }); }), true);
  assert.deepEqual(seen, [[1, { source: "local" }]]);
  assert.equal(JSON.parse(storage.getItem(DATA_KEY)).courses.length, 1);
  off();
  store.update((d) => { addCourse(d, { name: "Phys" }); });
  assert.equal(seen.length, 1);
  store.get().courses.length = 0;
  assert.equal(store.get().courses.length, 2, "get returns a snapshot");
  const again = createStore({ storage });
  assert.equal(again.get().courses.length, 2);
});

test("createStore loads corrupt storage as empty without throwing", () => {
  const store = createStore({ storage: fakeStorage({ [DATA_KEY]: "{not json" }) });
  assert.deepEqual(store.get(), emptyData());
});

test("a throwing mutator leaves state unchanged", () => {
  const store = createStore({ storage: fakeStorage() });
  assert.throws(() => store.update((d) => { addCourse(d, { name: "A" }); throw new Error("boom"); }));
  assert.equal(store.get().courses.length, 0);
});

test("storage full keeps state in memory and reports saveFailed", () => {
  const storage = fakeStorage();
  const store = createStore({ storage });
  assert.equal(store.update((d) => { addCourse(d, { name: "A" }); }), true);
  const seen = [];
  store.subscribe((data, meta) => seen.push(meta));
  storage.setItem = () => { throw new Error("QuotaExceededError"); };
  assert.equal(store.update((d) => { addCourse(d, { name: "B" }); }), false);
  assert.equal(store.get().courses.length, 2);
  assert.deepEqual(seen, [{ source: "local", saveFailed: true }]);
});

test("handleStorageEvent reloads on DATA_KEY and flags old versions", () => {
  const storage = fakeStorage();
  let old = 0;
  const store = createStore({ storage, onOldVersion: () => { old += 1; } });
  const seen = [];
  store.subscribe((data, meta) => seen.push([data.courses.length, meta.source]));
  store.handleStorageEvent({ key: V1_KEYS.exams });
  assert.equal(old, 1);
  assert.equal(seen.length, 0);
  store.handleStorageEvent({ key: "other" });
  assert.equal(old, 1);
  const other = emptyData();
  addCourse(other, { name: "Remote" });
  store.handleStorageEvent({ key: DATA_KEY, newValue: JSON.stringify(other) });
  assert.deepEqual(seen, [[1, "other-tab"]]);
  assert.equal(store.get().courses.length, 1);
  store.handleStorageEvent({ key: DATA_KEY, newValue: null });
  assert.equal(store.get().courses.length, 0);
});

test("normalizeData coerces class type and format to the allowed values", () => {
  const base = { courseId: "c1", venue: "", day: 0, start: "10:00", end: "11:00" };
  const d = normalizeData({
    courses: [{ id: "c1", name: "Calc" }],
    classes: [
      { ...base, id: "a", type: "banana", format: "x" },
      { ...base, id: "b", type: "tutorial", format: "online" },
      { ...base, id: "c" },
    ],
  });
  const by = Object.fromEntries(d.classes.map((k) => [k.id, [k.type, k.format]]));
  assert.deepEqual(by.a, ["lecture", "physical"]);
  assert.deepEqual(by.b, ["tutorial", "online"]);
  assert.deepEqual(by.c, ["lecture", "physical"]);
});
