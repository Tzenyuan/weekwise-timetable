# Grades and GPA Tracker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A student can enter marks per course, see this semester's GPA and their CGPA on their own grading scale, learn what they need for a target, and save a finished semester permanently.

**Architecture:** All arithmetic lives in a new pure module, `js/gradecalc.js`, which reads plain data and imports nothing from the app. Marks, course grades, past semesters and past courses are new synced item types in `store.js`; the scale and GPA plan are synced settings beside `semester`. Screens only render what `gradecalc.js` returns.

**Tech Stack:** Native ES modules, Node's built-in test runner. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-20-grades-and-gpa-design.md` (read it with this plan; its tables and copy are not all repeated here)

## Global Constraints

- No build step, no npm dependencies, no chart library. Rules are pure and tested; screens only render and take input.
- `DATA_VERSION` becomes **6**. Storage key names stay the same. Only `store.js` writes them.
- User text reaches the DOM only through `textContent`, `value` or `setAttribute`.
- Marks are never rounded up to reach a grade. GPAs are rounded to 2 decimals for display only. "Needed" numbers are rounded **up**.
- No GPA or letter is shown until the student has saved a scale (`data.gradeScale !== null`).
- Grades appear only in the Grades tab and on course pages: not on Today, the timetable, Study hub or the profile.
- Works at 375px, in all five themes (Mint, Lemon, Shu, Sumi, Yoru), with mouse, touch and keyboard.
- Exact copy: `Save my scale`, `This is an example. Change it to match your university.`, `Pass`, `Fail (not counted)`, `Withdrawn`, `Set by you`, `Projected`, `Don't count in GPA`, `Finish semester`, `Don't record`, `Remove from my courses`, `Undo`.
- Work on the branch `grades-gpa`. Run `npm test` before each commit (baseline: 235 passing).

## Review Focus

1. **Text typed into a number box.** A browser reports `""` for "abc", which would save as "not marked yet". Forms must check `input.validity.badInput` and show an error (Tasks 5, 6, 8, 9).
2. **A redraw while typing.** The course page redraws every minute, and any synced change redraws it too. Half-typed marks, scale rows or a finish review must survive (Tasks 5, 6, 8, 9).
3. **The maximum GPA is lowered below a saved starting CGPA.** Changing only the target must still save, not fail because of the old starting line (Task 2).
4. **A grade letter that is no longer on the scale** reaches the finish review or a past course form. It must count as missing in the review, and must stay selected and unchanged in the past form (Tasks 1, 8).
5. **Finishing with a kept course, then Undo after adding a new mark to it.** Both the old and the new marks must be there (Task 3).

## File Structure

| File | Responsibility |
|---|---|
| `js/gradecalc.js` (new) | Scale checks, marks, course status, GPA, targets, wording of results |
| `js/store.js` | Version 6 shape, validation, operations |
| `js/sync.js`, `js/account.js`, `js/cloud.js` | New types and settings |
| `js/marks.js` (new) | Marks card on the course page |
| `js/grades.js` (new) | Grades tab shell and Overview |
| `js/gradesettings.js` (new) | Settings section |
| `js/pastgrades.js` (new) | Past semesters section and chart |
| `js/finishsemester.js` (new) | Finish semester review and Undo |

The spec puts the whole tab in `grades.js`. It is split into four files here because one file would be around 800 lines, larger than any in the repo.

---

### Task 1: The calculations

**Files:**
- Create: `js/gradecalc.js`
- Test: `tests/gradecalc.test.js`

**Interfaces:**
- Consumes: plain data in the version 6 shape from the spec. No imports from other app modules, so `store.js` can import this one.
- Produces:
  - `EXAMPLE_SCALE: { maxGpa: 4, rows: [{ letter, min, points }] }`, the ten rows in the spec, highest first.
  - `RESULT_KINDS = { pass: "Pass", fail: "Fail (not counted)", withdrawn: "Withdrawn" }`
  - `scaleErrors(raw): { row: number | null, error: string }[]`. `row` is an index, or null for the whole table. Errors: `"max-gpa"`, `"row-count"`, `"letter-required"`, `"letter-too-long"`, `"letter-taken"`, `"letter-reserved"`, `"min-range"`, `"min-taken"`, `"no-zero-row"`, `"points-range"`. Empty array means valid. Numbers must already be numbers.
  - `scaleWarnings(data, scale): { mixesScales: boolean, pointsOrder: boolean, lettersInUse: string[] }`. `lettersInUse` holds course names.
  - `letterFor(mark, scale): row | null`
  - `courseMarks(assessments): { soFar: number | null, earned, weightTotal, weightScored, remaining: assessment[], complete: boolean, over: boolean }`
  - `courseStatus(data, course): { marks, kind: "letter" | "pass" | "fail" | "withdrawn" | null, letter, points, setByHand: boolean, counts: boolean, settled: boolean, leftOut: null | "no-credits" | "off-scale" | "no-marks" }`
  - `courseNeed(data, course): { state, letter, need, remainingWeight, only, best, bestLetter, weightTotal }`. States: `"none"`, `"weights"`, `"need"`, `"secured"`, `"out-of-reach"`, `"reached"`, `"not-reached"`. `only` is the name of the single assessment left, or null.
  - `pastSummary(data): { before: { gpa, credits } | null, listedCredits, credits, cgpa: number | null, semesters: [{ semester, courses, gpa, credits, cgpa }] }`, semesters by `position` then `id`, courses by `createdAt` then `id`.
  - `termSummary(data): { gpa: number | null, credits, projected: boolean, projectedCgpa: number | null, courses: [{ course, status }], leftOut: [{ course, reason }] }`
  - `gpaNeed(data): { state: "none" | "no-credits" | "need" | "secured" | "out-of-reach", target, need, best }`
  - `finishRows(data): [{ courseId, name, credits, kind, letter, basis: "final" | "unfinished" | "missing" }]`
  - `formatMark(n)` (**cut**, not rounded, to at most 1 decimal, no trailing `.0`, so 79.96 never shows as 80 beside an A-), `formatGpa(n | null)` (2 decimals, `"—"` for null)
  - `courseNeedText(need): string`, `gpaNeedText(need): string`, `""` for state `"none"`.

