import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyData, normalizeData } from "../js/store.js";
import { EXAMPLE_SCALE } from "../js/gradecalc.js";
import {
  docId, keyOf, docFor, effectiveTime, mergeRemote, foldCourses, firstSignInCase, firstSignIn, cloudToData,
} from "../js/sync.js";

const T = (day, hour = 0) => `2026-12-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:00:00.000Z`;
const ms = (iso) => Date.parse(iso);
const NOW = T(17);
const seq = () => { let n = 0; return (prefix) => `${prefix}new${++n}`; };
const note = (id, extra = {}) => ({ id, title: "Note " + id, content: "", courseId: null, createdAt: T(1), updatedAt: T(1), ...extra });
const data = (fields) => normalizeData({ version: 4, ...fields }, { now: () => new Date(NOW) });
// A cloud doc as the listener delivers it.
const remote = (key, fields, editedAt, serverIso = editedAt) => ({ id: docId(key), doc: { ...fields, editedAt, updatedAtMs: ms(serverIso) } });

test("docId and keyOf round-trip, including an id containing _", () => {
  assert.equal(docId("notes/n1"), "notes_n1");
  assert.equal(docId("settings/semester"), "settings_semester");
  assert.equal(keyOf("notes_n_1"), "notes/n_1");
  assert.equal(keyOf(docId("todos/a_b_c")), "todos/a_b_c");
});

test("docFor writes item fields with editedAt, and tombstones with deletedAt", () => {
  const d = data({ notes: [note("n1", { updatedAt: T(5) })], deleted: { "notes/n2": T(6) }, semester: { start: "2026-09-07", weeks: 14, updatedAt: T(7) } });
  const item = docFor(d, "notes/n1");
  assert.equal(item.id, "notes_n1");
  assert.equal(item.doc.editedAt, T(5));
  assert.equal(item.doc.title, "Note n1");
  assert.equal("updatedAt" in item.doc, false);
  assert.deepEqual(docFor(d, "notes/n2"), { id: "notes_n2", doc: { deletedAt: T(6), editedAt: T(6) } });
  assert.deepEqual(docFor(d, "settings/semester").doc, { start: "2026-09-07", weeks: 14, breaks: [], editedAt: T(7) });
  assert.equal(docFor(d, "notes/missing"), null);
});

test("docFor marks items that only carry the migration stamp", () => {
  const d = data({ notes: [note("n1", { updatedAt: T(3) }), note("n2", { updatedAt: T(4) })], migratedAt: T(3) });
  assert.equal(docFor(d, "notes/n1").doc.migrated, true);
  assert.equal("migrated" in docFor(d, "notes/n2").doc, false);
});

test("effectiveTime clamps a future editedAt to the server time", () => {
  assert.equal(effectiveTime({ editedAt: "2030-01-01T00:00:00.000Z", updatedAtMs: ms(NOW) }), ms(NOW));
  assert.equal(effectiveTime({ editedAt: T(3), updatedAtMs: ms(NOW) }), ms(T(3)));
  assert.equal(effectiveTime({ editedAt: T(3), updatedAtMs: null }), ms(T(3)));
});

test("newer remote edit replaces the local item", () => {
  const d = data({ notes: [note("n1", { updatedAt: T(5) })] });
  const out = mergeRemote(d, [remote("notes/n1", { ...note("n1"), title: "Remote", updatedAt: undefined }, T(6))], { nowIso: NOW });
  assert.equal(out.notes[0].title, "Remote");
  assert.equal(out.notes[0].updatedAt, T(6));
});

test("older remote edit is ignored", () => {
  const d = data({ notes: [note("n1", { title: "Local", updatedAt: T(6) })] });
  const out = mergeRemote(d, [remote("notes/n1", { ...note("n1"), title: "Remote" }, T(5))], { nowIso: NOW });
  assert.equal(out.notes[0].title, "Local");
});

