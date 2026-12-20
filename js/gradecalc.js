// Every grade calculation: the scale's rules, course marks, GPA, targets and their wording.
// Pure, and imports nothing from the app, so store.js can use the scale rules.
// Marks are never rounded up to reach a grade; "needed" numbers are rounded up so they are enough.

export const EXAMPLE_SCALE = {
  maxGpa: 4,
  rows: [
    { letter: "A+", min: 90, points: 4 },
    { letter: "A", min: 80, points: 4 },
    { letter: "A-", min: 75, points: 3.67 },
    { letter: "B+", min: 70, points: 3.33 },
    { letter: "B", min: 65, points: 3 },
    { letter: "B-", min: 60, points: 2.67 },
    { letter: "C+", min: 55, points: 2.33 },
    { letter: "C", min: 50, points: 2 },
    { letter: "D", min: 40, points: 1 },
    { letter: "F", min: 0, points: 0 },
  ],
};
// Results without grade points; they never affect GPA.
export const RESULT_KINDS = { pass: "Pass", fail: "Fail (not counted)", withdrawn: "Withdrawn" };

const RESERVED = ["pass", "fail", "fail (not counted)", "withdrawn"];
export const LETTER_MAX = 8;
const EPS = 1e-9; // forgives floating point, nothing more
const WEIGHT_SLACK = 0.05; // three weights of 33.33 are a whole course

const isNumber = (n) => typeof n === "number" && Number.isFinite(n);
const within = (n, low, high) => isNumber(n) && n >= low && n <= high;
const sum = (list, value) => list.reduce((total, item) => total + value(item), 0);
const roundUp = (n, digits) => Math.ceil((n - EPS) * 10 ** digits) / 10 ** digits;
const cut = (n, digits) => Math.floor((n + EPS) * 10 ** digits) / 10 ** digits;

// --- The grading scale -------------------------------------------------------

// What is wrong with a scale: { row: index or null for the whole table, error }. Empty when valid.
export function scaleErrors(raw) {
  const errors = [];
  const rows = Array.isArray(raw?.rows) ? raw.rows : [];
  const maxOk = isNumber(raw?.maxGpa) && raw.maxGpa > 0 && raw.maxGpa <= 100;
  if (!maxOk) errors.push({ row: null, error: "max-gpa" });
  if (rows.length < 2 || rows.length > 20) errors.push({ row: null, error: "row-count" });
  else if (!rows.some((r) => r?.min === 0)) errors.push({ row: null, error: "no-zero-row" });
  const letters = new Set();
  const mins = new Set();
  rows.forEach((r, row) => {
    const letter = typeof r?.letter === "string" ? r.letter.trim() : "";
    const key = letter.toLocaleLowerCase();
    if (!letter) errors.push({ row, error: "letter-required" });
    else if (RESERVED.includes(key)) errors.push({ row, error: "letter-reserved" });
    else if (letter.length > LETTER_MAX) errors.push({ row, error: "letter-too-long" });
    else if (letters.has(key)) errors.push({ row, error: "letter-taken" });
    letters.add(key);
    if (!within(r?.min, 0, 100)) errors.push({ row, error: "min-range" });
    else if (mins.has(r.min)) errors.push({ row, error: "min-taken" });
    mins.add(r?.min);
    if (!within(r?.points, 0, maxOk ? raw.maxGpa : Infinity)) errors.push({ row, error: "points-range" });
  });
  return errors;
}

// Things worth confirming before saving a valid scale over the current one.
export function scaleWarnings(data, scale) {
  const hasPast = data.pastCourses.length > 0 || isNumber(data.gpaPlan?.startGpa);
  const rows = [...scale.rows].sort((a, b) => b.min - a.min);
  const known = new Set(scale.rows.map((r) => r.letter));
  const old = new Set((data.gradeScale?.rows ?? []).map((r) => r.letter));
  const lost = (letter) => old.has(letter) && !known.has(letter);
  return {
    mixesScales: Boolean(data.gradeScale) && data.gradeScale.maxGpa !== scale.maxGpa && hasPast,
    pointsOrder: rows.some((r, i) => i > 0 && r.points > rows[i - 1].points),
    lettersInUse: data.courses.filter((c) => {
      const grade = gradeOf(data, c.id);
      return lost(grade?.final?.letter) || lost(grade?.target);
    }).map((c) => c.name),
  };
}

// The row a mark earns: the highest minimum it reaches.
export function letterFor(mark, scale) {
  if (!scale || !isNumber(mark)) return null;
  return scale.rows.filter((r) => mark >= r.min - EPS).sort((a, b) => b.min - a.min)[0] ?? null;
}
const rowOf = (data, letter) => data.gradeScale?.rows.find((r) => r.letter === letter) ?? null;
const gradeOf = (data, courseId) => data.courseGrades.find((g) => g.courseId === courseId) ?? null;

// --- One course --------------------------------------------------------------

