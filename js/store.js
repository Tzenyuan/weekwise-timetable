// Single owner of saved data. Pure logic: no DOM, no global localStorage.
// Operations mutate `data` in place (call them inside store.update). Ids and
// timestamps default to newId(...) / new Date(); pass `{ id, now }` as the last
// argument to override (tests, or createStore's own newId/now via the mutator's
// second argument).
import { newId as defaultNewId, localDateString, parseLocalDate, minutes, validTime, validColor, colorForName, escapeHtml, weekdayIndex, mondayOf } from "./ui.js";
import { scaleErrors, RESULT_KINDS, LETTER_MAX } from "./gradecalc.js";

export const DATA_KEY = "weekwise-data-v2";
export const DATA_VERSION = 7;
export const SYNC_TYPES = ["courses", "classes", "classChanges", "exams", "events", "todos", "notes", "focusSessions",
  "assessments", "courseGrades", "pastSemesters", "pastCourses"]; // parents before what points at them
// Single synced objects, each under the key "settings/<name>".
export const SETTINGS = ["semester", "gradeScale", "gpaPlan"];
const TOMBSTONE_DAYS = 90;
export const V1_KEYS = {
  classes: "weekwise-courses-v1",
  exams: "weekwise-exams-v1",
  todos: "weekwise-todos-v1",
  notes: "weekwise-notes-v1",
};

const NAME_MAX = 120;
const SHORT_NAME_MAX = 60; // assessments and past semesters
const DAY_START = minutes("08:00");
const DAY_END = minutes("20:00");

export function emptyData() {
  return {
    version: DATA_VERSION,
    courses: [],
    classes: [],
    classChanges: [],
    exams: [],
    events: [],
    todos: [],
    notes: [],
    focusSessions: [],
    assessments: [],
    courseGrades: [],
    pastSemesters: [],
    pastCourses: [],
    openNoteId: null,
    lastFocusCourseId: null,
    semester: null,
    gradeScale: null,
    gpaPlan: null,
    deleted: {},
    pendingSync: [],
  };
}

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const str = (v, fallback = "") => (typeof v === "string" ? v : fallback);
const nonEmptyStr = (v) => typeof v === "string" && v.length > 0;
const nameKey = (name) => name.trim().toLocaleLowerCase();
// Saved by a later WeekWise whose format this version may not understand.
const isNewerVersion = (raw) => isObject(raw) && typeof raw.version === "number" && raw.version > DATA_VERSION;

function optionalNumber(value, valid) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "number" && typeof value !== "string") return null;
  const n = Number(value);
  return Number.isFinite(n) && valid(n) ? n : null;
}
const cleanCredits = (v) => optionalNumber(v, (n) => n >= 0 && n <= 30);
const cleanGoal = (v) => optionalNumber(v, (n) => n > 0 && n <= 168);

function validateName(name, max = NAME_MAX) {
  const trimmed = typeof name === "string" ? name.trim() : "";
  if (!trimmed) return { error: "name-required" };
  if (trimmed.length > max) return { error: "name-too-long" };
  return { name: trimmed };
}

// Day, start and end make a class that fits the 08:00-20:00 timetable.
function validClassTime(k) {
  if (!Number.isInteger(k.day) || k.day < 0 || k.day > 6) return false;
  if (!validTime(k.start) || !validTime(k.end)) return false;
  const start = minutes(k.start);
  const end = minutes(k.end);
  return start >= DAY_START && end <= DAY_END && end > start;
}

// A real calendar date written exactly as YYYY-MM-DD (no "2026-02-30", no padding quirks).
function isRealDate(value) {
  const date = parseLocalDate(value);
  return date !== null && localDateString(date) === value;
}

function listOf(raw, key) {
  return isObject(raw) && Array.isArray(raw[key]) ? raw[key].filter(isObject) : [];
}