test("a new remote item is added", () => {
  const out = mergeRemote(data({}), [remote("todos/t1", { id: "t1", title: "HW" }, T(5))], { nowIso: NOW });
  assert.equal(out.todos[0].title, "HW");
});

test("tombstone beats older edit", () => {
  const d = data({ notes: [note("n1", { updatedAt: T(10) })] });
  const out = mergeRemote(d, [remote("notes/n1", { deletedAt: T(11) }, T(11))], { nowIso: NOW });
  assert.equal(normalizeData(out).notes.length, 0);
  assert.equal(out.deleted["notes/n1"], T(11));
});

test("edit after tombstone brings the item back", () => {
  const d = data({ deleted: { "notes/n1": T(10) } });
  const out = normalizeData(mergeRemote(d, [remote("notes/n1", note("n1"), T(11))], { nowIso: NOW }));
  assert.equal(out.notes.length, 1);
  assert.equal(out.deleted["notes/n1"], undefined);
});

test("a delayed offline edit loses to a later delete even when uploaded after it", () => {
  // Edit made Monday (day 14) offline, uploaded Wednesday (day 16); delete made Tuesday (day 15).
  const d = data({ deleted: { "notes/n1": T(15) } });
  const out = normalizeData(mergeRemote(d, [remote("notes/n1", note("n1"), T(14), T(16))], { nowIso: NOW }));
  assert.equal(out.notes.length, 0);
});

test("pending local edit beats an older incoming remote", () => {
  const d = data({ notes: [note("n1", { title: "Local", updatedAt: T(9) })], pendingSync: ["notes/n1"] });
  const out = mergeRemote(d, [remote("notes/n1", { ...note("n1"), title: "Remote" }, T(5))], { nowIso: NOW });
  assert.equal(out.notes[0].title, "Local");
  assert.deepEqual(out.pendingSync, ["notes/n1"]);
});

test("a newer remote copy beats a pending older edit and drops it from pending", () => {
  const d = data({ notes: [note("n1", { title: "Local", updatedAt: T(5) })], pendingSync: ["notes/n1"] });
  const out = mergeRemote(d, [remote("notes/n1", { ...note("n1"), title: "Remote" }, T(9))], { nowIso: NOW });
  assert.equal(out.notes[0].title, "Remote");
  assert.deepEqual(out.pendingSync, []);
});

test("a remote tombstone beats a pending older edit", () => {
  // Edited offline Monday (14), deleted elsewhere Tuesday (15).
  const d = data({ notes: [note("n1", { updatedAt: T(14) })], pendingSync: ["notes/n1"] });
  const out = normalizeData(mergeRemote(d, [remote("notes/n1", { deletedAt: T(15) }, T(15))], { nowIso: NOW }));
  assert.equal(out.notes.length, 0);
  assert.deepEqual(out.pendingSync, []);
});

test("a pending future-clock edit adopts the server time when its own write is confirmed", () => {
  const future = "2030-01-01T00:00:00.000Z";
  const d = data({ notes: [note("n1", { updatedAt: future })], pendingSync: ["notes/n1"] });
  const out = mergeRemote(d, [remote("notes/n1", note("n1"), future, NOW)], { nowIso: NOW });
  assert.equal(out.notes[0].updatedAt, NOW);
  assert.deepEqual(out.pendingSync, []);
});

test("a pending edit's own still-local echo (no server time) changes nothing", () => {
  const d = data({ notes: [note("n1", { updatedAt: T(5) })], pendingSync: ["notes/n1"] });
  const echo = { id: "notes_n1", doc: { ...note("n1"), editedAt: T(5), updatedAtMs: null } };
  const out = mergeRemote(d, [echo], { nowIso: NOW });
  assert.deepEqual(out.pendingSync, ["notes/n1"]);
});

test("remote semester replaces an older local one", () => {
  const d = data({ semester: { start: "2026-09-07", weeks: 14, updatedAt: T(5) } });
  const out = mergeRemote(d, [remote("settings/semester", { start: "2026-09-14", weeks: 13 }, T(6))], { nowIso: NOW });
  assert.deepEqual(out.semester, { start: "2026-09-14", weeks: 13, breaks: [], updatedAt: T(6) });
});

