import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DATA_KEY, V1_KEYS, emptyData, normalizeData, addCourse, updateCourse,
  ensureCourse, deleteCourse, addFocusSession, createStore, migrateV1, migrateToV4, setSemester,
  canPlanOn, addWorkDay, removeWorkDay, moveWorkDay, unplanPast, setTodoDone,
  DATA_VERSION, cancelOccurrence, changeOccurrence, restoreOccurrence,
  addAssessment, updateAssessment, removeAssessment, setCourseGrade, setCourseTarget, setGradeScale, setGpaPlan,
  addPastSemester, renamePastSemester, movePastSemester, deletePastSemester, addPastCourse, updatePastCourse, deletePastCourse,
  finishSemester, undoFinishSemester, addEvent, updateEvent, deleteEvent,
} from "../js/store.js";
import { EXAMPLE_SCALE } from "../js/gradecalc.js";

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
  assert.deepEqual(deleteCourse(data, id), { removedClasses: 2, removedMarks: 0 });
  assert.equal(data.courses.length, 1);
  assert.deepEqual(data.classes.map((c) => c.id), ["k3"]);
  assert.equal(data.exams[0].courseId, null);
  assert.equal(data.todos[0].courseId, null);
  assert.equal(data.notes[0].courseId, null);
  assert.equal(data.focusSessions[0].courseId, null);
  assert.equal(data.lastFocusCourseId, null);
  assert.deepEqual(deleteCourse(data, "missing"), { removedClasses: 0, removedMarks: 0 });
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
  assert.equal(d.version, DATA_VERSION);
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

// ---- Conversion from version 1 ----

const V1_NOW = new Date("2026-12-16T08:00:00Z");
const klass = (id, name, day, color, extra = {}) => ({
  id, name, venue: "R1", type: "lecture", format: "physical", day, start: "10:00", end: "11:30", color, ...extra,
});
function v1Fixture(overrides = {}) {
  return {
    [V1_KEYS.classes]: JSON.stringify([
      klass("k1", "Calculus II", 0, "#E36B2C"),
      klass("k2", "calculus ii ", 3, "#E36B2C", { type: "tutorial" }),
      klass("k3", "Data & Society", 1, "#1683B5"),
    ]),
    [V1_KEYS.exams]: JSON.stringify([{ id: "e1", name: "Midterm", date: "2027-01-12" }]),
    [V1_KEYS.todos]: JSON.stringify([
      { id: "t1", title: "Problem set", deadline: "2026-12-18", done: false },
      { id: "t2", title: "Read ch. 3", deadline: "2026-12-20", done: true },
    ]),
    [V1_KEYS.notes]: JSON.stringify({ title: "Week 1", content: "<p>hi</p>", format: "rich-html" }),
    ...overrides,
  };
}
function runMigrate(map, extra = {}) {
  const warnings = [];
  const data = migrateV1((k) => (k in map ? map[k] : null), {
    newId: seq(), now: () => V1_NOW, markdownToHtml: (md) => `<md>${md}</md>`, warn: (m) => warnings.push(m), ...extra,
  });
  return { data, warnings };
}

test("migrateV1 groups classes into courses and converts the rest", () => {
  const { data, warnings } = runMigrate(v1Fixture());
  assert.deepEqual(warnings, []);
  assert.equal(data.version, DATA_VERSION);
  assert.equal(data.courses.length, 2);
  assert.equal(data.courses[0].name, "Calculus II");
  assert.equal(data.courses[0].color, "#E36B2C");
  assert.equal(data.courses[1].name, "Data & Society");
  assert.equal(data.courses[1].color, "#1683B5");
  assert.equal(data.classes.length, 3);
  assert.deepEqual(data.classes.map((k) => k.id), ["k1", "k2", "k3"]);
  assert.equal(data.classes[0].courseId, data.courses[0].id);
  assert.equal(data.classes[1].courseId, data.courses[0].id);
  assert.equal(data.classes[2].courseId, data.courses[1].id);
  assert.equal(data.classes[1].type, "tutorial");
  for (const k of data.classes) {
    assert.equal("name" in k, false);
    assert.equal("color" in k, false);
  }
  assert.deepEqual(data.exams, [{ id: "e1", name: "Midterm", date: "2027-01-12", courseId: null, updatedAt: "" }]);
  assert.deepEqual(data.todos.map((t) => [t.id, t.title, t.deadline, t.done, t.courseId]), [
    ["t1", "Problem set", "2026-12-18", false, null],
    ["t2", "Read ch. 3", "2026-12-20", true, null],
  ]);
  assert.equal(data.notes.length, 1);
  assert.equal(data.notes[0].title, "Week 1");
  assert.equal(data.notes[0].content, "<p>hi</p>");
  assert.equal(data.notes[0].courseId, null);
  assert.equal(data.notes[0].createdAt, "2026-12-16T08:00:00.000Z");
  assert.equal(data.notes[0].updatedAt, "2026-12-16T08:00:00.000Z");
  assert.equal(data.openNoteId, data.notes[0].id);
  assert.deepEqual(data.focusSessions, []);
});

test("migrateV1 converts a Markdown note with the injected converter", () => {
  const notes = JSON.stringify({ title: "MD", content: "# Hi", format: "markdown" });
  const { data } = runMigrate(v1Fixture({ [V1_KEYS.notes]: notes }));
  assert.equal(data.notes[0].content, "<md># Hi</md>");
});

test("migrateV1 skips an empty untitled note", () => {
  for (const title of ["", "My study notes"]) {
    for (const content of ["", "<p><br></p>", "<div> &nbsp; </div>"]) {
      const notes = JSON.stringify({ title, content, format: "rich-html" });
      const { data } = runMigrate(v1Fixture({ [V1_KEYS.notes]: notes }));
      assert.deepEqual(data.notes, []);
      assert.equal(data.openNoteId, null);
    }
  }
  const titled = JSON.stringify({ title: "Plan", content: "", format: "rich-html" });
  assert.equal(runMigrate(v1Fixture({ [V1_KEYS.notes]: titled })).data.notes.length, 1);
  const body = JSON.stringify({ title: "", content: "<p>x</p>", format: "rich-html" });
  const kept = runMigrate(v1Fixture({ [V1_KEYS.notes]: body })).data.notes[0];
  assert.equal(kept.title, "Untitled note");
});

test("migrateV1 treats an unparsable or wrong-type key as empty", () => {
  const { data, warnings } = runMigrate(v1Fixture({ [V1_KEYS.exams]: "{not json", [V1_KEYS.todos]: '{"a":1}', [V1_KEYS.notes]: "[]" }));
  assert.equal(data.classes.length, 3);
  assert.deepEqual(data.exams, []);
  assert.deepEqual(data.todos, []);
  assert.deepEqual(data.notes, []);
  assert.equal(warnings.length, 3);
  const none = runMigrate({});
  assert.deepEqual(none.data, emptyData());
  assert.deepEqual(none.warnings, []);
});