export function normalizeData(raw, { now = () => new Date() } = {}) {
  const data = emptyData();
  if (!isObject(raw)) return data;

  const courseIds = new Set();
  const names = new Set();
  for (const c of listOf(raw, "courses")) {
    const checked = validateName(c.name);
    if (!nonEmptyStr(c.id) || courseIds.has(c.id) || checked.error || names.has(nameKey(checked.name))) continue;
    courseIds.add(c.id);
    names.add(nameKey(checked.name));
    data.courses.push({
      id: c.id,
      name: checked.name,
      color: validColor(c.color) ? c.color : colorForName(checked.name),
      code: str(c.code).trim(),
      instructor: str(c.instructor).trim(),
      credits: cleanCredits(c.credits),
      focusGoalHours: cleanGoal(c.focusGoalHours),
      createdAt: str(c.createdAt),
      updatedAt: str(c.updatedAt),
    });
  }
  const ref = (id) => (typeof id === "string" && courseIds.has(id) ? id : null);

  const classIds = new Set();
  for (const k of listOf(raw, "classes")) {
    if (!nonEmptyStr(k.id) || classIds.has(k.id) || !courseIds.has(k.courseId) || !validClassTime(k)) continue;
    classIds.add(k.id);
    data.classes.push({
      id: k.id,
      courseId: k.courseId,
      type: k.type === "tutorial" ? "tutorial" : "lecture",
      format: k.format === "online" ? "online" : "physical",
      venue: str(k.venue),
      day: k.day,
      start: k.start,
      end: k.end,
      updatedAt: str(k.updatedAt),
    });
  }

  const seen = new Set();
  const fresh = (kind, id) => nonEmptyStr(id) && !seen.has(kind + id) && Boolean(seen.add(kind + id));

  for (const e of listOf(raw, "exams")) {
    if (!fresh("e", e.id) || typeof e.name !== "string" || !e.name.trim()) continue;
    data.exams.push({ id: e.id, name: e.name, date: str(e.date), courseId: ref(e.courseId), updatedAt: str(e.updatedAt) });
  }
  for (const v of listOf(raw, "events")) {
    const { fields } = eventFields(v, courseIds);
    if (!fields || !fresh("v", v.id)) continue;
    data.events.push({ id: v.id, ...fields, updatedAt: str(v.updatedAt) });
  }
  for (const t of listOf(raw, "todos")) {
    if (!fresh("t", t.id) || typeof t.title !== "string" || !t.title.trim()) continue;
    const workDays = Array.isArray(t.workDays) ? [...new Set(t.workDays.filter(isRealDate))].sort() : [];
    data.todos.push({
      id: t.id,
      title: t.title,
      deadline: str(t.deadline),
      done: t.done === true,
      courseId: ref(t.courseId),
      workDays,
      doneOn: isRealDate(t.doneOn) ? t.doneOn : null,
      updatedAt: str(t.updatedAt),
    });
  }
  for (const n of listOf(raw, "notes")) {
    if (!fresh("n", n.id)) continue;
    data.notes.push({
      id: n.id,
      title: str(n.title, "Untitled note"),
      content: str(n.content),
      courseId: ref(n.courseId),
      createdAt: str(n.createdAt),
      updatedAt: str(n.updatedAt),
    });
  }
  for (const f of listOf(raw, "focusSessions")) {
    if (!fresh("f", f.id) || typeof f.minutes !== "number" || !Number.isFinite(f.minutes) || f.minutes <= 0) continue;
    data.focusSessions.push({ id: f.id, courseId: ref(f.courseId), minutes: f.minutes, endedAt: str(f.endedAt), updatedAt: str(f.updatedAt) });
  }

  data.openNoteId = data.notes.some((n) => n.id === raw.openNoteId) ? raw.openNoteId : null;
  data.lastFocusCourseId = ref(raw.lastFocusCourseId);

  // Tombstones: "<type>/<id>" -> ISO deletion time. Old ones are forgotten; a tombstone at or
  // after an item's last edit removes that item.
  const oldest = now().getTime() - TOMBSTONE_DAYS * 86400000;
  if (isObject(raw.deleted)) {
    for (const [key, when] of Object.entries(raw.deleted)) {
      const ms = typeof when === "string" ? Date.parse(when) : NaN;
      if (key.includes("/") && Number.isFinite(ms) && ms >= oldest) data.deleted[key] = when;
    }
  }
  const alive = (type) => (item) => {
    const gone = data.deleted[`${type}/${item.id}`];
    return !gone || (item.updatedAt !== "" && Date.parse(item.updatedAt) > Date.parse(gone));
  };
  for (const type of SYNC_TYPES) data[type] = data[type].filter(alive(type));
  // One-week changes last: one only means something for a class that is still here.
  const classesById = new Map(data.classes.map((k) => [k.id, k]));
  for (const x of listOf(raw, "classChanges")) {
    const change = cleanOccurrence(x, classesById.get(x.classId));
    if (change && x.id === change.id && fresh("x", x.id)) data.classChanges.push({ ...change, updatedAt: str(x.updatedAt) });
  }
  data.classChanges = data.classChanges.filter(alive("classChanges"));
  normalizeGrades(raw, data, fresh, alive);
  if (data.openNoteId && !data.notes.some((n) => n.id === data.openNoteId)) data.openNoteId = null;
  data.semester = cleanSemester(raw.semester);
  if (data.semester) data.semester.updatedAt = str(raw.semester.updatedAt);
  data.gradeScale = cleanScale(raw.gradeScale).scale ?? null;
  if (data.gradeScale) data.gradeScale.updatedAt = str(raw.gradeScale.updatedAt);
  data.gpaPlan = cleanPlan(raw.gpaPlan);
  data.pendingSync = Array.isArray(raw.pendingSync) ? [...new Set(raw.pendingSync.filter(nonEmptyStr))].sort() : [];
  if (nonEmptyStr(raw.migratedAt)) data.migratedAt = raw.migratedAt;
  return data;
}

// Marks, grades and past results, after the tombstones: each only means something while the course
// or semester it belongs to is still here.
function normalizeGrades(raw, data, fresh, alive) {
  const ids = (list) => new Set(list.map((item) => item.id));
  const courses = ids(data.courses);
  const exams = ids(data.exams);
  for (const a of listOf(raw, "assessments")) {
    const { fields } = assessmentFields(a, exams);
    if (!fields || !courses.has(a.courseId) || !fresh("a", a.id)) continue;
    data.assessments.push({ id: a.id, courseId: a.courseId, ...fields, createdAt: str(a.createdAt), updatedAt: str(a.updatedAt) });
  }
  for (const g of listOf(raw, "courseGrades")) {
    const final = cleanResult(g.final);
    const target = cleanLetter(g.target);
    if ((!final && !target) || !courses.has(g.courseId) || g.id !== courseGradeId(g.courseId) || !fresh("g", g.id)) continue;
    data.courseGrades.push({ id: g.id, courseId: g.courseId, final, target, updatedAt: str(g.updatedAt) });
  }
  for (const s of listOf(raw, "pastSemesters")) {
    const checked = validateName(s.name, SHORT_NAME_MAX);
    if (checked.error || !fresh("s", s.id)) continue;
    data.pastSemesters.push({ id: s.id, name: checked.name, position: Number.isFinite(s.position) ? s.position : 0, updatedAt: str(s.updatedAt) });
  }
  for (const type of ["assessments", "courseGrades", "pastSemesters"]) data[type] = data[type].filter(alive(type));
  const semesters = ids(data.pastSemesters);
  for (const p of listOf(raw, "pastCourses")) {
    const { fields } = pastCourseFields(p);
    if (!fields || !semesters.has(p.semesterId) || !fresh("p", p.id)) continue;
    data.pastCourses.push({ id: p.id, semesterId: p.semesterId, ...fields, createdAt: str(p.createdAt), updatedAt: str(p.updatedAt) });
  }
  data.pastCourses = data.pastCourses.filter(alive("pastCourses"));
}