// earned and the weights are in course points (out of 100); soFar is a percentage of the scored work.
export function courseMarks(assessments) {
  const scored = assessments.filter((a) => isNumber(a.score));
  const weightTotal = sum(assessments, (a) => a.weight);
  const weightScored = sum(scored, (a) => a.weight);
  const earned = sum(scored, (a) => a.weight * a.score / a.outOf);
  const remaining = assessments.filter((a) => !isNumber(a.score));
  const over = weightTotal > 100 + WEIGHT_SLACK;
  return {
    soFar: weightScored > 0 ? earned / weightScored * 100 : null,
    earned, weightTotal, weightScored, remaining, over,
    complete: !over && weightTotal >= 100 - WEIGHT_SLACK && remaining.length === 0,
  };
}

const marksOf = (data, course) => courseMarks(data.assessments.filter((a) => a.courseId === course.id));

// A current course's grade, and whether it counts in this semester's GPA (the spec's table, in order).
export function courseStatus(data, course) {
  const marks = marksOf(data, course);
  const status = { marks, kind: null, letter: null, points: null, setByHand: false, counts: false, settled: false, leftOut: null };
  if (!data.gradeScale) return status;
  const final = gradeOf(data, course.id)?.final ?? null;
  if (final) {
    const points = final.kind === "letter" ? rowOf(data, final.letter)?.points ?? null : null;
    Object.assign(status, { kind: final.kind, letter: final.letter ?? null, points, setByHand: true });
    if (final.kind !== "letter") return { ...status, settled: true };
  } else {
    const row = letterFor(marks.soFar, data.gradeScale);
    if (row) Object.assign(status, { kind: "letter", letter: row.letter, points: row.points });
  }
  if (course.credits === 0) return { ...status, settled: true };
  if (!isNumber(course.credits)) return { ...status, leftOut: "no-credits" };
  if (final) return status.points === null ? { ...status, leftOut: "off-scale" } : { ...status, counts: true, settled: true };
  if (!status.letter) return { ...status, leftOut: "no-marks" };
  return { ...status, counts: true, settled: marks.complete };
}

// What the unmarked work must average to reach the course's target grade.
export function courseNeed(data, course) {
  const grade = gradeOf(data, course.id);
  const row = grade?.target ? rowOf(data, grade.target) : null;
  const { earned, weightTotal, remaining, over } = marksOf(data, course);
  const result = { state: "none", letter: row?.letter ?? null, need: null, remainingWeight: 0, only: null, best: null, bestLetter: null, weightTotal };
  if (!row || grade.final) return result;
  if (over || weightTotal < 100 - WEIGHT_SLACK) return { ...result, state: "weights" };
  const scale = 100 / weightTotal; // 99.99 counts as the whole course
  const have = earned * scale;
  const left = sum(remaining, (a) => a.weight) * scale;
  if (remaining.length === 0) return { ...result, state: have >= row.min - EPS ? "reached" : "not-reached" };
  Object.assign(result, {
    remainingWeight: left,
    only: remaining.length === 1 ? remaining[0].name : null,
    best: have + left,
    bestLetter: letterFor(have + left, data.gradeScale)?.letter ?? null,
  });
  const need = (row.min - have) / left * 100;
  if (need <= EPS) return { ...result, state: "secured" };
  if (need > 100 + EPS) return { ...result, state: "out-of-reach" };
  return { ...result, state: "need", need: roundUp(need, 1) };
}

// --- GPA ---------------------------------------------------------------------

// entries: [{ points, credits }]
function gpaOf(entries) {
  const credits = sum(entries, (e) => e.credits);
  return { credits, gpa: credits > 0 ? sum(entries, (e) => e.points * e.credits) / credits : null };
}
// GPA results combined by their credits; ones without credits add nothing.
const combine = (...parts) => gpaOf(parts.filter((p) => p && p.credits > 0).map((p) => ({ points: p.gpa, credits: p.credits })));
const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// The starting line and every finished semester, oldest first, with the CGPA after each.
export function pastSummary(data) {
  const plan = data.gpaPlan;
  const before = isNumber(plan?.startGpa) && isNumber(plan?.startCredits) ? { gpa: plan.startGpa, credits: plan.startCredits } : null;
  let running = combine(before);
  const semesters = [...data.pastSemesters].sort((a, b) => a.position - b.position || byId(a, b)).map((semester) => {
    const courses = data.pastCourses.filter((p) => p.semesterId === semester.id)
      .sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? "") || byId(a, b));
    const own = gpaOf(courses.filter((p) => p.kind === "letter" && !p.excluded));
    running = combine(running, own);
    return { semester, courses, gpa: own.gpa, credits: own.credits, cgpa: running.gpa };
  });
  return { before, semesters, listedCredits: sum(semesters, (s) => s.credits), credits: running.credits, cgpa: running.gpa };
}

// Positions for the progress chart: a bar per semester's GPA and a line through the CGPA after each.
// Null below two semesters. A semester without counted credits has no bar (null).
export function gpaChart(data, { width, height }) {
  const { semesters } = pastSummary(data);
  if (semesters.length < 2) return null;
  const values = semesters.flatMap((s) => [s.gpa, s.cgpa]).filter(isNumber);
  const max = Math.max(data.gradeScale?.maxGpa ?? 0, ...values) || 1;
  const slot = width / semesters.length;
  const barWidth = Math.min(slot * 0.6, 56);
  const y = (gpa) => height - height * gpa / max;
  return {
    max,
    bars: semesters.map((s, i) => (s.gpa === null ? null : {
      name: s.semester.name, gpa: s.gpa, x: slot * i + (slot - barWidth) / 2, y: y(s.gpa), width: barWidth, height: height - y(s.gpa),
    })),
    line: semesters.flatMap((s, i) => (s.cgpa === null ? [] : [{ x: slot * (i + 0.5), y: y(s.cgpa) }])),
  };
}