test("foldCourses keeps the earliest course and re-points its todo", () => {
  const d = {
    ...emptyData(),
    courses: [
      { id: "c1", name: "maths ", createdAt: T(5), updatedAt: T(5) },
      { id: "c2", name: "Maths", createdAt: T(1), updatedAt: T(1) },
    ],
    todos: [{ id: "t1", title: "HW", courseId: "c1", updatedAt: T(5) }],
    lastFocusCourseId: "c1",
  };
  const { data: out, changedKeys } = foldCourses(d, NOW);
  assert.deepEqual(out.courses.map((c) => c.id), ["c2"]);
  assert.equal(out.todos[0].courseId, "c2");
  assert.equal(out.todos[0].updatedAt, NOW);
  assert.equal(out.deleted["courses/c1"], NOW);
  assert.equal(out.lastFocusCourseId, "c2");
  assert.deepEqual(changedKeys.sort(), ["courses/c1", "todos/t1"]);
});

test("foldCourses breaks createdAt ties by lowest id", () => {
  const d = { ...emptyData(), courses: [{ id: "cb", name: "Art", createdAt: T(1) }, { id: "ca", name: "ART", createdAt: T(1) }] };
  assert.deepEqual(foldCourses(d, NOW).data.courses.map((c) => c.id), ["ca"]);
});

test("mergeRemote folds a same-name course arriving from another device and marks it pending", () => {
  const d = data({
    courses: [{ id: "c1", name: "Maths", createdAt: T(1), updatedAt: T(1) }],
    classes: [{ id: "k1", courseId: "c1", day: 1, start: "09:00", end: "10:00", updatedAt: T(1) }],
  });
  const out = mergeRemote(d, [remote("courses/c2", { id: "c2", name: "maths", createdAt: T(2) }, T(2))], { nowIso: NOW });
  assert.deepEqual(out.courses.map((c) => c.id), ["c1"]);
  assert.ok(out.pendingSync.includes("courses/c2"));
});

test("firstSignInCase table", () => {
  const c = (guestHasData, cloudHasData, guestClaimed) => firstSignInCase({ guestHasData, cloudHasData, guestClaimed });
  assert.equal(c(false, false, false), "empty");
  assert.equal(c(false, true, false), "download");
  assert.equal(c(true, false, false), "upload");
  assert.equal(c(true, true, false), "ask");
  assert.equal(c(true, true, true), "download");
  assert.equal(c(true, false, true), "empty");
});

test("cloudToData builds data and knows which items were migration-only", () => {
  const { data: d, migratedKeys } = cloudToData([
    remote("notes/n1", { ...note("n1"), migrated: true }, T(3)),
    remote("notes/n2", { deletedAt: T(4) }, T(4)),
    remote("todos/t1", { id: "t1", title: "HW" }, T(5)),
  ], { nowIso: NOW });
  assert.equal(d.notes.length, 1);
  assert.equal(d.notes[0].updatedAt, T(3));
  assert.equal(d.deleted["notes/n2"], T(4));
  assert.equal(d.todos[0].updatedAt, T(5));
  assert.deepEqual([...migratedKeys], ["notes/n1"]);
});

const opts = () => ({ newId: seq(), nowIso: NOW });

test("merge keeps one copy of identical items", () => {
  const device = data({ notes: [note("n1", { updatedAt: T(3) })], migratedAt: T(3) });
  const cloud = [remote("notes/n1", { ...note("n1"), migrated: true }, T(2))];
  const out = firstSignIn(device, cloud, "merge", opts());
  assert.equal(out.notes.length, 1);
  assert.deepEqual(out.pendingSync, []);
});