- [ ] **Step 1: Write the failing tests** in `tests/gradecalc.test.js`

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EXAMPLE_SCALE, scaleErrors, scaleWarnings, letterFor, courseMarks, courseStatus, courseNeed, pastSummary,
  termSummary, gpaNeed, finishRows, formatMark, formatGpa, courseNeedText, gpaNeedText,
} from "../js/gradecalc.js";

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} is not ${expected}`);
const mark = (weight, score, extra = {}) => ({ id: `a${weight}-${score}`, courseId: "c1", name: "Work", weight, score, outOf: 100, examId: null, ...extra });
const course = (id, credits) => ({ id, name: id.toUpperCase(), credits });
const base = (extra = {}) => ({
  courses: [], assessments: [], courseGrades: [], pastSemesters: [], pastCourses: [],
  gradeScale: EXAMPLE_SCALE, gpaPlan: null, ...extra,
});
const grade = (courseId, final, target = null) => ({ id: `g-${courseId}`, courseId, final, target });
const letter = (value) => ({ kind: "letter", letter: value });

test("the example scale is valid, and each rule has its own error", () => {
  assert.deepEqual(scaleErrors(EXAMPLE_SCALE), []);
  const with0 = (row) => ({ maxGpa: 4, rows: [{ letter: "F", min: 0, points: 0 }, row] });
  const cases = [
    [{ letter: "", min: 50, points: 1 }, "letter-required"], [{ letter: "ABCDEFGHI", min: 50, points: 1 }, "letter-too-long"],
    [{ letter: "f", min: 50, points: 1 }, "letter-taken"], [{ letter: "withdrawn", min: 50, points: 1 }, "letter-reserved"],
    [{ letter: "A", min: 101, points: 1 }, "min-range"], [{ letter: "A", min: 0, points: 1 }, "min-taken"],
    [{ letter: "A", min: 50, points: 4.1 }, "points-range"], [{ letter: "A", min: 50, points: NaN }, "points-range"],
  ];
  for (const [row, error] of cases) assert.deepEqual(scaleErrors(with0(row)), [{ row: 1, error }]);
  assert.deepEqual(scaleErrors({ maxGpa: 4, rows: [{ letter: "A", min: 80, points: 4 }, { letter: "B", min: 50, points: 3 }] }), [{ row: null, error: "no-zero-row" }]);
  assert.deepEqual(scaleErrors({ maxGpa: 4, rows: [{ letter: "F", min: 0, points: 0 }] }), [{ row: null, error: "row-count" }]);
  for (const maxGpa of [0, 101, NaN]) assert.ok(scaleErrors({ ...EXAMPLE_SCALE, maxGpa }).some((e) => e.error === "max-gpa"));
});

test("scaleWarnings: mixed scales, points out of order, letters in use", () => {
  const data = base({ courses: [course("c1", 3)], courseGrades: [grade("c1", letter("A+"))], gpaPlan: { startGpa: 3, startCredits: 10, targetCgpa: null } });
  assert.deepEqual(scaleWarnings(data, EXAMPLE_SCALE), { mixesScales: false, pointsOrder: false, lettersInUse: [] });
  const rows = [{ letter: "A", min: 80, points: 2 }, { letter: "F", min: 0, points: 3 }];
  assert.deepEqual(scaleWarnings(data, { maxGpa: 5, rows }), { mixesScales: true, pointsOrder: true, lettersInUse: ["C1"] });
  assert.deepEqual(scaleWarnings(base({ gradeScale: null }), EXAMPLE_SCALE), { mixesScales: false, pointsOrder: false, lettersInUse: [] });
});

test("letterFor never rounds up, but forgives floating point", () => {
  assert.equal(letterFor(79.6, EXAMPLE_SCALE).letter, "A-");
  assert.equal(letterFor(79.99999999999, EXAMPLE_SCALE).letter, "A");
  assert.equal(letterFor(110, EXAMPLE_SCALE).letter, "A+");
  assert.equal(letterFor(0, EXAMPLE_SCALE).letter, "F");
  assert.equal(letterFor(80, null), null);
});

test("courseMarks: so far counts only scored work", () => {
  const half = courseMarks([mark(40, 80), mark(60, null)]);
  near(half.soFar, 80); near(half.earned, 32);
  assert.deepEqual([half.weightTotal, half.weightScored, half.remaining.length, half.complete, half.over], [100, 40, 1, false, false]);
  near(courseMarks([mark(10, 15, { outOf: 20 }), mark(30, 68)]).soFar, 69.75);
  near(courseMarks([mark(10, 22, { outOf: 20 })]).soFar, 110);
  assert.equal(courseMarks([mark(10, null)]).soFar, null);
  assert.equal(courseMarks([]).soFar, null);
  near(courseMarks([mark(50, 0), mark(50, 60)]).soFar, 30); // a zero is a score
});

test("courseMarks: weights of 99.99 are complete; 90 and 120 are not", () => {
  const three = (w) => [1, 2, 3].map((i) => mark(w, 80, { id: `a${i}` }));
  assert.equal(courseMarks(three(33.33)).complete, true);
  assert.equal(courseMarks(three(30)).complete, false);
  assert.deepEqual([courseMarks(three(40)).complete, courseMarks(three(40)).over], [false, true]);
});

test("courseStatus follows the spec's table, first match wins", () => {
  const status = (credits, final, marks = []) => {
    const c = course("c1", credits);
    const s = courseStatus(base({ courses: [c], assessments: marks, courseGrades: final ? [grade("c1", final)] : [] }), c);
    return [s.letter, s.counts, s.settled, s.leftOut];
  };
  assert.deepEqual(status(null, { kind: "pass", letter: null }), [null, false, true, null]);
  assert.deepEqual(status(0, letter("A")), ["A", false, true, null]);
  assert.deepEqual(status(null, letter("A")), ["A", false, false, "no-credits"]);
  assert.deepEqual(status(3, letter("Z")), ["Z", false, false, "off-scale"]);
  assert.deepEqual(status(3, letter("B"), [mark(100, 95)]), ["B", true, true, null]);
  assert.deepEqual(status(3, null, [mark(100, null)]), [null, false, false, "no-marks"]);
  assert.deepEqual(status(3, null, [mark(100, 81)]), ["A", true, true, null]);
  assert.deepEqual(status(3, null, [mark(40, 81)]), ["A", true, false, null]);
  assert.deepEqual(status(3, null, [mark(60, 81), mark(61, 81)]), ["A", true, false, null]);
});

test("courseNeed and its wording", () => {
  const need = (target, marks, final = null) => {
    const c = course("c1", 3);
    return courseNeed(base({ courses: [c], assessments: marks, courseGrades: [grade("c1", final, target)] }), c);
  };
  const started = [mark(40, 80), mark(30, null, { id: "x", name: "Essay" }), mark(30, null, { id: "y", name: "Final exam" })];
  assert.equal(courseNeedText(need("A", started)), "For an A, average 80% on the remaining 60%.");
  assert.equal(need("A-", started).need, 71.7); // 71.666… rounded up
  assert.equal(need("B", started).need, 55); // exact stays exact
  assert.equal(courseNeedText(need("A", [mark(40, 80), mark(60, null, { name: "Final exam" })])), "For an A, you need 80% on Final exam.");
  assert.equal(courseNeedText(need("C", [mark(60, 90), mark(40, null)])), "Already secured.");
  assert.equal(courseNeedText(need("A", [mark(40, 45), mark(60, null)])), "Out of reach. The most you can get is 78% (A-).");
  assert.equal(courseNeedText(need("A", [mark(100, 82)])), "Reached.");
  assert.equal(courseNeedText(need("A", [mark(100, 79.6)])), "Not reached.");
  assert.equal(courseNeedText(need("A", [mark(40, 80)])), "Weights add up to 40%. Add the rest of the course to see what you need.");
  assert.equal(courseNeedText(need("A", [mark(60, 80), mark(60, null)])), "Weights add up to 120%. Fix them to see what you need.");
  for (const n of [need(null, started), need("Z", started), need("A", started, letter("B"))]) assert.equal(courseNeedText(n), "");
});

const past = base({
  gpaPlan: { startGpa: 3.42, startCredits: 45, targetCgpa: null },
  pastSemesters: [{ id: "s2", name: "Two", position: 2 }, { id: "s1", name: "One", position: 1 }],
  pastCourses: [
    { id: "p1", semesterId: "s1", credits: 4, kind: "letter", letter: "A", points: 4, excluded: false },
    { id: "p2", semesterId: "s1", credits: 3, kind: "letter", letter: "B", points: 3, excluded: false },
    { id: "p3", semesterId: "s1", credits: 3, kind: "letter", letter: "F", points: 0, excluded: true },
    { id: "p4", semesterId: "s2", credits: 2, kind: "pass", letter: null, points: null, excluded: false },
  ],
});

test("pastSummary: starting line, excluded retakes and passes", () => {
  const s = pastSummary(past);
  assert.deepEqual(s.semesters.map((x) => x.semester.id), ["s1", "s2"]);
  assert.deepEqual([s.before.credits, s.listedCredits, s.credits], [45, 7, 52]);
  near(s.semesters[0].gpa, 25 / 7); near(s.semesters[0].cgpa, 178.9 / 52); near(s.cgpa, 178.9 / 52);
  assert.deepEqual([s.semesters[1].gpa, s.semesters[1].credits], [null, 0]);
  assert.deepEqual([pastSummary(base()).cgpa, pastSummary(base()).credits, pastSummary(base()).before], [null, 0, null]);
});

test("termSummary: projected until settled, and names what is left out", () => {
  const courses = [course("c1", 4), course("c2", 3), course("c3", null), course("c4", 3), course("c5", 0)];
  const data = base({ ...past, courses, courseGrades: [grade("c1", letter("A"))], assessments: [mark(40, 66, { courseId: "c2" })] });
  const s = termSummary(data);
  near(s.gpa, 25 / 7); near(s.projectedCgpa, (178.9 + 25) / 59);
  assert.equal(s.projected, true);
  assert.deepEqual(s.leftOut.map((x) => [x.course.id, x.reason]), [["c3", "no-credits"], ["c4", "no-marks"]]);
  const settled = termSummary(base({ courses: [courses[0], courses[4]], courseGrades: [grade("c1", letter("A"))] }));
  assert.deepEqual([settled.gpa, settled.projected], [4, false]);
  const unset = termSummary({ ...data, gradeScale: null });
  assert.deepEqual([unset.gpa, unset.projectedCgpa, unset.leftOut], [null, null, []]);
});

test("gpaNeed and its wording", () => {
  const need = (targetCgpa, plan = { startGpa: 3.42, startCredits: 45 }, courses = [course("c1", 18), course("c2", 12), course("c3", null)], extra = {}) =>
    gpaNeed(base({ courses, gpaPlan: { ...plan, targetCgpa }, ...extra }));
  assert.equal(need(3.5).need, 3.62);
  assert.equal(gpaNeedText(need(3.5)), "3.62 this semester gets you to 3.50.");
  near(need(3.9).best, 273.9 / 75);
  assert.equal(gpaNeedText(need(3.9)), "3.90 can't be reached this semester. The best possible CGPA is 3.65.");
  assert.equal(gpaNeedText(need(1)), "Already secured.");
  assert.equal(need(3, { startGpa: null, startCredits: null }).need, 3);
  assert.equal(gpaNeedText(need(3.5, undefined, [course("c3", null)])), "Add credits to your courses to see what you need.");
  assert.equal(need(3.5, undefined, undefined, { courseGrades: [grade("c2", { kind: "pass", letter: null })] }).state, "need");
  assert.equal(need(null).state, "none");
});

test("finishRows: final, unfinished and missing; an off-scale letter is missing", () => {
  const courses = ["c1", "c2", "c3", "c4"].map((id) => course(id, 3));
  const rows = finishRows(base({ courses,
    courseGrades: [grade("c1", { kind: "pass", letter: null }), grade("c4", letter("Z"))],
    assessments: [mark(40, 66, { courseId: "c2" })] }));
  assert.deepEqual(rows.map((r) => [r.kind, r.letter, r.basis]), [["pass", null, "final"], ["letter", "B", "unfinished"], [null, null, "missing"], [null, null, "missing"]]);
});

test("formatMark and formatGpa", () => {
  assert.deepEqual([80, 79.96, 33.333, 79.99999999999].map(formatMark), ["80", "79.9", "33.3", "80"]);
  assert.deepEqual([3.5, 3.4404, null].map(formatGpa), ["3.50", "3.44", "—"]);
});
```

