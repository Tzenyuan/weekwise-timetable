# One-week Class Changes and Break Weeks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A student can cancel or change one class for one week and mark break weeks, and every screen, the calendar export and every synced device agree.

**Architecture:** Each one-week change is its own synced item (`classChanges`); break weeks are week numbers inside `semester`. One pure selector, `classesOn(data, date)`, answers "which classes happen on this date", and the week grid, Today, the board and "next class" all read it. The `.ics` text moves from `timetable.js` into a new pure module, `js/ical.js`.

**Tech Stack:** Native ES modules, Node's built-in test runner. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-17-class-changes-design.md`

## Global Constraints

- No build step, no npm dependencies. Rules are pure and tested; screens only render and take input.
- `DATA_VERSION` becomes **5**. The storage key names stay the same. Only `store.js` writes them.
- Dates are local `YYYY-MM-DD` strings. Weeks run Monday to Sunday; `day` is 0 (Monday) to 6 (Sunday).
- Break weeks count toward the total: 14 weeks with week 9 off is still "of 14", with 13 teaching weeks.
- One-week times obey the same 08:00–20:00 rule as classes.
- User text reaches the DOM only through `textContent` or `setAttribute`.
- Works at 375px, in all five themes (Mint, Lemon, Shu, Sumi, Yoru), and with mouse, touch and keyboard.
- Exact copy: `Cancel this week only`, `Change this week only`, `Restore usual class`, `Cancelled`, `This week only`, `Break week`, `13 teaching weeks`, `Week 9 of 14 · Break · 59% done`.
- Work on a branch `class-changes`, not `main`. Run `npm test` before each commit (baseline: 203 passing).

## Review Focus

1. **The saved semester has already ended.** The grid is now empty there, so a newly added class seems to vanish. The banner must name the semester dates and say where to change them (Task 5).
2. **The next class is a week or more away** (after a break, or before the semester). "Next class Mon 10:00" would read as this Monday, so it must include the date (Task 2).
3. **A week is marked as a break after one of its classes was moved.** The moved class must not show in the break (Task 2).
4. **Another class is moved into a cancelled class's slot.** It must be allowed, and the live class must be readable and tappable above the cancelled one (Task 5).
5. **A change arrives from the cloud before its class does.** It must not be deleted from the cloud (Task 3).

---

### Task 1: Data version 5 and the store operations

**Files:**
- Modify: `js/ui.js`, `js/store.js`
- Test: `tests/ui.test.js`, `tests/store.test.js`

**Interfaces:**
- Produces, in `ui.js` (valid date strings in):
  - `weekdayIndex(date: string): number` (0 = Monday)
  - `mondayOf(date: string): string`
- Produces, in `store.js`:
  - `DATA_VERSION = 5`; `SYNC_TYPES` gains `"classChanges"` directly after `"classes"`; `emptyData()` gains `classChanges: []`.
  - Cancel item: `{ id, classId, date, kind: "cancel", updatedAt }`. Change item: `{ id, classId, date, kind: "change", newDate, start, end, venue, updatedAt }`.
  - `semester: { start, weeks, breaks: number[], updatedAt }`, with keys in that order.
  - `occurrenceId(classId, date): string` → `` `x-${classId}-${date}` ``
  - `cancelOccurrence(data, classId, date)`, `changeOccurrence(data, classId, date, { newDate, start, end, venue })`, `restoreOccurrence(data, classId, date)`. Each returns `{ ok: true }` or `{ ok: false, error: "not-found" | "invalid-change" }`.
  - `setSemester(data, { start, weeks, breaks? })`, with the new error `"all-breaks"`.

- [ ] **Step 1: Write the failing tests**

`tests/ui.test.js`:

```js
test("weekdayIndex and mondayOf use Monday-first weeks", () => {
  assert.equal(weekdayIndex("2026-12-14"), 0);
  assert.equal(weekdayIndex("2026-12-20"), 6);
  assert.equal(mondayOf("2026-12-20"), "2026-12-14");
  assert.equal(mondayOf("2027-01-01"), "2026-12-28");
});
```