test("merge keeps both copies when times are migration-only", () => {
  const device = data({ notes: [note("n1", { title: "Lab 2", content: "device", updatedAt: T(3) })], migratedAt: T(3) });
  const cloud = [remote("notes/n1", { ...note("n1"), title: "Lab 2", content: "cloud", migrated: true }, T(2))];
  const out = firstSignIn(device, cloud, "merge", opts());
  const titles = out.notes.map((n) => n.title).sort();
  assert.deepEqual(titles, ["Lab 2", "Lab 2 (from this device)"]);
  const copy = out.notes.find((n) => n.title.endsWith("(from this device)"));
  assert.equal(copy.id, "nnew1");
  assert.equal(copy.content, "device");
  assert.deepEqual(out.pendingSync, ["notes/nnew1"]);
});

test("merge picks the later real edit", () => {
  const device = data({ notes: [note("n1", { content: "device", updatedAt: T(9) })], migratedAt: T(3) });
  const cloud = [remote("notes/n1", { ...note("n1"), content: "cloud" }, T(8))];
  const out = firstSignIn(device, cloud, "merge", opts());
  assert.equal(out.notes.length, 1);
  assert.equal(out.notes[0].content, "device");
  assert.deepEqual(out.pendingSync, ["notes/n1"]);
});

test("merge adds device-only items as pending and keeps cloud-only items", () => {
  const device = data({ todos: [{ id: "t1", title: "Mine", updatedAt: T(4) }] });
  const cloud = [remote("todos/t2", { id: "t2", title: "Theirs" }, T(5))];
  const out = firstSignIn(device, cloud, "merge", opts());
  assert.deepEqual(out.todos.map((t) => t.id).sort(), ["t1", "t2"]);
  assert.deepEqual(out.pendingSync, ["todos/t1"]);
});

test("use-device tombstones cloud-only items", () => {
  const device = data({ todos: [{ id: "t1", title: "Mine", updatedAt: T(4) }] });
  const cloud = [remote("todos/t2", { id: "t2", title: "Theirs" }, T(5))];
  const out = normalizeData(firstSignIn(device, cloud, "use-device", opts()));
  assert.deepEqual(out.todos.map((t) => t.id), ["t1"]);
  assert.equal(out.deleted["todos/t2"], NOW);
  assert.deepEqual(out.pendingSync, ["todos/t1", "todos/t2"]);
});

test("use-account takes the cloud data unchanged", () => {
  const device = data({ todos: [{ id: "t1", title: "Mine", updatedAt: T(4) }] });
  const cloud = [remote("todos/t2", { id: "t2", title: "Theirs" }, T(5))];
  const out = firstSignIn(device, cloud, "use-account", opts());
  assert.deepEqual(out.todos.map((t) => t.id), ["t2"]);
  assert.deepEqual(out.pendingSync, []);
});

test("a device with a future clock adopts the server-clamped time when its own upload echoes back", () => {
  const future = "2030-01-01T00:00:00.000Z";
  const d = data({ notes: [note("n1", { updatedAt: future })] });
  const echo = remote("notes/n1", note("n1"), future, NOW);
  const out = mergeRemote(d, [echo], { nowIso: NOW });
  assert.equal(out.notes[0].updatedAt, NOW);
  // and a later real edit from another device now wins
  const later = mergeRemote(out, [remote("notes/n1", { ...note("n1"), title: "Other" }, T(18))], { nowIso: NOW });
  assert.equal(later.notes[0].title, "Other");
});

test("first sign-in folds duplicate cloud courses instead of dropping their classes", () => {
  const cloud = [
    remote("courses/c1", { id: "c1", name: "Maths", createdAt: T(1) }, T(1)),
    remote("courses/c2", { id: "c2", name: "maths", createdAt: T(2) }, T(2)),
    remote("classes/k2", { id: "k2", courseId: "c2", day: 1, start: "09:00", end: "10:00" }, T(2)),
  ];
  const out = firstSignIn(data({}), cloud, "use-account", opts());
  assert.deepEqual(out.courses.map((c) => c.id), ["c1"]);
  assert.equal(out.classes.length, 1);
  assert.equal(out.classes[0].courseId, "c1");
  assert.deepEqual(out.pendingSync, ["classes/k2", "courses/c2"]);
});