- [ ] **Step 2: Run and see it fail**

Run: `node --test tests/gradecalc.test.js`
Expected: FAIL, cannot find module `../js/gradecalc.js`.

- [ ] **Step 3: Implement `js/gradecalc.js`** with the exports above. Decisions the tests don't show:
  - Compare marks, points and targets with a 1e-9 allowance. Round needed numbers up with `Math.ceil((n - 1e-9) * 10 ** d) / 10 ** d`. Comparisons with 100% and the top grade points use the unrounded value.
  - When weights are complete but not exactly 100 (99.99), scale earned and remaining by `100 / weightTotal` before working out what is needed.
  - "No scale" in `courseStatus`: `marks` is filled in, and everything else is null or false.
  - Text always says "an" before a letter starting with A, E, F, H, I, L, M, N, O, R, S or X, otherwise "a".
  - A `best` CGPA is cut, not rounded, to 2 decimals in the text, so it never promises more than is possible.
  - Guard every division by zero credits or weight.

- [ ] **Step 4: Run and see it pass**

Run: `node --test tests/gradecalc.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add js/gradecalc.js tests/gradecalc.test.js
git commit -m "Grade calculations: scale, marks, GPA and targets"
```

---

### Task 2: Data version 6 and the store operations

**Files:**
- Modify: `js/store.js`
- Test: `tests/store.test.js`

