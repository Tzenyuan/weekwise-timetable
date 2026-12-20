import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EXAMPLE_SCALE, scaleErrors, scaleWarnings, letterFor, courseMarks, courseStatus, courseNeed, pastSummary,
  termSummary, gpaNeed, finishRows, formatMark, formatGpa, courseNeedText, gpaNeedText, gpaChart, formatAmount, refreshReviewRow,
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

test("refreshReviewRow: untouched fields follow the data, changed ones stay", () => {
  const initial = { credits: "", grade: "letter:A+" };
  const fresh = { credits: "4", grade: "letter:B" };
  assert.deepEqual(refreshReviewRow(initial, initial, fresh), { shown: fresh, initial: fresh });
  assert.deepEqual(refreshReviewRow({ credits: "3", grade: "letter:A+" }, initial, fresh),
    { shown: { credits: "3", grade: "letter:B" }, initial: { credits: "", grade: "letter:B" } });
  const picked = { credits: "not a number", grade: "skip" };
  assert.deepEqual(refreshReviewRow(picked, initial, fresh), { shown: picked, initial });
});

test("formatAmount: credits and weights round to 2 decimals instead of being cut", () => {
  assert.deepEqual([4, 3.75, 12.25, 100.06, 0.1 + 0.2].map(formatAmount), ["4", "3.75", "12.25", "100.06", "0.3"]);
  assert.match(courseNeedText({ state: "weights", weightTotal: 100.06 }), /^Weights add up to 100\.06%/);
});

test("formatMark and formatGpa", () => {
  assert.deepEqual([80, 79.96, 33.333, 79.99999999999].map(formatMark), ["80", "79.9", "33.3", "80"]);
  assert.deepEqual([3.5, 3.4404, null].map(formatGpa), ["3.50", "3.44", "—"]);
});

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