// The current courses: this semester's GPA, whether it can still change, and who is left out.
export function termSummary(data) {
  const courses = data.courses.map((course) => ({ course, status: courseStatus(data, course) }));
  const done = pastSummary(data);
  const own = gpaOf(courses.filter((c) => c.status.counts).map((c) => ({ points: c.status.points, credits: c.course.credits })));
  return {
    gpa: own.gpa,
    credits: own.credits,
    projected: courses.some((c) => !c.status.settled),
    projectedCgpa: data.gradeScale ? combine({ gpa: done.cgpa, credits: done.credits }, own).gpa : null,
    courses,
    leftOut: courses.filter((c) => c.status.leftOut).map((c) => ({ course: c.course, reason: c.status.leftOut })),
  };
}

// The GPA needed this semester to reach the target CGPA.
export function gpaNeed(data) {
  const target = data.gpaPlan?.targetCgpa ?? null;
  const result = { state: "none", target, need: null, best: null };
  if (!isNumber(target) || !data.gradeScale) return result;
  const credits = sum(data.courses.filter((c) => {
    const kind = gradeOf(data, c.id)?.final?.kind ?? "letter";
    return kind === "letter" && isNumber(c.credits);
  }), (c) => c.credits);
  if (credits <= 0) return { ...result, state: "no-credits" };
  const done = pastSummary(data);
  const have = (done.cgpa ?? 0) * done.credits;
  const top = Math.max(...data.gradeScale.rows.map((r) => r.points));
  const best = (have + top * credits) / (done.credits + credits);
  const need = (target * (done.credits + credits) - have) / credits;
  if (need <= EPS) return { ...result, state: "secured", best };
  if (need > top + EPS) return { ...result, state: "out-of-reach", best };
  return { ...result, state: "need", need: roundUp(need, 2), best };
}

// The starting point of the Finish semester review: one row per current course.
export function finishRows(data) {
  return data.courses.map((course) => {
    const { marks, kind, letter, setByHand } = courseStatus(data, course);
    const known = kind !== null && (kind !== "letter" || rowOf(data, letter) !== null);
    return {
      courseId: course.id, name: course.name, credits: course.credits ?? null,
      kind: known ? kind : null,
      letter: known ? letter : null,
      basis: !known ? "missing" : setByHand || marks.complete ? "final" : "unfinished",
    };
  });
}

// New data reached an open review. A field still showing what it started with follows the data;
// one the student changed stays. `shown`, `initial` and `fresh` are { credits, grade } as input text.
export function refreshReviewRow(shown, initial, fresh) {
  const pick = (from) => Object.fromEntries(["credits", "grade"].map((key) =>
    [key, shown[key] === initial[key] ? fresh[key] : from[key]]));
  return { shown: pick(shown), initial: pick(initial) };
}

// --- Wording -----------------------------------------------------------------

// Cut to one decimal, so a 79.96 never reads as 80 next to an A-.
export const formatMark = (n) => String(cut(n, 1));
// Credits and weights: no grade depends on how they read, so they round normally.
export const formatAmount = (n) => String(Math.round(n * 100) / 100);
export const formatGpa = (n) => (isNumber(n) ? n.toFixed(2) : "—");
const article = (letter) => (/^[AEFHILMNORSX]/i.test(letter) ? "an" : "a");

export function courseNeedText(need) {
  const total = formatAmount(need.weightTotal);
  switch (need.state) {
    case "weights":
      return need.weightTotal > 100
        ? `Weights add up to ${total}%. Fix them to see what you need.`
        : `Weights add up to ${total}%. Add the rest of the course to see what you need.`;
    case "need":
      return need.only !== null
        ? `For ${article(need.letter)} ${need.letter}, you need ${need.need}% on ${need.only}.`
        : `For ${article(need.letter)} ${need.letter}, average ${need.need}% on the remaining ${formatAmount(need.remainingWeight)}%.`;
    case "secured": return "Already secured.";
    case "out-of-reach": return `Out of reach. The most you can get is ${formatMark(need.best)}% (${need.bestLetter}).`;
    case "reached": return "Reached.";
    case "not-reached": return "Not reached.";
    default: return "";
  }
}

export function gpaNeedText(need) {
  switch (need.state) {
    case "no-credits": return "Add credits to your courses to see what you need.";
    case "need": return `${formatGpa(need.need)} this semester gets you to ${formatGpa(need.target)}.`;
    case "secured": return "Already secured.";
    case "out-of-reach": return `${formatGpa(need.target)} can't be reached this semester. The best possible CGPA is ${formatGpa(cut(need.best, 2))}.`;
    default: return "";
  }
}