function cleanSemester(value) {
  if (!isObject(value) || !isRealDate(value.start) || !Number.isInteger(value.weeks) || value.weeks < 1 || value.weeks > 52) return null;
  const breaks = breakWeeks(value.breaks, value.weeks);
  return { start: value.start, weeks: value.weeks, breaks: breaks.length < value.weeks ? breaks : [] };
}

// Break weeks are 1-based week numbers inside the semester.
function breakWeeks(list, weeks) {
  if (!Array.isArray(list)) return [];
  return [...new Set(list.filter((n) => Number.isInteger(n) && n >= 1 && n <= weeks))].sort((a, b) => a - b);
}

// Without `breaks` the current ones are kept, as far as they still fit.
export function setSemester(data, fields) {
  const clean = cleanSemester({ ...fields, breaks: fields?.breaks ?? data.semester?.breaks });
  if (!clean) return { ok: false, error: "invalid-semester" };
  if (breakWeeks(fields.breaks, clean.weeks).length === clean.weeks) return { ok: false, error: "all-breaks" };
  data.semester = { ...clean, updatedAt: data.semester?.updatedAt ?? "" };
  return { ok: true };
}

// --- One-week changes to a class --------------------------------------------
// One item per class and date. The id is fixed by both, so two devices changing the same
// occurrence end up with one item and the later edit wins.
export const occurrenceId = (classId, date) => `x-${classId}-${date}`;

// The stored form of a change to `cls`'s occurrence on `raw.date`, or null when it makes no sense.
function cleanOccurrence(raw, cls) {
  if (!cls || !isRealDate(raw.date) || weekdayIndex(raw.date) !== cls.day) return null;
  const base = { id: occurrenceId(cls.id, raw.date), classId: cls.id, date: raw.date, kind: raw.kind };
  if (raw.kind === "cancel") return base;
  if (raw.kind !== "change" || !isRealDate(raw.newDate) || mondayOf(raw.newDate) !== mondayOf(raw.date)) return null;
  if (!validClassTime({ day: cls.day, start: raw.start, end: raw.end })) return null;
  return { ...base, newDate: raw.newDate, start: raw.start, end: raw.end, venue: str(raw.venue) };
}

function setOccurrence(data, classId, raw) {
  const cls = data.classes.find((k) => k.id === classId);
  if (!cls) return { ok: false, error: "not-found" };
  const change = cleanOccurrence(raw, cls);
  if (!change) return { ok: false, error: "invalid-change" };
  restoreOccurrence(data, classId, raw.date);
  const asUsual = change.kind === "change" && change.newDate === change.date
    && change.start === cls.start && change.end === cls.end && change.venue === cls.venue;
  if (!asUsual) data.classChanges.push(change);
  return { ok: true };
}

export function cancelOccurrence(data, classId, date) {
  return setOccurrence(data, classId, { date, kind: "cancel" });
}

export function changeOccurrence(data, classId, date, { newDate, start, end, venue }) {
  return setOccurrence(data, classId, { date, kind: "change", newDate, start, end, venue });
}

export function restoreOccurrence(data, classId, date) {
  const id = occurrenceId(classId, date);
  data.classChanges = data.classChanges.filter((x) => x.id !== id);
  return { ok: true };
}

// Version 3 -> 4: every item gets an edit time (the migration time when it had none, also kept as
// migratedAt so sync can tell it from a real edit) and the semester setting moves into the data.
export function migrateToV4(data, { now = () => new Date(), legacySemester = null } = {}) {
  const stamp = now().toISOString();
  const out = structuredClone(data);
  let stamped = false;
  for (const type of SYNC_TYPES) for (const item of out[type]) if (!item.updatedAt) { item.updatedAt = stamp; stamped = true; }
  if (!out.semester) {
    const semester = cleanSemester(legacySemester);
    out.semester = semester ? { ...semester, updatedAt: stamp } : null;
    stamped ||= Boolean(semester);
  }
  if (stamped && !out.migratedAt) out.migratedAt = stamp;
  out.version = DATA_VERSION; // versions 5 to 7 only added empty lists and settings, which normalizeData fills in
  return out;
}

function courseFields(fields, name) {
  const f = isObject(fields) ? fields : {};
  return {
    name,
    color: validColor(f.color) ? f.color : colorForName(name),
    code: str(f.code).trim(),
    instructor: str(f.instructor).trim(),
    credits: cleanCredits(f.credits),
    focusGoalHours: cleanGoal(f.focusGoalHours),
  };
}

function nameTaken(data, name, exceptId) {
  const key = nameKey(name);
  return data.courses.some((c) => c.id !== exceptId && nameKey(c.name) === key);
}

export function addCourse(data, fields, opts = {}) {
  const checked = validateName(fields?.name);
  if (checked.error) return { ok: false, error: checked.error };
  if (nameTaken(data, checked.name)) return { ok: false, error: "name-taken" };
  const course = {
    id: opts.id ?? defaultNewId("c"),
    ...courseFields(fields, checked.name),
    createdAt: (opts.now ?? new Date()).toISOString(),
  };
  data.courses.push(course);
  return { ok: true, course };
}

export function updateCourse(data, id, fields) {
  const course = data.courses.find((c) => c.id === id);
  if (!course) return { ok: false, error: "not-found" };
  const checked = validateName(fields?.name);
  if (checked.error) return { ok: false, error: checked.error };
  if (nameTaken(data, checked.name, id)) return { ok: false, error: "name-taken" };
  Object.assign(course, courseFields(fields, checked.name));
  return { ok: true, course };
}