**Interfaces:**
- Consumes: `scaleErrors` from `js/gradecalc.js`.
- Produces:
  - `DATA_VERSION = 6`. `SYNC_TYPES` gains, at the end, `"assessments", "courseGrades", "pastSemesters", "pastCourses"`.
  - `SETTINGS = ["semester", "gradeScale", "gpaPlan"]` (exported), each synced under `settings/<name>`. `emptyData()` gains the four empty lists, `gradeScale: null` and `gpaPlan: null`.
  - `courseGradeId(courseId): string` → `` `g-${courseId}` ``
  - Operations, each returning `{ ok: true, ... }` or `{ ok: false, error }`. Those that create something take `{ id, now }` last, like `addCourse`:
    - `addAssessment(data, courseId, { name, weight, score, outOf, examId }, opts)` → `assessment`; `updateAssessment(data, id, fields)`; `removeAssessment(data, id)`. Errors: `"not-found"`, `"name-required"`, `"name-too-long"` (60), `"invalid-weight"`, `"invalid-score"`, `"invalid-out-of"`, `"weights-over-100"`.
    - `setCourseGrade(data, courseId, final | null)`, `setCourseTarget(data, courseId, letter | null)`. Errors: `"not-found"`, `"invalid-grade"`.
    - `setGradeScale(data, { maxGpa, rows })`. Error: `"invalid-scale"`, with `errors` from `scaleErrors`.
    - `setGpaPlan(data, patch)`, where `patch` holds `startGpa` and `startCredits` together, or `targetCgpa`, or all three. Errors: `"no-scale"`, `"invalid-start-gpa"`, `"invalid-start-credits"`, `"start-incomplete"`, `"invalid-target"`.
    - `addPastSemester(data, name, opts)` → `semester`; `renamePastSemester(data, id, name)`; `movePastSemester(data, id, -1 | 1)`; `deletePastSemester(data, id)`. Semester name: 1–60 characters. Errors: `"name-required"`, `"name-too-long"`, `"not-found"`, `"at-end"`.
    - `addPastCourse(data, semesterId, { name, code, credits, kind, letter, points, excluded }, opts)` → `course`; `updatePastCourse(data, id, fields)`; `deletePastCourse(data, id)`. Course name: 1–120. Errors as above plus `"invalid-credits"`, `"invalid-grade"`, `"invalid-points"`.
  - `deleteCourse` returns `{ removedClasses, removedMarks }`.

- [ ] **Step 1: Write the failing tests** at the end of `tests/store.test.js` (add the new imports, and `EXAMPLE_SCALE` from `../js/gradecalc.js`)