test("a cloud doc with an unreadable edit time is skipped, not thrown", () => {
  const bad = { id: "notes_n1", doc: { ...note("n1"), editedAt: "", updatedAtMs: null } };
  assert.doesNotThrow(() => mergeRemote(data({}), [bad], { nowIso: NOW }));
  assert.doesNotThrow(() => cloudToData([bad], { nowIso: NOW }));
});

// ---- One-week changes and break weeks ----
const course = { id: "c1", name: "Maths", createdAt: T(1), updatedAt: T(1) };
const klass = (extra = {}) => ({ id: "k1", courseId: "c1", day: 1, start: "09:00", end: "10:00", updatedAt: T(1), ...extra });
const cancelled = (date, updatedAt = T(5)) => ({ id: `x-k1-${date}`, classId: "k1", date, kind: "cancel", updatedAt });
const timetable = (extra = {}) => data({ courses: [course], classes: [klass()], ...extra });
const strip = ({ id, updatedAt, ...fields }) => fields;
const KEY = "classChanges/x-k1-2026-12-15";
const cancelFields = { classId: "k1", date: "2026-12-15", kind: "cancel" };

test("breaks travel with the semester; a version 4 doc without them means none", () => {
  const d = data({ semester: { start: "2026-09-07", weeks: 14, breaks: [9], updatedAt: T(5) } });
  assert.deepEqual(docFor(d, "settings/semester").doc, { start: "2026-09-07", weeks: 14, breaks: [9], editedAt: T(5) });
  const merged = (fields) => mergeRemote(d, [remote("settings/semester", { start: "2026-09-07", weeks: 14, ...fields }, T(6))], { nowIso: NOW });
  assert.deepEqual(merged({ breaks: [8] }).semester.breaks, [8]);
  assert.deepEqual(merged({}).semester.breaks, []);
});

test("two devices changing different dates of one class keep both changes", () => {
  const d = timetable({ classChanges: [cancelled("2026-12-15")] });
  const out = mergeRemote(d, [remote("classChanges/x-k1-2026-12-22", { ...cancelFields, date: "2026-12-22" }, T(6))], { nowIso: NOW });
  assert.deepEqual(out.classChanges.map((x) => x.date).sort(), ["2026-12-15", "2026-12-22"]);
});

test("a change is deleted everywhere when its class moves day or is deleted on another device", () => {
  const d = timetable({ classChanges: [cancelled("2026-12-15")] });
  const docs = [remote("classes/k1", strip(klass({ day: 2 })), T(6)), remote("classes/k1", { deletedAt: T(6) }, T(6))];
  for (const doc of docs) {
    const out = mergeRemote(d, [doc], { nowIso: NOW });
    assert.deepEqual(out.classChanges, []);
    assert.equal(out.deleted[KEY], NOW);
    assert.ok(out.pendingSync.includes(KEY));
  }
});

test("a change that arrives before its class is never deleted from the cloud", () => {
  const out = mergeRemote(data({}), [remote(KEY, cancelFields, T(6))], { nowIso: NOW });
  assert.equal(KEY in out.deleted, false);
  assert.deepEqual(out.pendingSync, []);
});

test("first sign-in, merge both: a class kept twice leaves its changes on the original", () => {
  const device = timetable({ classes: [klass({ venue: "B", updatedAt: T(3) })], classChanges: [cancelled("2026-12-15")], migratedAt: T(3) });
  const docs = [remote("courses/c1", strip(course), T(1)), remote("classes/k1", strip(klass({ venue: "A" })), T(2))];
  const out = firstSignIn(device, docs, "merge", { newId: seq(), nowIso: NOW });
  assert.equal(out.classes.length, 2);
  assert.deepEqual(out.classChanges.map((x) => x.classId), ["k1"]);
  assert.ok(out.pendingSync.includes(KEY));
});