export function ensureCourse(data, name, color, opts = {}) {
  const key = nameKey(String(name ?? ""));
  const existing = data.courses.find((c) => nameKey(c.name) === key);
  if (existing) return existing.id;
  const result = addCourse(data, { name, color }, opts);
  return result.ok ? result.course.id : null;
}

export function deleteCourse(data, id) {
  const before = data.classes.length;
  data.classes = data.classes.filter((k) => k.courseId !== id);
  data.courses = data.courses.filter((c) => c.id !== id);
  const marksBefore = data.assessments.length;
  data.assessments = data.assessments.filter((a) => a.courseId !== id);
  data.courseGrades = data.courseGrades.filter((g) => g.courseId !== id);
  for (const list of [data.exams, data.events, data.todos, data.notes, data.focusSessions]) {
    for (const item of list) if (item.courseId === id) item.courseId = null;
  }
  if (data.lastFocusCourseId === id) data.lastFocusCourseId = null;
  return { removedClasses: before - data.classes.length, removedMarks: marksBefore - data.assessments.length };
}

// --- Grades -------------------------------------------------------------------
const ok = (extra = {}) => ({ ok: true, ...extra });
const fail = (error) => ({ ok: false, error });
const isoNow = (opts) => (opts.now ?? new Date()).toISOString();

// A typed or saved number: null when left empty, undefined when it isn't a number the rule accepts.
function numberField(value, valid = () => true) {
  if (value === null || value === undefined || (typeof value === "string" && value.trim() === "")) return null;
  if (typeof value !== "number" && typeof value !== "string") return undefined;
  const n = Number(value);
  return Number.isFinite(n) && valid(n) ? n : undefined;
}

function cleanLetter(value) {
  const letter = str(value).trim();
  return letter && letter.length <= LETTER_MAX ? letter : null;
}
function cleanResult(value) {
  if (!isObject(value)) return null;
  if (Object.hasOwn(RESULT_KINDS, value.kind)) return { kind: value.kind, letter: null };
  const letter = value.kind === "letter" ? cleanLetter(value.letter) : null;
  return letter ? { kind: "letter", letter } : null;
}
const scaleRow = (data, letter) => data.gradeScale?.rows.find((r) => r.letter === letter) ?? null;

// Marks inside a course. `exams` is the set of exam ids that exist.
function assessmentFields(f, exams) {
  const checked = validateName(f?.name, SHORT_NAME_MAX);
  if (checked.error) return { error: checked.error };
  const weight = numberField(f.weight, (n) => n > 0 && n <= 100);
  if (weight === null || weight === undefined) return { error: "invalid-weight" };
  const score = numberField(f.score, (n) => n >= 0);
  if (score === undefined) return { error: "invalid-score" };
  const outOf = numberField(f.outOf, (n) => n > 0);
  if (outOf === undefined) return { error: "invalid-out-of" };
  return { fields: { name: checked.name, weight, score, outOf: outOf ?? 100, examId: exams.has(f.examId) ? f.examId : null } };
}

// Sync can leave a course over 100%; such a course may still be edited, but not made worse.
function checkedAssessment(data, courseId, fields, current) {
  const result = assessmentFields(fields, new Set(data.exams.map((e) => e.id)));
  if (result.error) return result;
  const others = data.assessments.filter((a) => a.courseId === courseId && a !== current).reduce((sum, a) => sum + a.weight, 0);
  const total = others + result.fields.weight;
  if (total > 100.05 && total > others + (current?.weight ?? 0)) return { error: "weights-over-100" };
  return result;
}

export function addAssessment(data, courseId, fields, opts = {}) {
  if (!data.courses.some((c) => c.id === courseId)) return fail("not-found");
  const result = checkedAssessment(data, courseId, fields, null);
  if (result.error) return fail(result.error);
  const assessment = { id: opts.id ?? defaultNewId("a"), courseId, ...result.fields, createdAt: isoNow(opts) };
  data.assessments.push(assessment);
  return ok({ assessment });
}

export function updateAssessment(data, id, fields) {
  const assessment = data.assessments.find((a) => a.id === id);
  if (!assessment) return fail("not-found");
  const result = checkedAssessment(data, assessment.courseId, fields, assessment);
  if (result.error) return fail(result.error);
  Object.assign(assessment, result.fields);
  return ok({ assessment });
}

function removeFrom(data, type, id) {
  if (!data[type].some((item) => item.id === id)) return fail("not-found");
  data[type] = data[type].filter((item) => item.id !== id);
  return ok();
}
export const removeAssessment = (data, id) => removeFrom(data, "assessments", id);

// One item per course, holding the grade set by hand and the target. The id is fixed by the course,
// so two devices setting a grade end up with one item.
export const courseGradeId = (courseId) => `g-${courseId}`;

function changeCourseGrade(data, courseId, change) {
  if (!data.courses.some((c) => c.id === courseId)) return fail("not-found");
  const id = courseGradeId(courseId);
  const grade = { id, courseId, final: null, target: null, ...data.courseGrades.find((g) => g.id === id), ...change };
  data.courseGrades = data.courseGrades.filter((g) => g.id !== id);
  if (grade.final || grade.target) data.courseGrades.push(grade);
  return ok();
}

export function setCourseGrade(data, courseId, final) {
  const clean = cleanResult(final);
  if (final && (!clean || (clean.kind === "letter" && !scaleRow(data, clean.letter)))) return fail("invalid-grade");
  return changeCourseGrade(data, courseId, { final: clean });
}

export function setCourseTarget(data, courseId, letter) {
  if (letter && !scaleRow(data, letter)) return fail("invalid-grade");
  return changeCourseGrade(data, courseId, { target: letter || null });
}