```js
// ---- Version 6: grades ----
const graded = (extra = {}) => normalizeData({
  version: 6, gradeScale: EXAMPLE_SCALE,
  courses: [{ id: "c1", name: "Maths", credits: 4 }, { id: "c2", name: "Physics", credits: 3 }],
  exams: [{ id: "e1", name: "Midterm", date: "2026-12-20", courseId: "c1" }],
  assessments: [{ id: "a1", courseId: "c1", name: "Midterm", weight: 40, score: 80, outOf: 100, examId: "e1" }],
  ...extra,
});
const no = (error) => ({ ok: false, error });

test("version 5 data loads as version 6, is saved, and no edit time changes", () => {
  const v5 = { version: 5, courses: [{ id: "c1", name: "Maths", credits: 4, updatedAt: T(3) }], semester: { start: "2026-09-07", weeks: 14, breaks: [9], updatedAt: T(4) } };
  const storage = fakeStorage({ [DATA_KEY]: JSON.stringify(v5) });
  createStore({ storage, now: at(T(17)) });
  const saved = JSON.parse(storage.getItem(DATA_KEY));
  assert.equal(saved.version, 6);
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
```

- [ ] **Step 2: Run and see them fail**

Run: `node --test tests/store.test.js`
Expected: FAIL, missing export `addAssessment`.

- [ ] **Step 3: Implement in `js/store.js`**
  - Read the new lists in `normalizeData` **after** the tombstone filter, as `classChanges` is, checking against courses, exams and semesters that are still there. Apply the same tombstone rule to them. Keep the first item when an id repeats.
  - `normalizeData` filling in defaults is the 5 → 6 migration. `migrateToV4` already ends with the current version. Update its comment.
  - Numbers from forms are strings: convert with the existing `optionalNumber`. Only `score` may be empty; an empty `outOf` means 100; an empty scale `min` or `points` is an error, not 0.
  - Weights over 100: refuse only when the new total is above 100.05 **and** above the old total.
  - Points on past records: 0 to 100. Letters: 1–8 characters, not checked against the scale. An `excluded` that isn't `true` is `false`.
  - `movePastSemester` renumbers all positions 1…n and swaps two, so duplicates left by sync are repaired.
  - In `stampChanges` and `changeTime`, replace the `settings/semester` special case with a loop over `SETTINGS`.

- [ ] **Step 4: Fix existing expectations.** `deleteCourse` assertions gain `removedMarks: 0`. Nothing else should need changing; the semester tests must pass untouched.

- [ ] **Step 5: Run and commit**

Run: `npm test`
Expected: PASS. (Semester handling in `sync.js` still works, because it has its own key until Task 4.)

```bash
git add js/store.js tests/store.test.js
git commit -m "Data version 6: marks, course grades, past semesters, scale and GPA plan"
```

---

### Task 3: Finish semester and Undo, in the store

**Files:**
- Modify: `js/store.js`
- Test: `tests/store.test.js`

**Interfaces:**
- Consumes: Task 2's operations and shapes.
- Produces:
  - `finishSemester(data, { name, courses }, { newId, now })`, with `courses: [{ courseId, record, credits, kind, letter, remove }]`. Returns `{ ok: true, undo }`, or `{ ok: false, error, courseId? }` with data unchanged. Errors: `"no-scale"`, `"name-required"`, `"name-too-long"`, `"nothing-recorded"`, `"invalid-credits"`, `"invalid-grade"`, `"not-found"`.
  - `undoFinishSemester(data, undo)`: `{ ok: true }` or `{ ok: false, error: "name-taken" }` with data unchanged.

- [ ] **Step 1: Write the failing tests**

```js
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

test("undo refuses when a removed course's name is in use again", () => {
  const d = finishing();
  const { undo } = finish(d);
  addCourse(d, { name: "maths" }, { id: "c9" });
  const now = structuredClone(d);
  assert.deepEqual(undoFinishSemester(d, undo), no("name-taken"));
  assert.deepEqual(d, now);
});
```

- [ ] **Step 2: Run and see them fail**

Run: `node --test tests/store.test.js`
Expected: FAIL, missing export `finishSemester`.

- [ ] **Step 3: Implement both.** Validate everything before changing anything. `newId` prefixes: `s` for the semester, `p` for past courses. Points come from the current scale's row. `now` is a function returning a `Date`, as `store.update` passes it. The undo record holds copies of the removed `courses`, `classes`, `classChanges`, `assessments` and `courseGrades`, the new semester's id, `lastFocusCourseId`, and `links: [{ type, id, courseId }]` for items that lost their course. Undo adds an item only when its id isn't there now.

- [ ] **Step 4: Run and commit**

Run: `npm test`
Expected: PASS.

```bash
git add js/store.js tests/store.test.js
git commit -m "Finish a semester into a permanent record, with undo"
```

---

### Task 4: Sync, account and cloud

**Files:**
- Modify: `js/sync.js`, `js/account.js`, `js/cloud.js`
- Test: `tests/sync.test.js`, `tests/account.test.js`

**Interfaces:**
- Consumes: `SETTINGS`, `courseGradeId`, `SYNC_TYPES` from `store.js`.
- Produces: no new exports except `dropStrays(data, nowIso)`, which replaces `dropStrayChanges` and covers all four child types.

- [ ] **Step 1: Write the failing tests** in `tests/sync.test.js` (import `EXAMPLE_SCALE`)

```js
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
```

In `tests/account.test.js`, inside the `hasAnyData` test:

```js
for (const list of ["assessments", "courseGrades", "pastSemesters", "pastCourses"]) assert.equal(hasAnyData({ [list]: [{}] }), true, list);
assert.equal(hasAnyData({ gradeScale: { maxGpa: 4, rows: [] } }), true);
assert.equal(hasAnyData({ gradeScale: null, gpaPlan: null }), false);
```

- [ ] **Step 2: Run and see them fail**

Run: `node --test tests/sync.test.js tests/account.test.js`
Expected: FAIL in the new tests only.