test("a device that stored the semester as version 4 picks up the breaks after upgrading", () => {
  const d = data({ semester: { start: "2026-09-07", weeks: 14, updatedAt: T(5) } });
  const doc = { start: "2026-09-07", weeks: 14, breaks: [9] };
  const out = mergeRemote(d, [remote("settings/semester", doc, T(5), T(6))], { nowIso: NOW });
  assert.deepEqual(out.semester, { ...doc, updatedAt: T(5) });
  assert.deepEqual(out.pendingSync, []);
  // An edit still waiting to upload is not replaced.
  const waiting = { ...d, semester: { ...d.semester, breaks: [3] }, pendingSync: ["settings/semester"] };
  assert.deepEqual(mergeRemote(waiting, [remote("settings/semester", doc, T(5), T(6))], { nowIso: NOW }).semester.breaks, [3]);
});

// ---- Version 6: grades ----
const scale = (updatedAt, extra = {}) => ({ ...EXAMPLE_SCALE, ...extra, updatedAt });
const plan = (updatedAt, extra = {}) => ({ startGpa: 3.42, startCredits: 45, targetCgpa: null, ...extra, updatedAt });
const courseItem = (id, name = id, extra = {}) => ({ id, name, color: "#112233", credits: 3, createdAt: T(1), updatedAt: T(1), ...extra });
const work = (id, courseId, updatedAt = T(2)) => ({ id, courseId, name: id, weight: 60, score: 80, outOf: 100, examId: null, createdAt: T(2), updatedAt });
const final = (courseId, letter, updatedAt) => ({ id: `g-${courseId}`, courseId, final: { kind: "letter", letter }, target: null, updatedAt });

test("the scale and plan travel as settings; a cleared plan still syncs", () => {
  const d = data({ gradeScale: scale(T(5)), gpaPlan: plan(T(6), { startGpa: null, startCredits: null }) });
  assert.deepEqual(docFor(d, "settings/gradeScale"), { id: "settings_gradeScale", doc: { ...EXAMPLE_SCALE, editedAt: T(5) } });
  assert.deepEqual(docFor(d, "settings/gpaPlan").doc, { startGpa: null, startCredits: null, targetCgpa: null, editedAt: T(6) });
  const there = data({ gpaPlan: plan(T(5)) });
  const merged = mergeRemote(there, [remote("settings/gpaPlan", docFor(d, "settings/gpaPlan").doc, T(6)), remote("settings/gradeScale", EXAMPLE_SCALE, T(5))], { nowIso: NOW });
  assert.equal(merged.gpaPlan.startGpa, null);
  assert.deepEqual(merged.gradeScale, scale(T(5)));
  assert.equal(mergeRemote(d, [remote("settings/gradeScale", { ...EXAMPLE_SCALE, maxGpa: 5 }, T(4))], { nowIso: NOW }).gradeScale.maxGpa, 4);
});

test("two devices adding different marks to one course keep both, even past 100%", () => {
  const d = data({ courses: [courseItem("c1")], assessments: [work("a1", "c1")] });
  const merged = normalizeData(mergeRemote(d, [remote("assessments/a2", work("a2", "c1"), T(3))], { nowIso: NOW }));
  assert.deepEqual(merged.assessments.map((a) => a.id), ["a1", "a2"]);
});

test("folding same-name courses moves marks and keeps the later grade", () => {
  const twins = [courseItem("c1", "Maths"), courseItem("c2", "maths", { createdAt: T(2) })];
  const fold = (courseGrades) => foldCourses({ ...data({}), courses: twins, assessments: [work("a1", "c2")], courseGrades }, NOW);
  const moved = fold([final("c2", "B", T(4))]);
  assert.equal(moved.data.assessments[0].courseId, "c1");
  assert.deepEqual(moved.data.courseGrades.map((g) => [g.id, g.courseId, g.final.letter]), [["g-c1", "c1", "B"]]);
  assert.equal(moved.data.deleted["courseGrades/g-c2"], NOW);
  for (const key of ["assessments/a1", "courseGrades/g-c1", "courseGrades/g-c2"]) assert.ok(moved.changedKeys.includes(key), key);
  assert.equal(fold([final("c1", "A", T(5)), final("c2", "B", T(4))]).data.courseGrades[0].final.letter, "A");
  assert.equal(fold([final("c1", "A", T(3)), final("c2", "B", T(4))]).data.courseGrades[0].final.letter, "B");
});