// Typed or saved scale -> { scale } with the highest grade first, or { errors } for the rows as given.
function cleanScale(raw) {
  const number = (v) => numberField(v) ?? NaN;
  const given = {
    maxGpa: number(raw?.maxGpa),
    rows: listOf(raw, "rows").map((r) => ({ letter: str(r.letter).trim(), min: number(r.min), points: number(r.points) })),
  };
  const errors = scaleErrors(given);
  if (errors.length > 0) return { errors };
  return { scale: { maxGpa: given.maxGpa, rows: given.rows.sort((a, b) => b.min - a.min) } };
}

export function setGradeScale(data, raw) {
  const { scale, errors } = cleanScale(raw);
  if (errors) return { ok: false, error: "invalid-scale", errors };
  data.gradeScale = { ...scale, updatedAt: data.gradeScale?.updatedAt ?? "" };
  return ok();
}

const validStartCredits = (n) => n > 0 && n <= 1000;

// Saved plan. Not checked against the scale: an old starting CGPA may be above a new maximum.
function cleanPlan(raw) {
  if (!isObject(raw)) return null;
  const startGpa = numberField(raw.startGpa, (n) => n >= 0 && n <= 100) ?? null;
  const startCredits = numberField(raw.startCredits, validStartCredits) ?? null;
  const both = startGpa !== null && startCredits !== null;
  return {
    startGpa: both ? startGpa : null,
    startCredits: both ? startCredits : null,
    targetCgpa: numberField(raw.targetCgpa, (n) => n > 0 && n <= 100) ?? null,
    updatedAt: str(raw.updatedAt),
  };
}

// The starting CGPA and the target. Only what the patch holds is checked and changed.
export function setGpaPlan(data, patch) {
  if (!data.gradeScale) return fail("no-scale");
  const max = data.gradeScale.maxGpa;
  const change = {};
  if ("startGpa" in patch || "startCredits" in patch) {
    const startGpa = numberField(patch.startGpa, (n) => n >= 0 && n <= max);
    const startCredits = numberField(patch.startCredits, validStartCredits);
    if (startGpa === undefined) return fail("invalid-start-gpa");
    if (startCredits === undefined) return fail("invalid-start-credits");
    if ((startGpa === null) !== (startCredits === null)) return fail("start-incomplete");
    Object.assign(change, { startGpa, startCredits });
  }
  if ("targetCgpa" in patch) {
    const targetCgpa = numberField(patch.targetCgpa, (n) => n > 0 && n <= max);
    if (targetCgpa === undefined) return fail("invalid-target");
    change.targetCgpa = targetCgpa;
  }
  data.gpaPlan = { startGpa: null, startCredits: null, targetCgpa: null, updatedAt: "", ...data.gpaPlan, ...change };
  return ok();
}

const inOrder = (semesters) => [...semesters].sort((a, b) => a.position - b.position || (a.id < b.id ? -1 : 1));

export function addPastSemester(data, name, opts = {}) {
  const checked = validateName(name, SHORT_NAME_MAX);
  if (checked.error) return fail(checked.error);
  const position = Math.max(0, ...data.pastSemesters.map((s) => s.position)) + 1;
  const semester = { id: opts.id ?? defaultNewId("s"), name: checked.name, position };
  data.pastSemesters.push(semester);
  return ok({ semester });
}

export function renamePastSemester(data, id, name) {
  const semester = data.pastSemesters.find((s) => s.id === id);
  if (!semester) return fail("not-found");
  const checked = validateName(name, SHORT_NAME_MAX);
  if (checked.error) return fail(checked.error);
  semester.name = checked.name;
  return ok();
}

// step: -1 earlier, 1 later. Renumbers everything, which also repairs positions two devices both used.
export function movePastSemester(data, id, step) {
  const order = inOrder(data.pastSemesters);
  const from = order.findIndex((s) => s.id === id);
  if (from < 0) return fail("not-found");
  const to = from + step;
  if (to < 0 || to >= order.length) return fail("at-end");
  [order[from], order[to]] = [order[to], order[from]];
  order.forEach((s, i) => { s.position = i + 1; });
  return ok();
}

export function deletePastSemester(data, id) {
  data.pastCourses = data.pastCourses.filter((p) => p.semesterId !== id);
  return removeFrom(data, "pastSemesters", id);
}

// A finished course: its own letter and points, whatever the scale says now or later.
function pastCourseFields(f) {
  const checked = validateName(f?.name);
  if (checked.error) return { error: checked.error };
  const credits = cleanCredits(f.credits);
  if (credits === null) return { error: "invalid-credits" };
  const result = cleanResult(f);
  if (!result) return { error: "invalid-grade" };
  const points = result.kind === "letter" ? numberField(f.points, (n) => n >= 0 && n <= 100) : null;
  if (result.kind === "letter" && (points === null || points === undefined)) return { error: "invalid-points" };
  return { fields: { name: checked.name, code: str(f.code).trim(), credits, ...result, points, excluded: f.excluded === true } };
}

export function addPastCourse(data, semesterId, raw, opts = {}) {
  if (!data.pastSemesters.some((s) => s.id === semesterId)) return fail("not-found");
  const { fields, error } = pastCourseFields(raw);
  if (error) return fail(error);
  const course = { id: opts.id ?? defaultNewId("p"), semesterId, ...fields, createdAt: isoNow(opts) };
  data.pastCourses.push(course);
  return ok({ course });
}

export function updatePastCourse(data, id, raw) {
  const course = data.pastCourses.find((p) => p.id === id);
  if (!course) return fail("not-found");
  const { fields, error } = pastCourseFields(raw);
  if (error) return fail(error);
  Object.assign(course, fields);
  return ok({ course });
}

export const deletePastCourse = (data, id) => removeFrom(data, "pastCourses", id);