- [ ] **Step 3: Implement**
  - In `sync.js`, replace `SEMESTER_KEY` checks with "is this a `settings/` key whose name is in `SETTINGS`". A setting's document is its fields without `updatedAt`, plus `editedAt`. An unknown settings name is ignored.
  - Keep two rules for the semester only: missing `breaks` means `[]`, and the "stored as version 4" equal-time case in `mergeRemote`.
  - `ID_PREFIX`: `assessments: "a", courseGrades: "g", pastSemesters: "s", pastCourses: "p"`.
  - A fold that re-ids a grade stamps it `nowIso`.
  - In `cloud.js`, `dataVersion: 6`.

- [ ] **Step 4: Run and commit**

Run: `npm test`
Expected: PASS, with every existing sync test unchanged.

```bash
git add js/sync.js js/account.js js/cloud.js tests/sync.test.js tests/account.test.js
git commit -m "Sync grades, the grading scale and the GPA plan"
```

---

### Task 5: The Grades tab and Settings

**Files:**
- Create: `js/grades.js`, `js/gradesettings.js`
- Modify: `index.html`, `js/main.js`, `styles.css`

**Interfaces:**
- Consumes: `EXAMPLE_SCALE`, `scaleWarnings`, `setGradeScale`.
- Produces:
  - `grades.js`: `init(context)`, `showGrades(section: "overview" | "past" | "settings")`. It renders only the section on screen.
  - `gradesettings.js`: `initGradeSettings(context)`, `renderGradeSettings(data)`. Tasks 8 and 9 follow the same pattern.
  - `showToast(message, { actionLabel, onAction, duration })`; `duration` in ms is new and optional.
  - Elements: `#grades-page`, `#grades-tab`, `#grades-overview`, `#grades-past`, `#grades-settings`.

- [ ] **Step 1: Add the tab and routes.** Put the Grades button between Courses and Study hub. Routes `#grades`, `#grades/past` and `#grades/settings`; an unknown `#grades/…` opens Overview. The three sections switch with a row of links (`<a href="#grades/past">`, `aria-current="page"` on the open one), so Back works. `showPage` must keep the section in the address, as it does for a course id. In the existing `max-width: 760px` block, `.app-tabs` becomes a grid of three columns and two rows.

- [ ] **Step 2: Build Settings** as the spec describes.
  - The form edits a **draft** held in the module. A redraw from sync, another tab or the minute timer must not touch a draft with unsaved changes. The draft resets from the data on a successful save, on a `"switch"` notice, or when nothing has been changed yet.
  - Each row's error shows beside that row with `role="alert"`; whole-table errors show above Save. Text in a number box (`validity.badInput`) counts as that field's error.
  - Error wording, by code: `max-gpa` "Maximum GPA must be above 0, up to 100." · `row-count` "Use 2 to 20 grades." · `letter-required` "Enter a letter." · `letter-too-long` "Use up to 8 characters." · `letter-taken` "This letter is already in the table." · `letter-reserved` "Pass, Fail and Withdrawn are built in." · `min-range` "Enter a mark from 0 to 100." · `min-taken` "Another grade starts at this mark." · `no-zero-row` "One grade must start at 0%." · `points-range` "Points must be from 0 to your maximum GPA."
  - Warnings from `scaleWarnings` are joined into one `window.confirm` before saving. Mixed scales uses the spec's sentence.
  - After **+ Add grade**, focus goes to the new letter box. After removing a row, it goes to the next row's Remove button, or to Add.
  - Toast after saving: "Grading scale saved".

- [ ] **Step 3: Overview placeholder.** With no scale: "Set your grading scale to see your GPA." and a link to Settings. With a scale: the heading only, until Task 7.

- [ ] **Step 4: Check in the browser** (`preview_start` with `weekwise`), at desktop width and 375px:
  1. All six tabs are readable and tappable at 375px, with no sideways scrolling.
  2. Each address opens its section after a reload, and Back moves between them.
  3. Save the example, reload, and it is still there. Delete the 0% row: saving is refused with the right message.
  4. Type a letter without saving, then change data in a second tab: the typed letter is still there.
  5. Put `abc` in a points box: an error shows, not 0.
  6. Name a letter `<img>`: it shows as text.
  7. The console has no errors.

- [ ] **Step 5: Commit**

Run: `npm test` (expected: PASS), then:

```bash
git add js/grades.js js/gradesettings.js js/main.js index.html styles.css
git commit -m "Grades tab with a grading scale the student sets"
```

---

### Task 6: Marks on the course page

**Files:**
- Create: `js/marks.js`
- Modify: `index.html`, `js/courses.js`, `js/selectors.js`, `styles.css`
- Test: `tests/selectors.test.js`

**Interfaces:**
- Consumes: `courseStatus`, `courseNeed`, `courseNeedText`, `formatMark`, `RESULT_KINDS`; the assessment, grade and target operations.
- Produces:
  - `marks.js`: `initMarks(context)`, `renderMarks(data, course)`, called from `renderDetail`. Element: `<section class="dash-box dash-marks" id="dash-marks">`, spanning both columns of the course page, after Coming up.
  - `deleteCourseMessage(name, classCount, markCount = 0)`.

- [ ] **Step 1: Write the failing test**, inside the existing `deleteCourseMessage` test:

```js
assert.equal(deleteCourseMessage("Calc", 2, 3), `Delete "Calc"? Its 2 classes and 3 marks will be removed. ${tail}`);
assert.equal(deleteCourseMessage("Calc", 1, 1), `Delete "Calc"? Its 1 class and 1 mark will be removed. ${tail}`);
```

Run: `node --test tests/selectors.test.js`. Expected: FAIL. Implement it, pass the course's mark count from `courses.js`, and run again. Expected: PASS.