test("migrateV1 survives a throwing readKey and garbage classes", () => {
  const data = migrateV1(() => { throw new Error("denied"); }, { newId: seq(), now: () => V1_NOW, warn: () => {} });
  assert.deepEqual(data, emptyData());
  const junk = JSON.stringify([null, 5, klass("a", "   ", 0, "#E36B2C"), klass("b", 7, 0, "#E36B2C"), klass("c", "Bad day", 9, "#E36B2C"), klass("d", "OK", 0, "nope")]);
  const r = runMigrate({ [V1_KEYS.classes]: junk });
  assert.deepEqual(r.data.classes.map((k) => k.id), ["d"]);
  assert.deepEqual(r.data.courses.map((c) => c.name), ["OK"]);
  assert.match(r.data.courses[0].color, /^#[0-9a-fA-F]{6}$/);
});

test("migrateV1 truncates a long class name to the course limit", () => {
  const long = "x".repeat(130);
  const { data } = runMigrate({ [V1_KEYS.classes]: JSON.stringify([klass("k1", `  ${long} `, 0, "#E36B2C")]) });
  assert.equal(data.courses[0].name, "x".repeat(120));
  assert.equal(data.classes.length, 1);
});

test("createStore converts v1 data once, writes DATA_KEY, leaves v1 keys alone", () => {
  const initial = v1Fixture();
  const storage = fakeStorage(initial);
  const writes = [];
  const origSet = storage.setItem;
  storage.setItem = (k, v) => { writes.push(k); origSet(k, v); };
  const store = createStore({ storage, newId: seq(), now: () => V1_NOW, markdownToHtml: (m) => m });
  assert.equal(store.get().courses.length, 2);
  assert.deepEqual(writes, [DATA_KEY]);
  assert.equal(JSON.parse(storage.getItem(DATA_KEY)).classes.length, 3);
  for (const key of Object.values(V1_KEYS)) assert.equal(storage.getItem(key), initial[key]);
  const removed = [];
  storage.removeItem = (k) => removed.push(k);
  createStore({ storage });
  assert.deepEqual(removed, []);
});

test("createStore does not read v1 keys when DATA_KEY exists", () => {
  const storage = fakeStorage({ [DATA_KEY]: JSON.stringify(emptyData()) });
  const reads = [];
  const origGet = storage.getItem;
  storage.getItem = (k) => { reads.push(k); return origGet(k); };
  createStore({ storage });
  assert.deepEqual(reads, [DATA_KEY]);
});

test("createStore with nothing stored starts empty and still works if the write fails", () => {
  const storage = fakeStorage();
  storage.setItem = () => { throw new Error("QuotaExceededError"); };
  const store = createStore({ storage });
  assert.deepEqual(store.get(), emptyData());
  const full = fakeStorage(v1Fixture());
  full.setItem = () => { throw new Error("QuotaExceededError"); };
  assert.equal(createStore({ storage: full, newId: seq() }).get().courses.length, 2);
});

test("migrateV1 lets only valid classes name and colour a course", () => {
  const map = {
    [V1_KEYS.classes]: JSON.stringify([
      klass("k1", "calculus ii", 0, "#111111", { start: "06:00", end: "07:00" }),
      klass("k2", "Calculus II", 2, "#E36B2C"),
    ]),
  };
  const { data } = runMigrate(map);
  assert.equal(data.courses.length, 1);
  assert.equal(data.courses[0].name, "Calculus II");
  assert.equal(data.courses[0].color, "#E36B2C");
  assert.deepEqual(data.classes.map((k) => k.id), ["k2"]);
});

test("createStore goes read-only on data saved by a newer version", () => {
  const newer = { ...emptyData(), version: DATA_VERSION + 1, courses: [{ id: "c1", name: "Future", color: "#E36B2C" }] };
  const text = JSON.stringify(newer);
  const storage = fakeStorage({ [DATA_KEY]: text });
  let newerCalls = 0;
  const store = createStore({ storage, onNewerVersion: () => { newerCalls += 1; } });
  assert.equal(store.isReadOnly(), true);
  assert.equal(newerCalls, 1);
  assert.equal(store.get().courses[0].name, "Future");
  const seen = [];
  store.subscribe((data, meta) => seen.push(meta));
  assert.equal(store.update((d) => { addCourse(d, { name: "Other" }); }), false);
  assert.equal(storage.getItem(DATA_KEY), text, "nothing written");
  assert.equal(store.get().courses.length, 1);
  assert.deepEqual(seen, []);
});

test("a cross-tab change from a newer version makes the store read-only", () => {
  const storage = fakeStorage();
  let newerCalls = 0;
  const store = createStore({ storage, onNewerVersion: () => { newerCalls += 1; } });
  assert.equal(store.isReadOnly(), false);
  const newer = { ...emptyData(), version: DATA_VERSION + 1, courses: [{ id: "c1", name: "Future", color: "#E36B2C" }] };
  const text = JSON.stringify(newer);
  storage.setItem(DATA_KEY, text);
  store.handleStorageEvent({ key: DATA_KEY, newValue: text });
  assert.equal(store.isReadOnly(), true);
  assert.equal(newerCalls, 1);
  assert.equal(store.get().courses[0].name, "Future");
  assert.equal(store.update((d) => { addCourse(d, { name: "Other" }); }), false);
  assert.equal(storage.getItem(DATA_KEY), text);
});

test("createStore backs up unreadable saved data once before any write", () => {
  const storage = fakeStorage({ [DATA_KEY]: "{not json" });
  const store = createStore({ storage, now: () => new Date(1765843200000) });
  assert.equal(storage.getItem(`${DATA_KEY}-corrupt-1765843200000`), "{not json");
  assert.deepEqual(store.get(), emptyData());
  assert.equal(store.isReadOnly(), false);
  assert.equal(store.update((d) => { addCourse(d, { name: "A" }); }), true);
  store.update((d) => { addCourse(d, { name: "B" }); });
  const backups = [...storage.map.keys()].filter((k) => k.includes("-corrupt-"));
  assert.equal(backups.length, 1);
  assert.equal(storage.getItem(backups[0]), "{not json");
});

const todoWith = (extra = {}) => ({ id: "t1", title: "E", deadline: "2026-12-18", done: false, courseId: null, workDays: [], doneOn: null, ...extra });
const dataWith = (todo) => { const d = emptyData(); d.todos.push(todo); return d; };

test("version 2 to-dos gain empty workDays and doneOn on load", () => {
  const data = normalizeData({ version: 2, todos: [{ id: "t1", title: "Essay", deadline: "2026-12-18", done: true, courseId: null }] });
  assert.equal(data.version, DATA_VERSION);
  assert.deepEqual(data.todos[0].workDays, []);
  assert.equal(data.todos[0].doneOn, null);
});

test("workDays keep only real dates, unique and sorted", () => {
  const data = normalizeData({ todos: [{ id: "t1", title: "E", deadline: "", done: false, workDays: ["2026-12-17", "2026-02-30", "x", "2026-12-15", "2026-12-17"], doneOn: "nope" }] });
  assert.deepEqual(data.todos[0].workDays, ["2026-12-15", "2026-12-17"]);
  assert.equal(data.todos[0].doneOn, null);
});

test("canPlanOn: today up to the deadline; any day from today when overdue or no deadline", () => {
  const t = (deadline) => ({ deadline, done: false, workDays: [] });
  assert.equal(canPlanOn(t("2026-12-18"), "2026-12-16", "2026-12-16"), true);
  assert.equal(canPlanOn(t("2026-12-18"), "2026-12-19", "2026-12-16"), false);
  assert.equal(canPlanOn(t("2026-12-18"), "2026-12-15", "2026-12-16"), false);
  assert.equal(canPlanOn(t("2026-12-10"), "2026-12-30", "2026-12-16"), true);
  assert.equal(canPlanOn(t(""), "2027-03-01", "2026-12-16"), true);
});

test("addWorkDay refuses past, after-deadline, duplicate and done", () => {
  const today = "2026-12-16";
  const data = dataWith(todoWith({ workDays: ["2026-12-17"] }));
  assert.deepEqual(addWorkDay(data, "nope", "2026-12-16", today), { ok: false, error: "not-found" });
  assert.deepEqual(addWorkDay(data, "t1", "bad", today), { ok: false, error: "invalid-date" });
  assert.deepEqual(addWorkDay(data, "t1", "2026-12-15", today), { ok: false, error: "past" });
  assert.deepEqual(addWorkDay(data, "t1", "2026-12-19", today), { ok: false, error: "after-deadline" });
  assert.deepEqual(addWorkDay(data, "t1", "2026-12-17", today), { ok: false, error: "already-planned" });
  const doneData = dataWith(todoWith({ done: true }));
  assert.deepEqual(addWorkDay(doneData, "t1", "2026-12-16", today), { ok: false, error: "done" });
  assert.deepEqual(addWorkDay(data, "t1", "2026-12-16", today), { ok: true });
  assert.deepEqual(data.todos[0].workDays, ["2026-12-16", "2026-12-17"]);
});

test("moveWorkDay moves one day and keeps the others", () => {
  const data = emptyData();
  data.todos.push({ id: "t1", title: "E", deadline: "2026-12-18", done: false, courseId: null, workDays: ["2026-12-16", "2026-12-17"], doneOn: null });
  assert.deepEqual(moveWorkDay(data, "t1", "2026-12-16", "2026-12-18", "2026-12-16"), { ok: true });
  assert.deepEqual(data.todos[0].workDays, ["2026-12-17", "2026-12-18"]);
});

test("moveWorkDay errors leave the work days unchanged", () => {
  const data = dataWith(todoWith({ workDays: ["2026-12-16"] }));
  assert.deepEqual(moveWorkDay(data, "t1", "2026-12-17", "2026-12-18", "2026-12-16"), { ok: false, error: "not-planned" });
  assert.deepEqual(moveWorkDay(data, "t1", "2026-12-16", "2026-12-19", "2026-12-16"), { ok: false, error: "after-deadline" });
  assert.deepEqual(moveWorkDay(data, "nope", "2026-12-16", "2026-12-17", "2026-12-16"), { ok: false, error: "not-found" });
  assert.deepEqual(data.todos[0].workDays, ["2026-12-16"]);
});

test("removeWorkDay accepts a past day; unplanPast keeps today and later", () => {
  const data = dataWith(todoWith({ workDays: ["2026-12-14", "2026-12-15", "2026-12-17"] }));
  assert.deepEqual(removeWorkDay(data, "t1", "2026-12-14"), { ok: true });
  assert.deepEqual(removeWorkDay(data, "t1", "2026-12-14"), { ok: false, error: "not-planned" });
  assert.deepEqual(removeWorkDay(data, "nope", "2026-12-14"), { ok: false, error: "not-found" });
  assert.deepEqual(unplanPast(data, "t1", "2026-12-16"), { ok: true });
  assert.deepEqual(data.todos[0].workDays, ["2026-12-17"]);
});

test("setTodoDone records and clears doneOn, keeps workDays", () => {
  const data = dataWith(todoWith({ workDays: ["2026-12-17"] }));
  assert.deepEqual(setTodoDone(data, "t1", true, "2026-12-16"), { ok: true });
  assert.equal(data.todos[0].done, true);
  assert.equal(data.todos[0].doneOn, "2026-12-16");
  assert.deepEqual(data.todos[0].workDays, ["2026-12-17"]);
  assert.deepEqual(setTodoDone(data, "t1", false, "2026-12-16"), { ok: true });
  assert.equal(data.todos[0].done, false);
  assert.equal(data.todos[0].doneOn, null);
  assert.deepEqual(data.todos[0].workDays, ["2026-12-17"]);
  assert.deepEqual(setTodoDone(data, "nope", true, "2026-12-16"), { ok: false, error: "not-found" });
});

test("setTodoDone on a to-do already in that state changes nothing", () => {
  const data = dataWith(todoWith({}));
  setTodoDone(data, "t1", true, "2026-12-16");
  assert.deepEqual(setTodoDone(data, "t1", true, "2026-12-20"), { ok: true });
  assert.equal(data.todos[0].doneOn, "2026-12-16");
  const open = dataWith(todoWith({}));
  assert.deepEqual(setTodoDone(open, "t1", false, "2026-12-20"), { ok: true });
  assert.equal(open.todos[0].doneOn, null);
});

test("a version 2 store loads, saves as the current version, and a version 2 reader would be read-only", () => {
  const v2 = { version: 2, todos: [{ id: "t1", title: "Essay", deadline: "2026-12-18", done: false, courseId: null }] };
  const storage = fakeStorage({ [DATA_KEY]: JSON.stringify(v2) });
  const store = createStore({ storage });
  assert.equal(store.isReadOnly(), false);
  assert.equal(store.update(() => {}), true);
  const saved = JSON.parse(storage.getItem(DATA_KEY));
  assert.equal(saved.version, DATA_VERSION);
  assert.deepEqual(saved.todos[0].workDays, []);
  // The existing newer-version guard is what makes a version 2 reader read-only on this data.
  const newer = createStore({ storage: fakeStorage({ [DATA_KEY]: JSON.stringify({ version: DATA_VERSION + 1 }) }) });
  assert.equal(newer.isReadOnly(), true);
});

// ---- Version 4: timestamps, tombstones, semester ----
const T = (day) => `2026-12-${String(day).padStart(2, "0")}T00:00:00.000Z`;
const at = (iso) => () => new Date(iso);

test("normalizeData keeps updatedAt on every item type", () => {
  const raw = {
    version: 4,
    courses: [{ id: "c1", name: "Maths", createdAt: T(1), updatedAt: T(2) }],
    classes: [{ id: "k1", courseId: "c1", day: 1, start: "09:00", end: "10:00", updatedAt: T(3) }],
    exams: [{ id: "e1", name: "Final", date: "2027-01-10", updatedAt: T(4) }],
    todos: [{ id: "t1", title: "HW", updatedAt: T(5) }],
    notes: [{ id: "n1", title: "N", content: "", updatedAt: T(6) }],
    focusSessions: [{ id: "f1", minutes: 25, endedAt: T(7), updatedAt: T(7) }],
  };
  const d = normalizeData(raw, { now: at(T(17)) });
  assert.equal(d.courses[0].updatedAt, T(2));
  assert.equal(d.classes[0].updatedAt, T(3));
  assert.equal(d.exams[0].updatedAt, T(4));
  assert.equal(d.todos[0].updatedAt, T(5));
  assert.equal(d.notes[0].updatedAt, T(6));
  assert.equal(d.focusSessions[0].updatedAt, T(7));
});

test("normalizeData drops an item whose tombstone is newer", () => {
  const d = normalizeData({ version: 4, notes: [{ id: "n1", title: "N", updatedAt: T(1) }], deleted: { "notes/n1": T(2) } }, { now: at(T(17)) });
  assert.equal(d.notes.length, 0);
  assert.equal(d.deleted["notes/n1"], T(2));
});

test("normalizeData keeps an item edited after its tombstone", () => {
  const d = normalizeData({ version: 4, notes: [{ id: "n1", title: "N", updatedAt: T(2) }], deleted: { "notes/n1": T(1) } }, { now: at(T(17)) });
  assert.equal(d.notes.length, 1);
});

test("normalizeData drops tombstones older than 90 days", () => {
  const d = normalizeData({ version: 4, deleted: { "notes/old": "2026-09-01T00:00:00.000Z", "notes/kept": "2026-10-01T00:00:00.000Z", bad: 5 } }, { now: at(T(17)) });
  assert.deepEqual(d.deleted, { "notes/kept": "2026-10-01T00:00:00.000Z" });
});

test("normalizeData keeps a valid semester and pendingSync, drops invalid ones", () => {
  const d = normalizeData({ version: 4, semester: { start: "2026-09-07", weeks: 14, updatedAt: T(1) }, pendingSync: ["notes/b", "notes/a", "notes/a", 3] });
  assert.deepEqual(d.semester, { start: "2026-09-07", weeks: 14, breaks: [], updatedAt: T(1) });
  assert.deepEqual(d.pendingSync, ["notes/a", "notes/b"]);
  assert.equal(normalizeData({ semester: { start: "2026-02-30", weeks: 14 } }).semester, null);
  assert.equal(normalizeData({ semester: { start: "2026-09-07", weeks: 60 } }).semester, null);
});

test("migrateToV4 stamps items and copies the legacy semester", () => {
  const v3 = normalizeData({
    version: 3,
    todos: [{ id: "t1", title: "HW" }],
    notes: [{ id: "n1", title: "N", updatedAt: T(3) }],
  });
  const d = migrateToV4(v3, { now: at(T(17)), legacySemester: { start: "2026-09-07", weeks: 14 } });
  assert.equal(d.version, DATA_VERSION);
  assert.equal(d.migratedAt, T(17));
  assert.equal(d.todos[0].updatedAt, T(17));
  assert.equal(d.notes[0].updatedAt, T(3));
  assert.deepEqual(d.semester, { start: "2026-09-07", weeks: 14, breaks: [], updatedAt: T(17) });
});

test("migrateToV4 ignores an invalid legacy semester", () => {
  const d = migrateToV4(emptyData(), { now: at(T(17)), legacySemester: { start: "nope", weeks: 14 } });
  assert.equal(d.semester, null);
});

test("setSemester rejects weeks 0 and 53 and a non-date start", () => {
  const d = emptyData();
  assert.deepEqual(setSemester(d, { start: "2026-09-07", weeks: 0 }), { ok: false, error: "invalid-semester" });
  assert.deepEqual(setSemester(d, { start: "2026-09-07", weeks: 53 }), { ok: false, error: "invalid-semester" });
  assert.deepEqual(setSemester(d, { start: "07/09/2026", weeks: 14 }), { ok: false, error: "invalid-semester" });
  assert.deepEqual(setSemester(d, { start: "2026-09-07", weeks: 14 }), { ok: true });
  assert.equal(d.semester.start, "2026-09-07");
  assert.equal(d.semester.weeks, 14);
});

test("store loading version 3 data migrates once and saves version 4", () => {
  const legacy = JSON.stringify({ start: "2026-09-07", weeks: 14 });
  const storage = fakeStorage({
    [DATA_KEY]: JSON.stringify({ version: 3, todos: [{ id: "t1", title: "HW" }] }),
    "weekwise-semester-v1": legacy,
  });
  const store = createStore({ storage, now: at(T(17)), legacySemester: () => JSON.parse(storage.getItem("weekwise-semester-v1")) });
  const saved = JSON.parse(storage.getItem(DATA_KEY));
  assert.equal(saved.version, DATA_VERSION);
  assert.equal(saved.todos[0].updatedAt, T(17));
  assert.equal(saved.semester.weeks, 14);
  assert.equal(storage.getItem("weekwise-semester-v1"), legacy);
  assert.equal(store.get().migratedAt, T(17));
});

// ---- Change tracking and key switching ----
const USER_KEY = "weekwise-data-v2-user-u1";
function clock(start) {
  let ms = Date.parse(start);
  const now = () => new Date(ms);
  now.tick = (minutesLater = 1) => { ms += minutesLater * 60000; };
  return now;
}
function twoNotes(now, opts = {}) {
  const store = createStore({ storage: fakeStorage(), now, newId: seq(), ...opts });
  store.update((d) => { d.notes.push({ id: "n1", title: "A", content: "" }, { id: "n2", title: "B", content: "" }); });
  return store;
}

test("update stamps only the changed item", () => {
  const now = clock(T(10));
  const store = twoNotes(now);
  now.tick();
  store.update((d) => { d.notes[0].content = "edited"; });
  const [n1, n2] = store.get().notes;
  assert.equal(n1.updatedAt, "2026-12-10T00:01:00.000Z");
  assert.equal(n2.updatedAt, T(10));
});

test("update leaves a tombstone for a deleted item", () => {
  const now = clock(T(10));
  const store = twoNotes(now);
  now.tick();
  store.update((d) => { d.notes = d.notes.filter((n) => n.id !== "n1"); });
  assert.equal(store.get().deleted["notes/n1"], "2026-12-10T00:01:00.000Z");
});

test("re-adding a deleted item clears its tombstone", () => {
  const now = clock(T(10));
  const store = twoNotes(now);
  const n1 = store.get().notes[0];
  now.tick();
  store.update((d) => { d.notes = d.notes.filter((n) => n.id !== "n1"); });
  now.tick();
  store.update((d) => { d.notes.push(n1); });
  assert.equal(store.get().notes.length, 2);
  assert.equal(store.get().deleted["notes/n1"], undefined);
});

test("deleteCourse stamps the unassigned todo", () => {
  const now = clock(T(10));
  const store = createStore({ storage: fakeStorage(), now, newId: seq() });
  store.update((d) => {
    addCourse(d, { name: "Maths" }, { id: "c1", now: now() });
    d.classes.push({ id: "k1", courseId: "c1", day: 1, start: "09:00", end: "10:00" });
    d.todos.push({ id: "t1", title: "HW", courseId: "c1" });
  });
  now.tick();
  store.update((d) => { deleteCourse(d, "c1"); });
  const data = store.get();
  assert.equal(data.todos[0].courseId, null);
  assert.equal(data.todos[0].updatedAt, "2026-12-10T00:01:00.000Z");
  assert.equal(data.deleted["courses/c1"], "2026-12-10T00:01:00.000Z");
  assert.equal(data.deleted["classes/k1"], "2026-12-10T00:01:00.000Z");
});

test("update stamps a changed semester", () => {
  const now = clock(T(10));
  const store = createStore({ storage: fakeStorage(), now, trackPending: true });
  store.update((d) => { setSemester(d, { start: "2026-09-07", weeks: 14 }); });
  assert.equal(store.get().semester.updatedAt, T(10));
  assert.deepEqual(store.get().pendingSync, ["settings/semester"]);
});

test("update tracks pending keys only when trackPending is on", () => {
  const now = clock(T(10));
  assert.deepEqual(twoNotes(now).get().pendingSync, []);
  assert.deepEqual(twoNotes(now, { trackPending: true }).get().pendingSync, ["notes/n1", "notes/n2"]);
});

test("applyRemote neither stamps nor marks pending", () => {
  const now = clock(T(10));
  const store = createStore({ storage: fakeStorage(), now, trackPending: true });
  const seen = [];
  store.subscribe((d, meta) => seen.push(meta.source));
  store.applyRemote((d) => { d.notes.push({ id: "r1", title: "Remote", content: "", updatedAt: T(5) }); });
  assert.equal(store.get().notes[0].updatedAt, T(5));
  assert.deepEqual(store.get().pendingSync, []);
  assert.deepEqual(seen, ["cloud"]);
});

test("confirmSynced clears a key whose time still matches", () => {
  const now = clock(T(10));
  const store = twoNotes(now, { trackPending: true });
  store.confirmSynced([{ key: "notes/n1", updatedAt: T(10) }]);
  assert.deepEqual(store.get().pendingSync, ["notes/n2"]);
});

test("confirmSynced keeps a newer edit pending", () => {
  const now = clock(T(10));
  const store = twoNotes(now, { trackPending: true });
  now.tick();
  store.update((d) => { d.notes[0].content = "newer"; });
  store.confirmSynced([{ key: "notes/n1", updatedAt: T(10) }]);
  assert.ok(store.get().pendingSync.includes("notes/n1"));
});

test("confirmSynced clears a confirmed tombstone", () => {
  const now = clock(T(10));
  const store = twoNotes(now, { trackPending: true });
  store.update((d) => { d.notes = []; });
  store.confirmSynced([{ key: "notes/n1", updatedAt: T(10) }, { key: "notes/n2", updatedAt: T(10) }]);
  assert.deepEqual(store.get().pendingSync, []);
});

test("switchTo isolates keys", () => {
  const storage = fakeStorage();
  const store = createStore({ storage, now: clock(T(10)) });
  store.update((d) => { d.notes.push({ id: "g1", title: "Guest", content: "" }); });
  const seen = [];
  store.subscribe((d, meta) => seen.push(meta.source));
  assert.equal(store.hasSaved(USER_KEY), false);
  store.switchTo(USER_KEY, { trackPending: true });
  assert.equal(store.currentKey(), USER_KEY);
  assert.deepEqual(store.get().notes, []);
  store.update((d) => { d.notes.push({ id: "u1", title: "Mine", content: "" }); });
  assert.deepEqual(store.get().pendingSync, ["notes/u1"]);
  assert.equal(store.hasSaved(USER_KEY), true);
  store.handleStorageEvent({ key: DATA_KEY, newValue: JSON.stringify(emptyData()) });
  assert.equal(store.get().notes[0].id, "u1");
  store.switchTo(DATA_KEY, { trackPending: false });
  assert.equal(store.get().notes[0].id, "g1");
  assert.deepEqual(JSON.parse(storage.getItem(DATA_KEY)).pendingSync, []);
  assert.deepEqual(seen, ["switch", "local", "switch"]);
});

test("an account key never runs the version 1 conversion", () => {
  const storage = fakeStorage(v1Fixture());
  const store = createStore({ storage });
  assert.ok(store.get().courses.length > 0);
  store.switchTo(USER_KEY, { trackPending: true });
  assert.deepEqual(store.get().courses, []);
});

test("forget removes another saved copy but never the one in use", () => {
  const storage = fakeStorage();
  const store = createStore({ storage, now: clock(T(10)) });
  store.switchTo(USER_KEY, { trackPending: true });
  store.update((d) => { d.notes.push({ id: "u1", title: "Mine", content: "" }); });
  assert.equal(store.forget(USER_KEY), false);
  store.switchTo(DATA_KEY);
  assert.equal(store.forget(USER_KEY), true);
  assert.equal(store.hasSaved(USER_KEY), false);
});

// ---- Version 5: one-week changes and break weeks ----
const tuesdayClass = (extra = {}) => normalizeData({
  version: 5,
  courses: [{ id: "c1", name: "Maths" }],
  classes: [{ id: "k1", courseId: "c1", venue: "A1", day: 1, start: "09:00", end: "10:00" }],
  ...extra,
});
const moved = { newDate: "2026-12-17", start: "14:00", end: "15:00", venue: "B2" };

test("cancelOccurrence and changeOccurrence keep one item per class and date", () => {
  const d = tuesdayClass();
  assert.deepEqual(cancelOccurrence(d, "k1", "2026-12-15"), { ok: true });
  assert.deepEqual(changeOccurrence(d, "k1", "2026-12-15", moved), { ok: true });
  const [change, ...rest] = normalizeData(d).classChanges;
  assert.equal(rest.length, 0);
  assert.deepEqual(change, { id: "x-k1-2026-12-15", classId: "k1", date: "2026-12-15", kind: "change", ...moved, updatedAt: "" });
  assert.deepEqual(restoreOccurrence(d, "k1", "2026-12-15"), { ok: true });
  assert.deepEqual(d.classChanges, []);
});

test("changing an occurrence back to its usual values removes the change", () => {
  const d = tuesdayClass();
  cancelOccurrence(d, "k1", "2026-12-15");
  changeOccurrence(d, "k1", "2026-12-15", { newDate: "2026-12-15", start: "09:00", end: "10:00", venue: "A1" });
  assert.deepEqual(d.classChanges, []);
});

test("occurrence operations reject a wrong class, date, week or time", () => {
  const d = tuesdayClass();
  const invalid = { ok: false, error: "invalid-change" };
  assert.deepEqual(cancelOccurrence(d, "nope", "2026-12-15"), { ok: false, error: "not-found" });
  assert.deepEqual(cancelOccurrence(d, "k1", "2026-12-16"), invalid); // not a Tuesday
  assert.deepEqual(changeOccurrence(d, "k1", "2026-12-15", { ...moved, newDate: "2026-12-21" }), invalid); // next week
  assert.deepEqual(changeOccurrence(d, "k1", "2026-12-15", { ...moved, start: "07:00" }), invalid);
  assert.deepEqual(changeOccurrence(d, "k1", "2026-12-15", { ...moved, end: "14:00" }), invalid);
  assert.deepEqual(d.classChanges, []);
});

test("normalizeData drops changes with no class, the wrong day, bad fields or a foreign id", () => {
  const cancel = (id, classId, date) => ({ id, classId, date, kind: "cancel" });
  const d = tuesdayClass({ classChanges: [
    cancel("x-gone-2026-12-15", "gone", "2026-12-15"),
    cancel("x-k1-2026-12-16", "k1", "2026-12-16"),
    cancel("random", "k1", "2026-12-22"),
    { ...cancel("x-k1-2026-12-29", "k1", "2026-12-29"), kind: "other" },
    cancel("x-k1-2026-12-15", "k1", "2026-12-15"),
  ] });
  assert.deepEqual(d.classChanges.map((x) => x.id), ["x-k1-2026-12-15"]);
});

test("removing a class or changing its day removes its changes and queues the deletion; other edits keep them", () => {
  const key = "classChanges/x-k1-2026-12-15";
  const make = () => {
    const storage = fakeStorage({ [DATA_KEY]: JSON.stringify(tuesdayClass()) });
    const store = createStore({ storage, now: at(T(17)), trackPending: true });
    store.update((d) => { cancelOccurrence(d, "k1", "2026-12-15"); });
    return store;
  };
  const edits = {
    day: (d) => { d.classes[0].day = 2; },
    class: (d) => { d.classes = []; },
    course: (d) => { deleteCourse(d, "c1"); },
  };
  for (const [name, edit] of Object.entries(edits)) {
    const store = make();
    store.update(edit);
    assert.deepEqual(store.get().classChanges, [], name);
    assert.equal(store.get().deleted[key], T(17), name);
    assert.ok(store.get().pendingSync.includes(key), name);
  }
  const store = make();
  store.update((d) => { Object.assign(d.classes[0], { start: "11:00", end: "12:00", venue: "Z" }); });
  assert.equal(store.get().classChanges.length, 1);
});

test("semester breaks are cleaned: whole numbers in range, sorted, unique, never every week", () => {
  const breaks = (weeks, list) => normalizeData({ semester: { start: "2026-09-07", weeks, breaks: list } }).semester.breaks;
  assert.deepEqual(breaks(14, [9, 3, 9, 0, 15, 2.5, "4"]), [3, 9]);
  assert.deepEqual(breaks(14, undefined), []);
  assert.deepEqual(breaks(2, [1, 2]), []);
});

test("setSemester keeps breaks unless given, and refuses to make every week a break", () => {
  const d = emptyData();
  setSemester(d, { start: "2026-09-07", weeks: 14, breaks: [9] });
  setSemester(d, { start: "2026-09-14", weeks: 12 });
  assert.deepEqual(d.semester.breaks, [9]);
  assert.deepEqual(setSemester(d, { start: "2026-09-14", weeks: 2, breaks: [1, 2] }), { ok: false, error: "all-breaks" });
  setSemester(d, { start: "2026-09-14", weeks: 8 });
  assert.deepEqual(d.semester, { start: "2026-09-14", weeks: 8, breaks: [], updatedAt: "" });
});

test("version 4 data loads as the current version, is saved, and no edit time changes", () => {
  const v4 = { version: 4, todos: [{ id: "t1", title: "HW", updatedAt: T(3) }], semester: { start: "2026-09-07", weeks: 14, updatedAt: T(4) } };
  const storage = fakeStorage({ [DATA_KEY]: JSON.stringify(v4) });
  createStore({ storage, now: at(T(17)) });
  const saved = JSON.parse(storage.getItem(DATA_KEY));
  assert.equal(saved.version, DATA_VERSION);
  assert.deepEqual(saved.classChanges, []);
  assert.deepEqual(saved.semester, { start: "2026-09-07", weeks: 14, breaks: [], updatedAt: T(4) });
  assert.equal(saved.todos[0].updatedAt, T(3));
  assert.deepEqual(saved.pendingSync, []);
});

// ---- Version 6: grades ----
const graded = (extra = {}) => normalizeData({
  version: 6, gradeScale: EXAMPLE_SCALE,
  courses: [{ id: "c1", name: "Maths", credits: 4 }, { id: "c2", name: "Physics", credits: 3 }],
  exams: [{ id: "e1", name: "Midterm", date: "2026-12-20", courseId: "c1" }],
  assessments: [{ id: "a1", courseId: "c1", name: "Midterm", weight: 40, score: 80, outOf: 100, examId: "e1" }],
  ...extra,
});
const no = (error) => ({ ok: false, error });

test("version 5 data loads as the current version, is saved, and no edit time changes", () => {
  const v5 = { version: 5, courses: [{ id: "c1", name: "Maths", credits: 4, updatedAt: T(3) }], semester: { start: "2026-09-07", weeks: 14, breaks: [9], updatedAt: T(4) } };
  const storage = fakeStorage({ [DATA_KEY]: JSON.stringify(v5) });
  createStore({ storage, now: at(T(17)) });
  const saved = JSON.parse(storage.getItem(DATA_KEY));
  assert.equal(saved.version, DATA_VERSION);
  for (const type of ["assessments", "courseGrades", "pastSemesters", "pastCourses"]) assert.deepEqual(saved[type], []);
  assert.deepEqual([saved.gradeScale, saved.gpaPlan, saved.pendingSync], [null, null, []]);
  assert.deepEqual([saved.courses[0].updatedAt, saved.courses[0].credits, saved.semester], [T(3), 4, v5.semester]);
});

test("addAssessment checks every field and refuses to pass 100%", () => {
  const d = graded();
  const add = (fields) => addAssessment(d, "c1", { name: "Quiz", weight: 10, score: null, ...fields }, { id: "a2" });
  assert.deepEqual(addAssessment(d, "nope", { name: "Quiz", weight: 1 }), no("not-found"));
  assert.deepEqual(add({ name: " " }), no("name-required"));
  assert.deepEqual(add({ name: "x".repeat(61) }), no("name-too-long"));
  for (const weight of [0, -1, 101, "", "abc"]) assert.deepEqual(add({ weight }), no("invalid-weight"));
  for (const score of [-1, "abc"]) assert.deepEqual(add({ score }), no("invalid-score"));
  for (const outOf of [0, -5, "abc"]) assert.deepEqual(add({ outOf }), no("invalid-out-of"));
  assert.deepEqual(add({ weight: 60.1 }), no("weights-over-100"));
  const { assessment } = add({ weight: "60", score: "22", outOf: "20" }); // bonus is fine
  assert.deepEqual([assessment.weight, assessment.score, assessment.outOf, assessment.examId], [60, 22, 20, null]);
});

test("a course already over 100% can be edited down, but not up", () => {
  const over = (id) => ({ id, courseId: "c1", name: id, weight: 60, score: null, outOf: 100, examId: null });
  const d = graded({ assessments: [over("a1"), over("a2")] });
  assert.equal(d.assessments.length, 2); // kept, not dropped
  assert.deepEqual(updateAssessment(d, "a1", { ...over("a1"), weight: 61 }), no("weights-over-100"));
  assert.equal(updateAssessment(d, "a1", { ...over("a1"), score: 70 }).ok, true);
  assert.equal(updateAssessment(d, "a1", { ...over("a1"), weight: 50 }).ok, true);
});

test("grade and target share one item, removed when both are empty", () => {
  const d = graded();
  assert.equal(setCourseGrade(d, "c1", { kind: "letter", letter: "A" }).ok, true);
  assert.equal(setCourseTarget(d, "c1", "A+").ok, true);
  assert.deepEqual(d.courseGrades.map((g) => [g.id, g.final, g.target]), [["g-c1", { kind: "letter", letter: "A" }, "A+"]]);
  assert.deepEqual(setCourseGrade(d, "c1", { kind: "letter", letter: "Z" }), no("invalid-grade"));
  assert.deepEqual(setCourseTarget(d, "c1", "Z"), no("invalid-grade"));
  setCourseGrade(d, "c1", null);
  setCourseTarget(d, "c1", null);
  assert.deepEqual(d.courseGrades, []);
});

test("normalizeData drops orphans and bad items, keeps off-scale letters and clears a missing exam", () => {
  const d = graded({
    assessments: [
      { id: "a1", courseId: "c1", name: "Kept", weight: 40, score: null, examId: "gone" },
      { id: "a2", courseId: "gone", name: "Orphan", weight: 40 }, { id: "a3", courseId: "c1", name: "Bad", weight: -1 },
    ],
    courseGrades: [{ id: "g-c1", courseId: "c1", final: { kind: "letter", letter: "Z" }, target: null }, { id: "other", courseId: "c2", final: { kind: "pass" }, target: null }],
    pastSemesters: [{ id: "s1", name: "One", position: 1 }],
    pastCourses: [{ id: "p1", semesterId: "gone", name: "X", credits: 3, kind: "pass" }, { id: "p2", semesterId: "s1", name: "Y", credits: 3, kind: "letter", letter: "HD", points: 7 }],
  });
  assert.deepEqual(d.assessments.map((a) => [a.id, a.outOf, a.examId]), [["a1", 100, null]]);
  assert.deepEqual(d.courseGrades.map((g) => [g.id, g.final.letter]), [["g-c1", "Z"]]);
  assert.deepEqual(d.pastCourses.map((p) => [p.id, p.letter, p.points, p.excluded]), [["p2", "HD", 7, false]]);
  assert.equal(graded({ gradeScale: { maxGpa: 4, rows: [] } }).gradeScale, null);
});

test("deleting a course deletes its marks and queues the deletions; deleting an exam keeps the mark", () => {
  const make = () => createStore({ storage: fakeStorage({ [DATA_KEY]: JSON.stringify(graded({ courseGrades: [{ id: "g-c1", courseId: "c1", final: { kind: "pass", letter: null }, target: null }] })) }), now: at(T(17)), trackPending: true });
  const one = make();
  one.update((d) => { assert.deepEqual(deleteCourse(d, "c1"), { removedClasses: 0, removedMarks: 1 }); });
  for (const key of ["assessments/a1", "courseGrades/g-c1"]) assert.ok(one.get().pendingSync.includes(key), key);
  assert.deepEqual([one.get().assessments, one.get().courseGrades], [[], []]);
  const two = make();
  two.update((d) => { d.exams = []; });
  assert.deepEqual(two.get().assessments.map((a) => [a.score, a.examId]), [[80, null]]);
  assert.ok(two.get().pendingSync.includes("assessments/a1"));
});

test("setGradeScale sorts and cleans rows; past records don't change", () => {
  const d = graded({ pastSemesters: [{ id: "s1", name: "One", position: 1 }], pastCourses: [{ id: "p1", semesterId: "s1", name: "X", credits: 3, kind: "letter", letter: "A", points: 4 }] });
  const before = structuredClone(d.pastCourses);
  assert.equal(setGradeScale(d, { maxGpa: "5", rows: [{ letter: "F", min: "0", points: "0" }, { letter: " A ", min: "70", points: "5" }] }).ok, true);
  assert.deepEqual([d.gradeScale.maxGpa, d.gradeScale.rows], [5, [{ letter: "A", min: 70, points: 5 }, { letter: "F", min: 0, points: 0 }]]);
  assert.deepEqual(d.pastCourses, before);
  const bad = setGradeScale(d, { maxGpa: 4, rows: [] });
  assert.deepEqual([bad.error, bad.errors[0].error], ["invalid-scale", "row-count"]);
  // Row numbers in errors are the caller's, not the sorted ones; an empty box is not zero.
  assert.deepEqual(setGradeScale(d, { maxGpa: 4, rows: [{ letter: "F", min: 0, points: 0 }, { letter: "A", min: 80, points: "" }] }).errors, [{ row: 1, error: "points-range" }]);
});

test("setGpaPlan checks only what is being changed, and clearing keeps the object", () => {
  const d = graded();
  assert.deepEqual(setGpaPlan(d, { startGpa: 3.4, startCredits: null }), no("start-incomplete"));
  assert.deepEqual(setGpaPlan(d, { startGpa: 4.1, startCredits: 10 }), no("invalid-start-gpa"));
  for (const startCredits of [0, 1001]) assert.deepEqual(setGpaPlan(d, { startGpa: 3, startCredits }), no("invalid-start-credits"));
  assert.equal(setGpaPlan(d, { startGpa: 3.42, startCredits: 45 }).ok, true);
  setGradeScale(d, { maxGpa: 3, rows: [{ letter: "A", min: 50, points: 3 }, { letter: "F", min: 0, points: 0 }] });
  assert.equal(setGpaPlan(d, { targetCgpa: 2.5 }).ok, true); // the old 3.42 stays and doesn't block this
  for (const targetCgpa of [0, 3.1]) assert.deepEqual(setGpaPlan(d, { targetCgpa }), no("invalid-target"));
  setGpaPlan(d, { startGpa: null, startCredits: null });
  setGpaPlan(d, { targetCgpa: null });
  assert.deepEqual(normalizeData(d).gpaPlan, { startGpa: null, startCredits: null, targetCgpa: null, updatedAt: "" });
  assert.deepEqual(setGpaPlan(graded({ gradeScale: null }), { targetCgpa: 3 }), no("no-scale"));
});

test("past semesters: add, reorder, delete with courses; courses keep their own points", () => {
  const d = graded();
  const ids = ["One", "Two", "Three"].map((name, i) => addPastSemester(d, name, { id: `s${i + 1}` }).semester.id);
  assert.deepEqual(d.pastSemesters.map((s) => s.position), [1, 2, 3]);
  assert.equal(movePastSemester(d, "s3", -1).ok, true);
  assert.deepEqual([...d.pastSemesters].sort((a, b) => a.position - b.position).map((s) => s.id), ["s1", "s3", "s2"]);
  assert.deepEqual(movePastSemester(d, "s1", -1), no("at-end"));
  const fields = { name: "Calc", credits: 4, kind: "letter", letter: "HD", points: 7 };
  assert.equal(addPastCourse(d, ids[0], fields, { id: "p1" }).ok, true); // above today's maximum is allowed
  assert.equal(addPastCourse(d, ids[0], fields, { id: "p2" }).ok, true); // so is the same name (a retake)
  assert.deepEqual(addPastCourse(d, ids[0], { ...fields, credits: "" }), no("invalid-credits"));
  assert.deepEqual(addPastCourse(d, ids[0], { ...fields, letter: "" }), no("invalid-grade"));
  assert.deepEqual(addPastCourse(d, ids[0], { ...fields, points: -1 }), no("invalid-points"));
  updatePastCourse(d, "p1", { ...fields, kind: "withdrawn" });
  assert.deepEqual([d.pastCourses[0].letter, d.pastCourses[0].points], [null, null]);
  deletePastSemester(d, "s1");
  assert.deepEqual(d.pastCourses, []);
});

test("changing a setting stamps and queues it", () => {
  const store = createStore({ storage: fakeStorage(), now: at(T(17)), trackPending: true });
  store.update((d) => { setGradeScale(d, EXAMPLE_SCALE); setGpaPlan(d, { targetCgpa: 3.5 }); });
  assert.deepEqual(store.get().pendingSync, ["settings/gpaPlan", "settings/gradeScale"]);
  assert.equal(store.get().gradeScale.updatedAt, T(17));
});

test("small edits: remove a mark, rename a semester, delete a past course, and bad ids", () => {
  const d = graded();
  assert.equal(removeAssessment(d, "a1").ok, true);
  assert.deepEqual([d.assessments, removeAssessment(d, "a1")], [[], no("not-found")]);
  addPastSemester(d, "One", { id: "s1" });
  assert.equal(renamePastSemester(d, "s1", " First ").ok, true);
  assert.equal(d.pastSemesters[0].name, "First");
  assert.deepEqual([renamePastSemester(d, "s1", " "), renamePastSemester(d, "s9", "X")], [no("name-required"), no("not-found")]);
  addPastCourse(d, "s1", { name: "X", credits: 3, kind: "pass" }, { id: "p1" });
  assert.equal(deletePastCourse(d, "p1").ok, true);
  assert.deepEqual([d.pastCourses, deletePastCourse(d, "p1")], [[], no("not-found")]);
});

const finishing = () => graded({
  classes: [{ id: "k1", courseId: "c1", day: 1, start: "09:00", end: "10:00" }],
  classChanges: [{ id: "x-k1-2026-12-15", classId: "k1", date: "2026-12-15", kind: "cancel" }],
  todos: [{ id: "t1", title: "HW", courseId: "c1" }], lastFocusCourseId: "c1",
  courses: [{ id: "c1", name: "Maths", code: "M1", credits: 4 }, { id: "c2", name: "Physics", credits: 3 }, { id: "c3", name: "Club" }],
  assessments: ["c1", "c2", "c3"].map((courseId, i) => ({ id: `a${i + 1}`, courseId, name: "Test", weight: 100, score: 81, outOf: 100, examId: courseId === "c1" ? "e1" : null })),
  courseGrades: [{ id: "g-c2", courseId: "c2", final: null, target: "A" }],
});
const review = {
  name: "Year 1 Sem 1",
  courses: [
    { courseId: "c1", record: true, credits: 4, kind: "letter", letter: "A", remove: true },
    { courseId: "c2", record: true, credits: 3, kind: "pass", letter: null, remove: false },
    { courseId: "c3", record: false, credits: null, kind: null, letter: null, remove: false },
  ],
};
const finish = (d, r = review) => finishSemester(d, r, { newId: seq(), now: at(T(17)) });

test("finishSemester copies results, removes ticked courses and clears kept ones", () => {
  const d = finishing();
  assert.equal(finish(d).ok, true);
  const after = normalizeData(d);
  assert.deepEqual(after.pastSemesters.map((s) => [s.name, s.position]), [["Year 1 Sem 1", 1]]);
  assert.deepEqual(after.pastCourses.map((p) => [p.name, p.code, p.credits, p.kind, p.letter, p.points]), [["Maths", "M1", 4, "letter", "A", 4], ["Physics", "", 3, "pass", null, null]]);
  assert.deepEqual(after.courses.map((c) => c.id), ["c2", "c3"]);
  assert.deepEqual(after.assessments.map((a) => a.id), ["a3"]); // "Don't record" keeps its marks
  assert.deepEqual([after.courseGrades, after.classes, after.classChanges], [[], [], []]);
  assert.deepEqual([after.todos[0].courseId, after.exams[0].courseId], [null, null]);
});

test("finishSemester refuses bad input and changes nothing", () => {
  const change = (i, fields) => ({ ...review, courses: review.courses.map((c, j) => (i === j ? { ...c, ...fields } : c)) });
  const cases = [
    [{ ...review, name: " " }, "name-required"], [change(0, { credits: "" }), "invalid-credits"],
    [change(0, { letter: "Z" }), "invalid-grade"], [change(1, { kind: null }), "invalid-grade"], [change(0, { courseId: "gone" }), "not-found"],
    [{ ...review, courses: review.courses.map((c) => ({ ...c, record: false })) }, "nothing-recorded"],
  ];
  for (const [input, error] of cases) {
    const d = finishing();
    assert.equal(finish(d, input).error, error);
    assert.deepEqual(d, finishing());
  }
});

test("undo through the store restores everything and clears the tombstones", () => {
  const now = clock(T(17));
  const store = createStore({ storage: fakeStorage({ [DATA_KEY]: JSON.stringify(finishing()) }), now, newId: seq(), trackPending: true });
  const before = store.get();
  let undo;
  store.update((d, opts) => { undo = finishSemester(d, review, opts).undo; });
  now.tick();
  store.update((d) => { assert.deepEqual(undoFinishSemester(d, undo), { ok: true }); });
  const after = store.get();
  const plain = (d) => ["courses", "classes", "classChanges", "exams", "todos", "assessments", "courseGrades", "pastSemesters", "pastCourses"]
    .map((type) => d[type].map((item) => JSON.stringify({ ...item, updatedAt: "" })).sort());
  assert.deepEqual(plain(after), plain(before));
  assert.equal(after.lastFocusCourseId, "c1");
  assert.deepEqual(Object.keys(after.deleted).filter((k) => !k.startsWith("past")), []);
});

test("undo keeps edits made since: a new mark, a relinked to-do, a deleted exam", () => {
  const d = finishing();
  const { undo } = finish(d);
  addAssessment(d, "c2", { name: "New", weight: 10, score: 50 }, { id: "a9" });
  d.todos[0].courseId = "c2";
  d.exams = [];
  undoFinishSemester(d, undo);
  const after = normalizeData(d);
  assert.deepEqual(after.assessments.map((a) => a.id).sort(), ["a1", "a2", "a3", "a9"]);
  assert.deepEqual([after.todos[0].courseId, after.exams, after.assessments.find((a) => a.id === "a1").examId], ["c2", [], null]);
});

test("undo puts back a grade set by hand when only the target changed since", () => {
  const d = finishing();
  setCourseGrade(d, "c2", { kind: "letter", letter: "A" });
  setCourseTarget(d, "c2", "A+");
  const { undo } = finish(d);
  setCourseTarget(d, "c2", "B");
  undoFinishSemester(d, undo);
  const { final, target } = d.courseGrades.find((g) => g.courseId === "c2");
  assert.deepEqual([final, target], [{ kind: "letter", letter: "A" }, "B"]);
});

test("undo refuses when a removed course's name is in use again", () => {
  const d = finishing();
  const { undo } = finish(d);
  addCourse(d, { name: "maths" }, { id: "c9" });
  const now = structuredClone(d);
  assert.deepEqual(undoFinishSemester(d, undo), no("name-taken"));
  assert.deepEqual(d, now);
});

// ---- Version 7: events ----
const club = { title: " Chess club ", date: "2026-12-16", start: "18:00", end: "19:30", place: " Hall ", courseId: "c1", repeatUntil: "2027-01-20" };
const cleanClub = { title: "Chess club", date: "2026-12-16", start: "18:00", end: "19:30", place: "Hall", courseId: "c1", repeatUntil: "2027-01-20" };

test("version 6 data gains an empty events list and no edit time changes", () => {
  const storage = fakeStorage({ [DATA_KEY]: JSON.stringify({ version: 6, todos: [{ id: "t1", title: "HW", updatedAt: T(3) }] }) });
  createStore({ storage, now: at(T(17)) });
  const saved = JSON.parse(storage.getItem(DATA_KEY));
  assert.equal(DATA_VERSION, 7);
  assert.deepEqual([saved.version, saved.events, saved.todos[0].updatedAt, saved.pendingSync], [7, [], T(3), []]);
});

test("addEvent cleans the fields and unknown courses become none", () => {
  const d = graded();
  assert.deepEqual(addEvent(d, club, { id: "v1" }), { ok: true, event: { id: "v1", ...cleanClub } });
  assert.equal(addEvent(d, { ...club, courseId: "nope" }, { id: "v2" }).event.courseId, null);
  const allDay = addEvent(d, { title: "Trip", date: "2026-12-20", start: "", end: "", repeatUntil: "" }, { id: "v3" }).event;
  assert.deepEqual(allDay, { id: "v3", title: "Trip", date: "2026-12-20", start: null, end: null, place: "", courseId: null, repeatUntil: null });
  assert.equal(addEvent(d, { ...club, end: "" }).event.end, null);
  assert.equal(addEvent(d, { ...club, start: "05:00", end: "23:59" }).ok, true, "not limited to timetable hours");
});

test("addEvent refuses bad fields and adds nothing", () => {
  const d = graded();
  const add = (fields) => addEvent(d, { ...club, ...fields });
  assert.deepEqual(add({ title: "  " }), no("name-required"));
  assert.deepEqual(add({ title: "x".repeat(121) }), no("name-too-long"));
  assert.deepEqual(add({ date: "2026-02-30" }), no("invalid-date"));
  assert.deepEqual(add({ start: "", end: "10:00" }), no("invalid-time"));
  assert.deepEqual(add({ start: "25:00" }), no("invalid-time"));
  assert.deepEqual(add({ end: "18:00" }), no("end-before-start"));
  assert.deepEqual(add({ repeatUntil: "2026-12-15" }), no("invalid-repeat"));
  assert.deepEqual(add({ repeatUntil: "soon" }), no("invalid-repeat"));
  assert.deepEqual(d.events, []);
});

test("updateEvent and deleteEvent; a deleted event isn't brought back by an edit", () => {
  const d = graded();
  addEvent(d, club, { id: "v1" });
  assert.equal(updateEvent(d, "v1", { ...club, title: "Go club", repeatUntil: null }).event.title, "Go club");
  assert.equal(d.events[0].repeatUntil, null);
  assert.deepEqual(updateEvent(d, "v1", { ...club, date: "" }), no("invalid-date"));
  assert.equal(d.events[0].title, "Go club");
  assert.deepEqual(deleteEvent(d, "v1"), { ok: true });
  assert.deepEqual(deleteEvent(d, "v1"), no("not-found"));
  assert.deepEqual(updateEvent(d, "v1", club), no("not-found"));
  assert.deepEqual(d.events, []);
});

test("normalizeData drops broken and repeated events, and deleted ones", () => {
  const event = (id, extra = {}) => ({ id, title: "A", date: "2026-12-16", updatedAt: T(3), ...extra });
  const d = normalizeData({ version: 7, events: [event("v1"), event("v1"), event("v2", { date: "x" }), event("v3", { start: "9" }), event("v4"), null],
    deleted: { "events/v4": T(4) } }, { now: at(T(17)) });
  assert.deepEqual(d.events, [{ id: "v1", title: "A", date: "2026-12-16", start: null, end: null, place: "", courseId: null, repeatUntil: null, updatedAt: T(3) }]);
});

test("deleting a course keeps its events; the store tracks event changes for sync", () => {
  const store = createStore({ storage: fakeStorage(), now: at(T(17)), trackPending: true });
  store.update((d) => { addCourse(d, { name: "Maths" }, { id: "c1" }); addEvent(d, club, { id: "v1" }); });
  assert.ok(store.get().pendingSync.includes("events/v1"));
  store.update((d) => { deleteCourse(d, "c1"); });
  assert.equal(store.get().events[0].courseId, null);
  store.update((d) => { deleteEvent(d, "v1"); });
  assert.equal(store.get().deleted["events/v1"], T(17));
});