// Finish semester: copy the reviewed results into a past semester, then remove the ticked courses and
// clear the marks of the recorded ones that stay. `courses`: [{ courseId, record, credits, kind, letter,
// remove }]. Everything is checked before anything changes. `undo` is for undoFinishSemester.
export function finishSemester(data, { name, courses }, { newId = defaultNewId, now = () => new Date() } = {}) {
  if (!data.gradeScale) return fail("no-scale");
  const semesterId = newId("s");
  const records = [];
  for (const review of courses) {
    const problem = (error) => ({ ok: false, error, courseId: review.courseId });
    const course = data.courses.find((c) => c.id === review.courseId);
    if (!course) return problem("not-found");
    if (!review.record) continue;
    const row = review.kind === "letter" ? scaleRow(data, review.letter) : null;
    if (review.kind === "letter" && !row) return problem("invalid-grade");
    const { fields, error } = pastCourseFields({ ...course, credits: review.credits, kind: review.kind, letter: review.letter, points: row?.points });
    if (error) return problem(error);
    records.push({ semesterId, ...fields, createdAt: now().toISOString() });
  }
  const checked = validateName(name, SHORT_NAME_MAX);
  if (checked.error) return fail(checked.error);
  if (records.length === 0) return fail("nothing-recorded");

  const removed = new Set(courses.filter((c) => c.remove).map((c) => c.courseId));
  const cleared = new Set(courses.filter((c) => c.remove || c.record).map((c) => c.courseId));
  const classIds = new Set(data.classes.filter((k) => removed.has(k.courseId)).map((k) => k.id));
  const copies = (type, wanted) => structuredClone(data[type].filter(wanted));
  const undo = {
    semesterId,
    lastFocusCourseId: data.lastFocusCourseId,
    items: {
      courses: copies("courses", (c) => removed.has(c.id)),
      classes: copies("classes", (k) => classIds.has(k.id)),
      classChanges: copies("classChanges", (x) => classIds.has(x.classId)),
      assessments: copies("assessments", (a) => cleared.has(a.courseId)),
      courseGrades: copies("courseGrades", (g) => cleared.has(g.courseId)),
    },
    links: ["exams", "todos", "notes", "focusSessions"].flatMap((type) =>
      data[type].filter((item) => removed.has(item.courseId)).map((item) => ({ type, id: item.id, courseId: item.courseId }))),
  };

  addPastSemester(data, checked.name, { id: semesterId });
  for (const record of records) data.pastCourses.push({ id: newId("p"), ...record });
  for (const id of removed) deleteCourse(data, id);
  data.assessments = data.assessments.filter((a) => !cleared.has(a.courseId));
  data.courseGrades = data.courseGrades.filter((g) => !cleared.has(g.courseId));
  return ok({ undo });
}

// Puts back only what finishing took away; anything changed since then stays as it is now.
export function undoFinishSemester(data, undo) {
  const here = (type, id) => data[type].some((item) => item.id === id);
  const missing = undo.items.courses.filter((c) => !here("courses", c.id));
  if (missing.some((c) => nameTaken(data, c.name))) return fail("name-taken");
  for (const [type, items] of Object.entries(undo.items)) {
    for (const item of items) if (!here(type, item.id)) data[type].push(structuredClone(item));
  }
  // A grade and a target share one item, so setting one since must not lose the other.
  for (const old of undo.items.courseGrades) {
    const current = data.courseGrades.find((g) => g.id === old.id);
    current.final ??= structuredClone(old.final);
    current.target ??= old.target;
  }
  for (const { type, id, courseId } of undo.links) {
    const item = data[type].find((i) => i.id === id);
    if (item && item.courseId === null) item.courseId = courseId;
  }
  data.lastFocusCourseId ??= undo.lastFocusCourseId;
  deletePastSemester(data, undo.semesterId);
  return ok();
}

// --- Events -------------------------------------------------------------------
// The student's own events. No start time means all day; `repeatUntil` repeats it weekly on the same
// weekday, up to and including that date. `courses` is the set of course ids that exist.
function eventFields(f, courses) {
  const checked = validateName(f?.title);
  if (checked.error) return { error: checked.error };
  if (!isRealDate(f.date)) return { error: "invalid-date" };
  const start = f.start || null, end = f.end || null, repeatUntil = f.repeatUntil || null;
  if ((start && !validTime(start)) || (end && (!start || !validTime(end)))) return { error: "invalid-time" };
  if (end && minutes(end) <= minutes(start)) return { error: "end-before-start" };
  if (repeatUntil && (!isRealDate(repeatUntil) || repeatUntil < f.date)) return { error: "invalid-repeat" };
  return { fields: { title: checked.name, date: f.date, start, end, place: str(f.place).trim(), courseId: courses.has(f.courseId) ? f.courseId : null, repeatUntil } };
}
const checkedEvent = (data, fields) => eventFields(fields, new Set(data.courses.map((c) => c.id)));

export function addEvent(data, fields, opts = {}) {
  const checked = checkedEvent(data, fields);
  if (checked.error) return fail(checked.error);
  const event = { id: opts.id ?? defaultNewId("v"), ...checked.fields };
  data.events.push(event);
  return ok({ event });
}

export function updateEvent(data, id, fields) {
  const event = data.events.find((v) => v.id === id);
  if (!event) return fail("not-found");
  const checked = checkedEvent(data, fields);
  if (checked.error) return fail(checked.error);
  return ok({ event: Object.assign(event, checked.fields) });
}

export const deleteEvent = (data, id) => removeFrom(data, "events", id);

// --- To-do work days ------------------------------------------------------
// Dates are local YYYY-MM-DD strings, which sort and compare correctly as text.

// A day can be planned when it is today or later and not after a future deadline.
// An overdue or deadline-less to-do can be planned on any day from today.
export function canPlanOn(todo, date, today) {
  if (!isRealDate(date) || date < today) return false;
  const deadline = todo?.deadline;
  if (!isRealDate(deadline) || deadline < today) return true;
  return date <= deadline;
}