- [ ] **Step 2: Build the card.**
  - List: one button row per assessment, oldest first: name, linked exam date if any, `15 / 20 · 75%` or "Not marked yet", weight, and a "bonus" tag above full marks. Tapping a row opens it in the form.
  - Form: name, weight, score ("leave empty until it's marked"), "out of" (empty means 100), and an exam select listing this course's exams not linked to another assessment. Picking an exam fills in the name if it is empty. Buttons: Save, Cancel and, when editing, Delete (asks first).
  - The form is static markup that `renderMarks` never rebuilds. It closes only when its course or assessment is gone, or another course opens. The exam select's options refresh without losing the choice.
  - Summary: `80% · A so far · 40% of the course marked`. Drop "so far" when the course is settled. Without a scale, drop the letter and link to Settings.
  - Notes: under 100% "Weights add up to 80%."; over 100% "Weights add up to 120%. Fix them to see your final grade."
  - Two selects, shown once a scale is saved: **Final grade** ("From marks", the letters, then the three results; "Set by you" beside it when set) and **Target grade** ("No target" and the letters), with `courseNeedText` below. A stored letter that is off the scale is listed as `Z (not on your scale)`.
  - Error wording: `invalid-weight` "Weight must be above 0, up to 100." · `invalid-score` "Score must be 0 or more." · `invalid-out-of` "Out of must be above 0." · `weights-over-100` "That takes the weights over 100%."

- [ ] **Step 3: Check in the browser**, at desktop width and 375px:
  1. Add 40% scored 80 and 60% not marked, with target A: the card says `80% · A so far` and "you need 80% on …".
  2. Add from an exam, then delete the exam in Study hub: the mark stays.
  3. Leave a half-filled form open for over a minute, and change data in another tab: nothing typed is lost.
  4. `abc` as a score shows an error and isn't saved as "Not marked yet".
  5. Name an assessment `<img src=x onerror=alert(1)>`: it shows as text in the list, the target line and the delete prompt.
  6. The whole card works by keyboard, with focus returning to a sensible place after Save, Cancel and Delete.

- [ ] **Step 4: Commit**

Run: `npm test` (expected: PASS), then:

```bash
git add js/marks.js js/courses.js js/selectors.js index.html styles.css tests/selectors.test.js
git commit -m "Marks card on the course page with targets"
```

---

### Task 7: Overview

**Files:**
- Modify: `js/grades.js`, `index.html`, `styles.css`

**Interfaces:**
- Consumes: `termSummary`, `pastSummary`, `gpaNeed`, `gpaNeedText`, `courseNeed`, `courseNeedText`, `formatGpa`, `formatMark`, `setGpaPlan`.
- Produces: an empty, hidden `#finish-panel` and a `#finish-button` in the Overview, used by Task 9.

- [ ] **Step 1: Build Overview** as in the spec.
  - Three figures: **CGPA** ("52 credits counted"), **This semester** (with a **Projected** tag while projected) and **Projected CGPA**. Each is shown as `3.44 / 4.00`, with `—` when there is none.
  - Target CGPA: a number box that saves on change, with `gpaNeedText` below. Emptying it clears the target. The box isn't overwritten while focused. Error: "Enter a target above 0, up to your maximum GPA."
  - Course rows link to `#courses/<id>` and show credits, mark, letter or result, and the target line.
  - Left out, under "Not counted yet": "no credits set", "no marks yet", "its grade is no longer on your scale".
  - No courses: "Add a course to start tracking grades." with a link to Courses.
  - `#finish-button` is disabled when there are no courses.

- [ ] **Step 2: Check in the browser**, at desktop width and 375px: one course with a set grade, one with some marks, one without credits and one with 0 credits. The GPA matches a hand calculation, the tag says Projected, only the course without credits (and any without marks) is listed as left out, and a target above the maximum shows the error. Today, the timetable, Study hub and the profile show no grades.

- [ ] **Step 3: Commit**

```bash
git add js/grades.js index.html styles.css
git commit -m "Grades overview: CGPA, semester GPA, target and what's left out"
```

---

### Task 8: Past semesters and the chart

**Files:**
- Create: `js/pastgrades.js`
- Modify: `js/grades.js`, `js/gradecalc.js`, `index.html`, `styles.css`
- Test: `tests/gradecalc.test.js`

**Interfaces:**
- Consumes: `pastSummary`, `setGpaPlan`, and the past semester and course operations.
- Produces:
  - `pastgrades.js`: `initPastGrades(context)`, `renderPastGrades(data)`.
  - `gradecalc.js`: `gpaChart(data, { width, height }): { max, bars: [{ name, gpa, x, y, width, height } | null], line: [{ x, y }] } | null`. Null below two semesters. `max` is the larger of the maximum GPA and the highest value drawn. A semester with no counted credits is a null bar. Line points exist from the first semester that has a CGPA.

- [ ] **Step 1: Write the failing test** (add `gpaChart` to the imports)

```js
test("gpaChart: needs two semesters, skips empty bars, and fits higher old points", () => {
  assert.equal(gpaChart({ ...past, pastSemesters: past.pastSemesters.slice(0, 1) }, { width: 200, height: 100 }), null);
  const chart = gpaChart(past, { width: 200, height: 100 });
  assert.equal(chart.max, 4);
  assert.equal(chart.bars[1], null);
  near(chart.bars[0].height, 100 * (25 / 7) / 4);
  near(chart.bars[0].y + chart.bars[0].height, 100);
  assert.equal(chart.line.length, 2);
  near(chart.line[0].y, 100 - 100 * (178.9 / 52) / 4);
  const old = { ...past, pastCourses: [{ ...past.pastCourses[0], points: 7 }], gpaPlan: null };
  assert.equal(gpaChart(old, { width: 200, height: 100 }).max, 7);
});
```

Run: `node --test tests/gradecalc.test.js`. Expected: FAIL. Implement it, then run again. Expected: PASS.