test("marks and past courses of something deleted elsewhere get tombstones; early arrivals don't", () => {
  const d = data({ courses: [courseItem("c1")], assessments: [work("a1", "c1")], courseGrades: [final("c1", "A", T(2))],
    pastSemesters: [{ id: "s1", name: "One", position: 1, updatedAt: T(1) }], pastCourses: [{ id: "p1", semesterId: "s1", name: "X", credits: 3, kind: "pass", updatedAt: T(1) }] });
  const gone = (key) => remote(key, { deletedAt: T(5) }, T(5));
  const merged = mergeRemote(d, [gone("courses/c1"), gone("pastSemesters/s1")], { nowIso: NOW });
  for (const key of ["assessments/a1", "courseGrades/g-c1", "pastCourses/p1"]) {
    assert.equal(merged.deleted[key], NOW, key);
    assert.ok(merged.pendingSync.includes(key), key);
  }
  const early = mergeRemote(data({}), [remote("assessments/a1", work("a1", "c1"), T(3))], { nowIso: NOW });
  assert.deepEqual([early.deleted, early.pendingSync], [{}, []]);
});

test("first sign-in: merge keeps both histories and the later scale; use-device keeps the account's scale if it has none", () => {
  const sem = (id) => ({ id, name: id, position: 1, updatedAt: T(1) });
  const docs = [remote("pastSemesters/s2", sem("s2"), T(1)), remote("settings/gradeScale", { ...EXAMPLE_SCALE, maxGpa: 5 }, T(4))];
  const run = (device, choice) => firstSignIn(device, docs, choice, { newId: seq(), nowIso: NOW });
  const merged = run(data({ pastSemesters: [sem("s1")], gradeScale: scale(T(6)) }), "merge");
  assert.deepEqual(merged.pastSemesters.map((s) => s.id).sort(), ["s1", "s2"]);
  assert.equal(merged.gradeScale.maxGpa, 4);
  assert.deepEqual(merged.pendingSync, ["pastSemesters/s1", "settings/gradeScale"]);
  assert.equal(run(data({ pastSemesters: [sem("s1")] }), "use-device").gradeScale.maxGpa, 5);
  assert.equal(run(data({}), "use-account").gradeScale.maxGpa, 5);
});

test("events sync: a later edit wins, a fold moves them, and merging keeps both sides", () => {
  const event = (id, extra = {}) => ({ id, title: "Club", date: "2026-12-16", updatedAt: T(5), ...extra });
  const d = data({ version: 7, events: [event("v1")] });
  const out = mergeRemote(d, [remote("events/v1", { id: "v1", title: "Moved", date: "2026-12-17" }, T(6))], { nowIso: NOW });
  assert.deepEqual([out.events[0].title, out.events[0].date], ["Moved", "2026-12-17"]);

  const twins = [{ id: "c1", name: "Maths", createdAt: T(1) }, { id: "c2", name: "maths", createdAt: T(2) }];
  const fold = foldCourses({ ...emptyData(), courses: twins, events: [event("v1", { courseId: "c2" })] }, NOW);
  assert.equal(fold.data.events[0].courseId, "c1");
  assert.ok(fold.changedKeys.includes("events/v1"));

  const merged = firstSignIn(d, [remote("events/v2", { id: "v2", title: "Cloud", date: "2026-12-18" }, T(4))], "merge", { newId: seq(), nowIso: NOW });
  assert.deepEqual(merged.events.map((e) => e.id).sort(), ["v1", "v2"]);
  assert.deepEqual(merged.pendingSync, ["events/v1"]);
});