function planError(todo, date, today) {
  if (todo.done) return "done";
  if (!isRealDate(date)) return "invalid-date";
  if (date < today) return "past";
  if (!canPlanOn(todo, date, today)) return "after-deadline";
  if (todo.workDays.includes(date)) return "already-planned";
  return null;
}

const findTodo = (data, id) => data.todos.find((t) => t.id === id);

export function addWorkDay(data, todoId, date, today) {
  const todo = findTodo(data, todoId);
  if (!todo) return { ok: false, error: "not-found" };
  const error = planError(todo, date, today);
  if (error) return { ok: false, error };
  todo.workDays = [...todo.workDays, date].sort();
  return { ok: true };
}

export function removeWorkDay(data, todoId, date) {
  const todo = findTodo(data, todoId);
  if (!todo) return { ok: false, error: "not-found" };
  if (!todo.workDays.includes(date)) return { ok: false, error: "not-planned" };
  todo.workDays = todo.workDays.filter((d) => d !== date);
  return { ok: true };
}

export function moveWorkDay(data, todoId, fromDate, toDate, today) {
  const todo = findTodo(data, todoId);
  if (!todo) return { ok: false, error: "not-found" };
  if (!todo.workDays.includes(fromDate)) return { ok: false, error: "not-planned" };
  const error = planError(todo, toDate, today);
  if (error) return { ok: false, error };
  todo.workDays = [...todo.workDays.filter((d) => d !== fromDate), toDate].sort();
  return { ok: true };
}

export function unplanPast(data, todoId, today) {
  const todo = findTodo(data, todoId);
  if (!todo) return { ok: false, error: "not-found" };
  todo.workDays = todo.workDays.filter((d) => d >= today);
  return { ok: true };
}

export function setTodoDone(data, todoId, done, today) {
  const todo = findTodo(data, todoId);
  if (!todo) return { ok: false, error: "not-found" };
  if (todo.done === (done === true)) return { ok: true };
  todo.done = done === true;
  todo.doneOn = todo.done ? today : null;
  return { ok: true };
}

export function addFocusSession(data, { courseId, minutes: mins, endedAt }, opts = {}) {
  data.focusSessions.push({ id: opts.id ?? defaultNewId("f"), courseId: courseId ?? null, minutes: mins, endedAt });
}

// Version 1 -> version 2. Pure: reads through `readKey`, never writes storage.
// An unreadable or wrong-typed key counts as empty; the others still convert.
export function migrateV1(readKey, { newId = defaultNewId, now = () => new Date(), markdownToHtml, warn = console.warn } = {}) {
  const read = (key, isRightType) => {
    try {
      const text = readKey(key);
      if (text === null || text === undefined) return null;
      const value = JSON.parse(text);
      if (isRightType(value)) return value;
      warn(`WeekWise: ${key} has an unexpected shape; skipped.`);
    } catch (error) {
      warn(`WeekWise: could not read ${key}; skipped.`, error);
    }
    return null;
  };

  const data = emptyData();
  const classes = read(V1_KEYS.classes, Array.isArray) ?? [];
  const classIds = new Set();
  for (const k of classes.filter(isObject)) {
    // Validate the class first, so one that would be dropped never names or colours its course.
    if (typeof k.name !== "string" || !nonEmptyStr(k.id) || classIds.has(k.id) || !validClassTime(k)) continue;
    const name = k.name.trim().slice(0, NAME_MAX).trim();
    if (!name) continue;
    classIds.add(k.id);
    const courseId = ensureCourse(data, name, k.color, { id: newId("c"), now: now() });
    const { name: _name, color: _color, ...rest } = k;
    data.classes.push({ ...rest, courseId });
  }
  data.exams = (read(V1_KEYS.exams, Array.isArray) ?? []).filter(isObject).map((e) => ({ ...e, courseId: null }));
  data.todos = (read(V1_KEYS.todos, Array.isArray) ?? []).filter(isObject).map((t) => ({ ...t, courseId: null }));

  const note = read(V1_KEYS.notes, isObject);
  if (note) {
    const content = str(note.content);
    const title = str(note.title).trim();
    const hasText = content.replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").trim() !== "";
    if (hasText || (title && title !== "My study notes")) {
      let html = content;
      if (note.format !== "rich-html") {
        try {
          html = markdownToHtml(content);
        } catch (error) {
          warn("WeekWise: could not convert the Markdown note; kept as plain text.", error);
          html = `<p>${escapeHtml(content)}</p>`;
        }
      }
      const stamp = now().toISOString();
      const id = newId("n");
      data.notes.push({ id, title: title || "Untitled note", content: html, courseId: null, createdAt: stamp, updatedAt: stamp });
      data.openNoteId = id;
    }
  }

  const clean = normalizeData(data);
  // A course exists only because of its classes; drop ones whose classes were all invalid.
  const used = new Set(clean.classes.map((k) => k.courseId));
  clean.courses = clean.courses.filter((c) => used.has(c.id));
  return clean;
}

// What changed between two versions of the data: each changed or new item (ignoring its own
// updatedAt), each removed item, and each setting. Keys are "<type>/<id>" and "settings/<name>".
const bare = (item) => JSON.stringify({ ...item, updatedAt: undefined });
function stampChanges(before, after, stamp) {
  const changed = [];
  for (const type of SYNC_TYPES) {
    const old = new Map(before[type].map((item) => [item.id, item]));
    for (const item of after[type]) {
      const prev = old.get(item.id);
      old.delete(item.id);
      if (prev && bare(prev) === bare(item)) { item.updatedAt = prev.updatedAt; continue; }
      item.updatedAt = stamp;
      delete after.deleted[`${type}/${item.id}`];
      changed.push(`${type}/${item.id}`);
    }
    for (const id of old.keys()) {
      after.deleted[`${type}/${id}`] = stamp;
      changed.push(`${type}/${id}`);
    }
  }
  for (const name of SETTINGS) {
    if (bare(before[name] ?? {}) === bare(after[name] ?? {})) continue;
    if (after[name]) after[name].updatedAt = stamp;
    changed.push(`settings/${name}`);
  }
  return changed;
}