`tests/store.test.js`, at the end (2026-12-15 is a Tuesday; reuse the file's `T`, `at`, `fakeStorage`, `DATA_KEY`):

```js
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

test("version 4 data loads as version 5, is saved, and no edit time changes", () => {
  const v4 = { version: 4, todos: [{ id: "t1", title: "HW", updatedAt: T(3) }], semester: { start: "2026-09-07", weeks: 14, updatedAt: T(4) } };
  const storage = fakeStorage({ [DATA_KEY]: JSON.stringify(v4) });
  createStore({ storage, now: at(T(17)) });
  const saved = JSON.parse(storage.getItem(DATA_KEY));
  assert.equal(saved.version, 5);
  assert.deepEqual(saved.classChanges, []);
  assert.deepEqual(saved.semester, { start: "2026-09-07", weeks: 14, breaks: [], updatedAt: T(4) });
  assert.equal(saved.todos[0].updatedAt, T(3));
  assert.deepEqual(saved.pendingSync, []);
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `node --test tests/ui.test.js tests/store.test.js`
Expected: FAIL, missing exports `weekdayIndex` and `cancelOccurrence`.

- [ ] **Step 3: Implement in `js/ui.js` and `js/store.js`**
  - In `normalizeData`, read `classChanges` **after** the tombstone filter, so a class removed by its tombstone takes its changes with it. Apply the same tombstone rule to the changes. Require `id === occurrenceId(classId, date)`.
  - No delete or day-change cascade code is needed: `store.update` normalises, and `stampChanges` already tombstones and queues whatever disappeared.
  - `normalizeData` filling in the defaults is the 4 → 5 migration. `migrateToV4` ends with `out.version = DATA_VERSION`. `load()` saves whenever the stored version is below `DATA_VERSION`; `toV4` still runs only below 4.
  - In `setSemester`, omitted `breaks` means keep the current ones, cleaned against the new length.

- [ ] **Step 4: Update existing expectations**

Version assertions of `4` on loaded or migrated data become `DATA_VERSION`. Exact semester objects in `store.test.js` gain `breaks: []`. Leave raw `version: 4` inputs alone.

- [ ] **Step 5: Run and commit**

Run: `node --test tests/ui.test.js tests/store.test.js`
Expected: PASS. (`tests/sync.test.js` may fail on exact semester objects until Task 3; nothing else may.)

```bash
git add js/ui.js js/store.js tests/ui.test.js tests/store.test.js
git commit -m "Data version 5: one-week class changes and break weeks"
```

---

### Task 2: One rule for "classes on this date"

**Files:**
- Modify: `js/selectors.js`, `js/today.js`, `js/courses.js`, `styles.css`
- Test: `tests/selectors.test.js`

**Interfaces:**
- Consumes: `weekdayIndex`, `mondayOf` (Task 1), the `classChanges` and `semester.breaks` shapes.
- Produces, in `selectors.js` (`semester` may be null everywhere except `semesterEnd`, `teachingWeeks` and `semesterProgress`):
  - `classesOn(data, date, semester = data.semester ?? null): { cls, usual, course, usualDate, status }[]`, by start time. `cls` is the class **with the one-week day, start, end and venue already applied**, so readers keep using `cls.start` and so on. `usual` is the stored class. `status` is `"usual" | "changed" | "cancelled"`.
  - `semesterWeek(date, semester): { number, isBreak } | null`
  - `weekStatus(monday, semester): "teaching" | "break" | "outside"` (outside only when all 7 days are outside)
  - `teachingWeeks(semester): number`
  - `semesterEnd(semester): string`, the last day, a Sunday
  - `semesterProgress(semester, today: string): { percent: number, label: string }`
  - `todayClasses` items can have `state: "cancelled"`. `todayClasses`, `currentOrNextClass`, `boardWeek` and `nextClass` keep their signatures.

- [ ] **Step 1: Write the failing tests**

```js
// ---- One-week changes and break weeks ----
// Semester: Monday 2026-12-07, 4 weeks, week 3 (21-27 Dec) is a break. k1 is Tuesdays 09:00.
const sem4 = { start: "2026-12-07", weeks: 4, breaks: [3] };
const change = (date, extra = {}) => ({ id: `x-k1-${date}`, classId: "k1", date, kind: "cancel", ...extra });
const toThursday = { kind: "change", newDate: "2026-12-17", start: "08:00", end: "09:00", venue: "B2" };
const weekly = (classChanges = [], semester = sem4) => ({
  courses: [{ id: "A", name: "Maths", color: "#ff0000" }],
  classes: [
    { id: "k1", courseId: "A", type: "lecture", format: "physical", venue: "A1", day: 1, start: "09:00", end: "10:00" },
    { id: "k2", courseId: "A", type: "lecture", format: "physical", venue: "A1", day: 3, start: "10:00", end: "11:00" },
  ],
  classChanges, semester,
});
const brief = (list) => list.map((x) => [x.usual.id, x.status, x.cls.start, x.cls.venue]);

test("classesOn: usual, cancelled, and moved to another day", () => {
  assert.deepEqual(brief(classesOn(weekly(), "2026-12-15")), [["k1", "usual", "09:00", "A1"]]);
  assert.deepEqual(brief(classesOn(weekly([change("2026-12-15")]), "2026-12-15")), [["k1", "cancelled", "09:00", "A1"]]);
  const d = weekly([change("2026-12-15", toThursday)]);
  assert.deepEqual(classesOn(d, "2026-12-15"), []);
  const thursday = classesOn(d, "2026-12-17");
  assert.deepEqual(brief(thursday), [["k1", "changed", "08:00", "B2"], ["k2", "usual", "10:00", "A1"]]);
  assert.equal(thursday[0].usualDate, "2026-12-15");
  assert.equal(thursday[0].cls.day, 3);
  assert.equal(thursday[0].course.name, "Maths");
  assert.deepEqual(brief(classesOn(d, "2026-12-08")), [["k1", "usual", "09:00", "A1"]]);
});

test("classesOn: nothing in a break or outside the semester, even for a changed class; all weeks without a semester", () => {
  const inBreak = change("2026-12-22", { kind: "change", newDate: "2026-12-23", start: "09:00", end: "10:00", venue: "B" });
  assert.deepEqual(classesOn(weekly([inBreak]), "2026-12-22"), []);
  assert.deepEqual(classesOn(weekly([inBreak]), "2026-12-23"), []);
  assert.deepEqual(classesOn(weekly(), "2026-12-01"), []);
  assert.deepEqual(classesOn(weekly(), "2027-01-05"), []);
  assert.equal(classesOn(weekly([], null), "2027-01-05").length, 1);
});

test("classesOn: a class moved to a day of week 1 before the semester start still shows", () => {
  const d = weekly([change("2026-12-08", { kind: "change", newDate: "2026-12-07", start: "09:00", end: "10:00", venue: "B" })],
    { start: "2026-12-08", weeks: 4, breaks: [] });
  assert.deepEqual(brief(classesOn(d, "2026-12-07")), [["k1", "changed", "09:00", "B"]]);
});

test("semester weeks run Monday to Sunday, also for a mid-week start", () => {
  const wed = { start: "2026-09-09", weeks: 14, breaks: [9] };
  assert.equal(inSemester("2026-09-08", wed), false);
  assert.deepEqual(semesterWeek("2026-09-09", wed), { number: 1, isBreak: false });
  assert.deepEqual(semesterWeek("2026-09-14", wed), { number: 2, isBreak: false });
  assert.deepEqual(semesterWeek("2026-11-02", wed), { number: 9, isBreak: true });
  assert.equal(semesterEnd(wed), "2026-12-13");
  assert.equal(semesterWeek("2026-12-14", wed), null);
  assert.equal(teachingWeeks(wed), 13);
});

test("weekStatus: teaching, break, outside, partly inside, no semester", () => {
  assert.equal(weekStatus("2026-12-14", sem4), "teaching");
  assert.equal(weekStatus("2026-12-21", sem4), "break");
  assert.equal(weekStatus("2027-01-04", sem4), "outside");
  assert.equal(weekStatus("2026-09-07", { start: "2026-09-09", weeks: 14, breaks: [] }), "teaching");
  assert.equal(weekStatus("2027-01-04", null), "teaching");
});

test("semesterProgress: the break counts toward the total", () => {
  const s = { start: "2026-09-07", weeks: 14, breaks: [9] };
  assert.deepEqual(semesterProgress(s, "2026-11-04"), { percent: 59, label: "Week 9 of 14 · Break · 59% done" });
  assert.deepEqual(semesterProgress(s, "2026-11-09"), { percent: 64, label: "Week 10 of 14 · 64% done" });
  assert.deepEqual(semesterProgress(s, "2026-09-01"), { percent: 0, label: "Starts in 1 week · 0% done" });
  assert.deepEqual(semesterProgress(s, "2026-12-14"), { percent: 100, label: "Semester complete · 100% done" });
});

test("nextClass skips cancelled classes and breaks, and uses one-week times", () => {
  const monday = new Date(2026, 11, 14, 8, 0);
  assert.equal(nextClass(weekly([change("2026-12-15")]), "A", monday).cls.id, "k2");
  const next = nextClass(weekly([change("2026-12-15", toThursday)]), "A", monday);
  assert.equal(next.startsAt.getTime(), new Date(2026, 11, 17, 8, 0).getTime());
  const afterThursday = new Date(2026, 11, 17, 12, 0);
  const afterBreak = nextClass(weekly(), "A", afterThursday);
  assert.equal(afterBreak.startsAt.getTime(), new Date(2026, 11, 29, 9, 0).getTime());
  assert.equal(nextClassLabel(afterBreak, afterThursday), "Next class Tue 29 Dec 09:00 · A1");
  assert.equal(nextClass(weekly(), "A", new Date(2027, 0, 4)), null);
});

test("Today lists a cancelled class but never calls it now or next; the board leaves it out", () => {
  const d = weekly([change("2026-12-15")]);
  const tuesday = new Date(2026, 11, 15, 8, 30);
  assert.deepEqual(todayClasses(d, tuesday, sem4).map((x) => x.state), ["cancelled"]);
  assert.deepEqual(currentOrNextClass(d, tuesday, sem4), { kind: "none" });
  const { days } = boardWeek(d, "2026-12-14", opts({ semester: sem4 }));
  assert.deepEqual(days.map((day) => day.classes.length), [0, 0, 0, 1, 0]);
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `node --test tests/selectors.test.js`
Expected: FAIL, missing export `classesOn`.

- [ ] **Step 3: Implement in `js/selectors.js`**
  - A change counts only when its usual `date` is inside the semester and not in a break (Review Focus 3).
  - Tolerate missing `classChanges` and `breaks`; older fixtures have neither. Keep returning classes whose course is missing with `course: null`.
  - `nextClass` walks at most 53 weeks of dates and returns early when the course has no classes.
  - `nextClassLabel` writes `Tue 29 Dec 09:00` when the class is 7 or more calendar days away, and is otherwise unchanged (Review Focus 2).
  - `semesterProgress` percent is days since `start` over the days from `start` through `semesterEnd`.
  - Remove every other "classes on this weekday" loop from `todayClasses` and `boardWeek`.

- [ ] **Step 4: Update `js/today.js`, `js/courses.js` and `styles.css`**
  - Today: a cancelled row is faded with its title struck through, mark `✕`, and `Cancelled` as its sub-line. `renderClasses` returns the number of classes that aren't cancelled.
  - Courses list: when `nextClass` is null but the course has classes, show `No upcoming classes` instead of `No classes yet`.

- [ ] **Step 5: Run and commit**

Run: `node --test tests/selectors.test.js`
Expected: PASS, with the older tests unedited.

```bash
git add js/selectors.js js/today.js js/courses.js styles.css tests/selectors.test.js
git commit -m "One rule for which classes happen on a date; Today, board and next class use it"
```

---

### Task 3: Sync

**Files:**
- Modify: `js/sync.js`, `js/cloud.js`
- Test: `tests/sync.test.js`

**Interfaces:**
- Consumes: `SYNC_TYPES` with `classChanges`, `semester.breaks`, `weekdayIndex`.
- Produces: `dropStrayChanges(data, nowIso): { data, changedKeys }`, the same shape as `foldCourses`. The semester cloud doc becomes `{ start, weeks, breaks, editedAt }`.

- [ ] **Step 1: Write the failing tests**

```js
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
```

- [ ] **Step 2: Run them and see them fail**

Run: `node --test tests/sync.test.js`
Expected: FAIL on `breaks` and on the deleted-everywhere test.

- [ ] **Step 3: Implement**
  - `dropStrayChanges`: a change is stray when its class is absent **and** has a `classes/<id>` tombstone, or when its class exists on a different weekday. Remove it, set its tombstone to the later of `nowIso` and its own `updatedAt`, and report its key. Leave a change whose class is absent without a tombstone (Review Focus 5).
  - Run it straight after `foldCourses`, before any `normalizeData`, everywhere `foldCourses` is called: `mergeRemote`, `cloudToData`, and both `firstSignIn` paths. Queue its keys the same way.
  - Add `classChanges: "x"` to `ID_PREFIX`. In `js/cloud.js`, new account documents use `dataVersion: 5`.

- [ ] **Step 4: Update existing expectations**

The exact semester objects in the older tests gain `breaks: []`.

- [ ] **Step 5: Run and commit**

Run: `npm test`
Expected: PASS, all files.

```bash
git add js/sync.js js/cloud.js tests/sync.test.js
git commit -m "Sync one-week class changes and break weeks"
```

---

### Task 4: Calendar export

**Files:**
- Create: `js/ical.js`, `tests/ical.test.js`
- Modify: `js/timetable.js`

**Interfaces:**
- Consumes: `classesOn`, `semesterWeek`, `semesterEnd`.
- Produces: `buildCalendar(data, { now: Date, endDate: string | null }): { text: string, exported: number, omitted: number }`. `text` is the whole file, folded, with CRLF line ends.

- [ ] **Step 1: Write the failing tests**

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCalendar } from "../js/ical.js";

// Tuesdays 09:00. Semester Monday 2026-12-07, 4 weeks, week 3 (21-27 Dec) is a break.
const now = new Date(2026, 11, 7, 8, 0);
const sem = { start: "2026-12-07", weeks: 4, breaks: [3] };
const cancel = (date) => ({ id: `x-k1-${date}`, classId: "k1", date, kind: "cancel" });
const moved = { id: "x-k1-2026-12-15", classId: "k1", date: "2026-12-15", kind: "change", newDate: "2026-12-17", start: "14:00", end: "15:00", venue: "B2" };
const make = (classChanges = [], semester = sem) => ({
  courses: [{ id: "c1", name: "Maths, 1" }],
  classes: [{ id: "k1", courseId: "c1", type: "lecture", format: "physical", venue: "A1", day: 1, start: "09:00", end: "10:00" }],
  classChanges, semester,
});
const build = (data, o = {}) => {
  const out = buildCalendar(data, { now, endDate: null, ...o });
  return { ...out, lines: out.text.replace(/\r\n /g, "").split("\r\n") };
};

test("the series runs inside the semester and skips break weeks", () => {
  const { lines, exported, text } = build(make());
  assert.equal(exported, 1);
  assert.ok(lines.includes("DTSTART:20261208T090000"));
  assert.ok(lines.includes("RRULE:FREQ=WEEKLY;BYDAY=TU;UNTIL=20270103T235959"));
  assert.deepEqual(lines.filter((l) => l.startsWith("EXDATE")), ["EXDATE:20261222T090000"]);
  assert.ok(lines.includes("SUMMARY:Maths\\, 1"));
  assert.ok(text.endsWith("END:VCALENDAR\r\n"));
});

test("a cancelled date is excluded; a changed one becomes its own event in the series", () => {
  const { lines, exported } = build(make([moved, cancel("2026-12-29")]));
  assert.equal(exported, 1);
  assert.deepEqual(lines.filter((l) => l.startsWith("EXDATE")), ["EXDATE:20261222T090000", "EXDATE:20261229T090000"]);
  assert.equal(lines.filter((l) => l === "UID:k1@weekwise.app").length, 2);
  const at = lines.indexOf("RECURRENCE-ID:20261215T090000");
  const event = lines.slice(lines.lastIndexOf("BEGIN:VEVENT", at), lines.indexOf("END:VEVENT", at));
  assert.ok(event.includes("DTSTART:20261217T140000"));
  assert.ok(event.includes("DTEND:20261217T150000"));
  assert.ok(event.includes("LOCATION:B2"));
  assert.equal(event.some((l) => l.startsWith("RRULE")), false);
});

test("the series starts at the first date that happens", () => {
  const { lines } = build(make([cancel("2026-12-08")]));
  assert.ok(lines.includes("DTSTART:20261215T090000"));
  assert.equal(lines.some((l) => l.includes(":20261208")), false);
});

test("a class whose usual time has passed today, but which moved to later this week, is still exported", () => {
  const { lines } = build(make([moved]), { now: new Date(2026, 11, 15, 12, 0) });
  assert.ok(lines.includes("RECURRENCE-ID:20261215T090000"));
});

test("an earlier end date wins; with no semester the series is open-ended", () => {
  assert.ok(build(make(), { endDate: "2026-12-16" }).lines.includes("RRULE:FREQ=WEEKLY;BYDAY=TU;UNTIL=20261216T235959"));
  assert.ok(build(make([], null)).lines.includes("RRULE:FREQ=WEEKLY;BYDAY=TU"));
});

test("classes with nothing left are omitted", () => {
  const counts = ({ exported, omitted }) => ({ exported, omitted });
  assert.deepEqual(counts(build(make(), { endDate: "2026-12-07" })), { exported: 0, omitted: 1 });
  assert.deepEqual(counts(build(make(), { now: new Date(2027, 1, 1) })), { exported: 0, omitted: 1 });
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `node --test tests/ical.test.js`
Expected: FAIL, cannot find `js/ical.js`.

- [ ] **Step 3: Implement `js/ical.js`**
  - Move `icalEscape`, `foldIcalLine` and `icalDateTime` out of `timetable.js`, and delete `nextCourseDate`. Keep the header lines, UIDs, `SUMMARY` and `DESCRIPTION` wording as they are.
  - `DTSTART` is the first usual date whose occurrence isn't cancelled or in a break and whose actual start (the one-week time if changed) is after `now`. Write `EXDATE` and override events only for usual dates from there to the end.
  - The override event keeps the series' `UID`, has no `RRULE`, and uses the one-week venue in `LOCATION` and `DESCRIPTION`.

- [ ] **Step 4: Wire it into `timetable.js`**

`exportCalendar` keeps the download and the "valid end date" check. When `exported` is 0, show `No upcoming classes to export.` and download nothing. When some are omitted: `Calendar exported; 1 class has no dates left to export.` (plural `2 classes have`).

- [ ] **Step 5: Run and commit**

Run: `npm test`
Expected: PASS.

```bash
git add js/ical.js js/timetable.js tests/ical.test.js
git commit -m "Calendar export follows the semester, breaks and one-week changes"
```

---

### Task 5: Week grid and the "This week" section

**Files:**
- Modify: `index.html`, `js/timetable.js`, `styles.css`

**Interfaces:**
- Consumes: `classesOn`, `weekStatus`, `semesterEnd`, `addDays` (selectors); `cancelOccurrence`, `changeOccurrence`, `restoreOccurrence` (store); `mondayOf` (ui).

- [ ] **Step 1: Draw the grid from `classesOn`** in `renderWeek`, one call per shown date, skipping entries with no course.
  - Cancelled: faded, name struck through, `Cancelled` in the meta line. Drawn beneath other cards, so a class moved into that slot is readable and tappable (Review Focus 4).
  - Changed: one-week time and venue, with a `This week only` badge.
  - Compact cards hide their meta line, so both states must still be visible there.
  - The card's `aria-label` includes the status.
  - The class and hour counts stay the usual weekly totals, from `classViews()`.

- [ ] **Step 2: Add the banner** from `weekStatus`. It replaces the empty-state message.
  - Break: `Break week`.
  - Outside: `Outside semester` and, under it, `Your semester runs 7 Sep – 13 Dec 2026. Change the dates under Semester progress.` (Review Focus 1).

- [ ] **Step 3: Add the "This week" section** to `index.html`, inside `.form-panel` between the heading and `#course-form`: `<section id="occurrence-panel" hidden>` with
  - a heading, `This week (Tue 15 Dec)`, using the occurrence's usual date
  - buttons `#occurrence-cancel`, `#occurrence-change` and `#occurrence-restore`
  - its own `<form id="occurrence-form" hidden>` with Day, Starts, Ends, Venue, a Save button and an error line. It is a separate form so Enter saves only the one-week change.

- [ ] **Step 4: Wire it.** Cards call `editCourse(usual.id, usualDate)`.
  - The main form always shows the **usual** class. The section starts from the one-week values when there are any.
  - The section is hidden when adding a class, when the form is opened from a course page (no date), and when the class no longer falls on that date.
  - Cancel hides when already cancelled; Restore shows only when cancelled or changed.
  - Day lists that week's dates. Saturday and Sunday are offered only when weekends are shown.
  - Save checks, with the main form's messages: venue filled, end after start, 08:00–20:00, and no overlap with that date's other classes (cancelled ones don't count).
  - Toasts, only when saved: `Class cancelled for this week`, `Class changed for this week`, `Usual class restored`.
  - Keep keyboard focus in the section after each action.

- [ ] **Step 5: Warn on a day change.** When the main form changes `day` on a class that has changes, `window.confirm("This also removes 2 one-week changes. Save anyway?")` (singular `1 one-week change`). Declining leaves the form open and unsaved.

- [ ] **Step 6: Check in the browser** (`weekwise` in `.claude/launch.json`), at desktop and 375px, with no console errors:
  - Cancel, then restore. Move to another day. Move a class into a cancelled slot.
  - A cancelled class shows on Today, and not on the board or in "Next class".
  - Set the semester in the past: the banner shows the dates.
  - Use a one-week venue of `<img src=x onerror=alert(1)>`: it shows as text.
  - Do the whole flow with the keyboard only.

- [ ] **Step 7: Run and commit**

Run: `npm test`
Expected: PASS.

```bash
git add index.html js/timetable.js styles.css
git commit -m "Cancel, change or restore one class for one week from the timetable"
```

---

### Task 6: Break week picker

**Files:**
- Modify: `index.html`, `js/timetable.js`, `styles.css`

**Interfaces:**
- Consumes: `setSemester` with `breaks` (store); `teachingWeeks`, `semesterProgress`, `addDays` (selectors); `mondayOf` (ui).

- [ ] **Step 1: Add the control** under the Starts and Weeks fields: a `Break weeks` label, a wrapping row of chips `1 … N`, and a `13 teaching weeks` line (singular `1 teaching week`).
  - Each chip is a `<button type="button">` with `aria-pressed`, a `title`, and an `aria-label` such as `Week 9, 2 Nov – 8 Nov, break`.
  - Break chips differ by more than colour. Touch targets are at least 36px. Up to 52 chips must not stretch the panel at 375px.

- [ ] **Step 2: Wire it.** A chip toggles its week through `setSemester`, using the dates shown (this also saves a semester that was only a default). Error `"all-breaks"` shows the toast `At least one week needs classes.` Keep focus on the same chip after the redraw. Changing Starts or Weeks omits `breaks`, so they are kept.

- [ ] **Step 3: Replace the arithmetic in `renderSemesterProgress`** with `semesterProgress`.

- [ ] **Step 4: Check in the browser:** 14 weeks with week 9 as the break shows `13 teaching weeks`; that week shows the `Break week` banner, and weeks 8 and 10 show classes; shortening to 8 weeks drops the break; reload keeps the breaks; Tab and Space work.

- [ ] **Step 5: Run and commit**

Run: `npm test`
Expected: PASS.

```bash
git add index.html js/timetable.js styles.css
git commit -m "Pick break weeks in the semester panel"
```

---

### Task 7: Docs and final check

**Files:**
- Modify: `README.md`, `CLAUDE.md`, `privacy.html`

- [ ] **Step 1: README.** Add the two features and the export change to the feature list, `js/ical.js` to the module table, version 5 with `classChanges` and `semester.breaks` to the saved-data section (including "`version` above 5"), and the checks from Tasks 5 and 6 to the testing guide.

- [ ] **Step 2: CLAUDE.md and privacy page.** `DATA_VERSION` 5 and what it added, `ical.js` among the pure modules, and `classesOn` as the only place that decides which classes happen on a date. Where `privacy.html` lists synced data, add one-week class changes and break weeks.

- [ ] **Step 3: Full pass.** `npm test`, then the Task 5 and 6 browser checks in all five themes at desktop and 375px, plus the print preview of a week with a cancelled and a changed class. Import an exported `.ics` into a calendar app if one is available; otherwise report that as not checked. Live two-device sync needs the user's account, so report it as not checked too.

- [ ] **Step 4: Commit**

```bash
git add README.md CLAUDE.md privacy.html
git commit -m "Document one-week class changes and break weeks"
```