- [ ] **Step 2: Build the section.** Without a scale, show the same prompt as Overview.
  - **Starting line** form with the spec's explanation and an always-visible sum: "45 credits before + 32 credits listed = 77". Save and Clear buttons. Errors: "Enter both, or clear both.", "CGPA must be from 0 to your maximum GPA.", "Credits must be above 0, up to 1000."
  - **Semesters**, oldest first: name, GPA, credits, CGPA after it, and buttons with full labels ("Move Year 1 Sem 1 up", "Rename …", "Delete …"). Deleting asks "Delete "Year 1 Sem 1" and its 5 courses? This can't be undone."
  - **Past course form**: name, code, credits, grade select, points, and the "Don't count in GPA" tick. The select lists the letters, the three results, and **Other letter…**, which shows a text box. Picking a letter fills in the points; changing points doesn't change the letter. Editing a record whose letter is off the scale opens on **Other letter…** with its letter and points filled in, and saving it untouched changes nothing.
  - The forms aren't rebuilt by a redraw, and close only when what they edit is gone.
  - **Chart**: SVG built with `document.createElementNS`, names through `textContent`, theme colours from CSS variables, `role="img"`, and an `aria-label` such as "GPA by semester: Year 1 Sem 1 3.57, …". Long names are cut with an ellipsis in the chart only. Load the `dataviz` skill before drawing it.

- [ ] **Step 3: Check in the browser**, at desktop width and 375px: enter a starting line and three semesters, including a retake with the old attempt ticked, a Pass, and an off-scale letter. The sums match a hand calculation. Reorder by keyboard and focus stays on the moved semester's button. The chart is readable in all five themes. A semester named `<img src=x onerror=alert(1)>` shows as text in the list and chart.

- [ ] **Step 4: Commit**

Run: `npm test` (expected: PASS), then:

```bash
git add js/pastgrades.js js/grades.js js/gradecalc.js index.html styles.css tests/gradecalc.test.js
git commit -m "Past semesters, starting CGPA and a progress chart"
```

---

### Task 9: The Finish semester review

**Files:**
- Create: `js/finishsemester.js`
- Modify: `js/grades.js`, `index.html`, `styles.css`

**Interfaces:**
- Consumes: `finishRows`, `finishSemester`, `undoFinishSemester`, `RESULT_KINDS`; `#finish-button` and `#finish-panel`; `showToast`'s `duration`.
- Produces: `initFinishSemester(context)`.

- [ ] **Step 1: Build the review.**
  - The button opens the panel, moves focus to the name box and fills the rows from `finishRows`. The rows are a **draft**: later data changes don't overwrite them. If a course in the draft disappears, its row is removed. If a new one appears, a row is added.
  - Each row: course name, credits box, grade select (letters, the three results, **Don't record**), a basis note ("From all marks or set by you", "Marks unfinished", "No grade yet"), and the **Remove from my courses** tick.
  - Text under the rows: "Removing a course deletes its classes. Its exams, to-dos, notes and focus time stay without a course. Courses you keep start again with no marks."
  - A row with both Don't record and Remove says "Its marks will be lost."
  - Errors appear on the row that caused them, and focus moves there: "Enter credits from 0 to 30.", "Choose a grade." For the panel: "Give the semester a name.", "Record at least one course."

- [ ] **Step 2: Save and Undo.** Run `finishSemester` in one `store.update`, keeping the result in an outer variable. If it succeeded, close the panel, go to `#grades/past`, and show "Year 1 Sem 1 saved" with **Undo** for `duration: 15000`. If the store couldn't save, show no success message. Undo runs in one `store.update`. A `"switch"` notice forgets the undo record. On `name-taken`: "Can't undo: you already have a course with the same name again." Otherwise: "Semester restored to your courses".

- [ ] **Step 3: Check in the browser**, at desktop width and 375px:
  1. Finish with one course removed, one kept and one not recorded; check Past semesters, Courses and the timetable.
  2. Undo restores all of it, including a cancelled class and the to-do's course.
  3. Finish again and reload: the records stay. Change the scale: the records don't change.
  4. Change data in another tab while the review is open: the choices made so far stay.
  5. Complete the whole review by keyboard.

- [ ] **Step 4: Commit**

Run: `npm test` (expected: PASS), then:

```bash
git add js/finishsemester.js js/grades.js index.html styles.css
git commit -m "Finish semester review with undo"
```

---

### Task 10: Documentation and the full check

**Files:**
- Modify: `README.md`, `CLAUDE.md`, `privacy.html`

- [ ] **Step 1: Update the docs.**
  - `README.md`: features; what syncs; routes and the five new modules in the module table; the version 6 shape with a paragraph on the new types and settings; "version above 6"; a testing guide entry covering the checks in Tasks 5–9; and, under known limitations, the spec's three sync limits and no "best 5 of 6".
  - `CLAUDE.md`: routes, pure and screen modules, `DATA_VERSION` 6 and what it added, tests covering gradecalc, and two rules: all grade arithmetic lives in `gradecalc.js`, and grades appear only in the Grades tab and on course pages.
  - `privacy.html`: after "focus sessions", add "marks, grades, GPA and your grading scale".

- [ ] **Step 2: Full check.**
  1. `npm test` passes.
  2. A copy of version 5 data loads with nothing lost, and the first load shows no GPA until a scale is saved.
  3. Every Grades section, the Marks card and the review, in all five themes, at desktop width and 375px.
  4. The PDF export and the timetable look the same as on `main`.
  5. Two signed-in browsers: a mark, a scale change, a finished semester and its Undo each reach the other. This needs the user's Google sign-in: ask them to do it, or report it as not checked. Use throwaway data, because their account holds real data.

- [ ] **Step 3: Commit**

```bash
git add README.md CLAUDE.md privacy.html
git commit -m "Document the grades and GPA tracker"
```