// The time a synced key was last changed: its item's updatedAt, its tombstone, or the setting's.
export function changeTime(data, key) {
  const [type, ...rest] = key.split("/");
  const id = rest.join("/");
  if (type === "settings") return SETTINGS.includes(id) ? data[id]?.updatedAt ?? null : null;
  const item = SYNC_TYPES.includes(type) ? data[type].find((i) => i.id === id) : null;
  return item ? item.updatedAt : data.deleted[key] ?? null;
}

export function createStore({
  storage,
  now = () => new Date(),
  newId = defaultNewId,
  markdownToHtml, // used by the v1 migration
  onOldVersion = () => {},
  onNewerVersion = () => {}, // the saved data came from a newer WeekWise: the store is now read-only
  legacySemester = () => null, // the old weekwise-semester-v1 setting, copied in by the version 4 migration
  key: startKey = DATA_KEY, // the guest copy, or an account's copy (weekwise-data-v2-user-<uid>)
  trackPending = false, // remember changed items until sync confirms their upload
} = {}) {
  const listeners = new Set();
  let readOnly = false;
  let key = startKey;
  let tracking = trackPending;

  // Parsed saved data -> state. Data from a newer version is shown but never written over.
  function fromSaved(parsed) {
    if (isNewerVersion(parsed) && !readOnly) {
      readOnly = true;
      onNewerVersion();
    }
    const clean = normalizeData(parsed, { now });
    return olderThan(parsed, 4) ? toV4(clean) : clean;
  }
  const olderThan = (parsed, version) => !isObject(parsed) || typeof parsed.version !== "number" || parsed.version < version;
  function toV4(data) {
    let legacy = null;
    try { legacy = legacySemester(); } catch { legacy = null; }
    return migrateToV4(data, { now, legacySemester: legacy });
  }
  function save(data) {
    try { storage.setItem(key, JSON.stringify(data)); return true; } catch { return false; }
  }

  function load() {
    let raw = null;
    try {
      raw = storage.getItem(key);
    } catch {
      return emptyData();
    }
    if (raw === null || raw === undefined) {
      if (key !== DATA_KEY) return emptyData(); // a new account copy starts empty; old keys are guest data
      const converted = toV4(migrateV1((k) => storage.getItem(k), { newId, now, markdownToHtml }));
      save(converted); // if not saved, the converted data still works in memory
      return converted;
    }
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      // Keep a copy of the unreadable text before anything overwrites it.
      try {
        storage.setItem(`${key}-corrupt-${now().getTime()}`, raw);
      } catch {
        // Could not back it up (storage full); carry on with empty data as before.
      }
      return emptyData();
    }
    const loaded = fromSaved(parsed);
    if (olderThan(parsed, DATA_VERSION)) save(loaded);
    return loaded;
  }

  let state = load();

  function notify(meta) {
    for (const listener of [...listeners]) listener(structuredClone(state), meta);
  }

  return {
    get: () => structuredClone(state),
    isReadOnly: () => readOnly,
    currentKey: () => key,

    // Remove an account copy that is not in use (Delete account with "Remove it from this device").
    forget(otherKey) {
      if (otherKey === key) return false;
      try { storage.removeItem(otherKey); return true; } catch { return false; }
    },

    hasSaved(otherKey) {
      try { return storage.getItem(otherKey) != null; } catch { return false; }
    },

    update(mutator) {
      if (readOnly) return false;
      const draft = structuredClone(state);
      mutator(draft, { newId, now });
      // An item the person has here is wanted, whatever older tombstone it has.
      for (const type of SYNC_TYPES) for (const item of listOf(draft, type)) delete draft.deleted?.[`${type}/${item.id}`];
      const next = normalizeData(draft, { now });
      const changed = stampChanges(state, next, now().toISOString());
      if (tracking) next.pendingSync = [...new Set([...next.pendingSync, ...changed])].sort();
      state = next;
      const saved = save(state);
      notify(saved ? { source: "local" } : { source: "local", saveFailed: true });
      return saved;
    },

    // A change that came from the cloud: kept as given (no new edit times, nothing to upload).
    applyRemote(mutator) {
      if (readOnly) return false;
      const draft = structuredClone(state);
      mutator(draft, { newId, now });
      state = normalizeData(draft, { now });
      const saved = save(state);
      notify(saved ? { source: "cloud" } : { source: "cloud", saveFailed: true });
      return saved;
    },

    // Uploads the cloud accepted. A key edited again since that upload stays pending.
    confirmSynced(entries) {
      if (readOnly) return;
      const done = new Set(entries.filter((e) => changeTime(state, e.key) === e.updatedAt).map((e) => e.key));
      if (done.size === 0) return;
      state = { ...state, pendingSync: state.pendingSync.filter((k) => !done.has(k)) };
      save(state);
    },

    // Use another copy (guest <-> an account). Screens redraw from the "switch" notice.
    switchTo(nextKey, { trackPending: nextTracking = false } = {}) {
      key = nextKey;
      tracking = nextTracking;
      readOnly = false;
      state = load();
      notify({ source: "switch" });
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    handleStorageEvent({ key: changedKey, newValue } = {}) {
      if (changedKey === key) {
        try {
          state = newValue == null ? emptyData() : fromSaved(JSON.parse(newValue));
        } catch {
          state = emptyData();
        }
        notify({ source: "other-tab" });
      } else if (Object.values(V1_KEYS).includes(changedKey)) {
        onOldVersion();
      }
    },
  };
}
