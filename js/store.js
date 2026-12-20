// Single owner of saved data. Pure logic: no DOM, no global localStorage.
// Operations mutate `data` in place (call them inside store.update). Ids and
// timestamps default to newId(...) / new Date(); pass `{ id, now }` as the last
// argument to override (tests, or createStore's own newId/now via the mutator's
// second argument).
import { newId as defaultNewId, localDateString, parseLocalDate, minutes, validTime, validColor, colorForName, escapeHtml, weekdayIndex, mondayOf } from "./ui.js";

export const DATA_KEY = "weekwise-data-v2";
export const DATA_VERSION = 5;
export const SYNC_TYPES = ["courses", "classes", "classChanges", "exams", "todos", "notes", "focusSessions"];
const TOMBSTONE_DAYS = 90;
export const V1_KEYS = {
  classes: "weekwise-courses-v1",
  exams: "weekwise-exams-v1",
  todos: "weekwise-todos-v1",
  notes: "weekwise-notes-v1",
};

const NAME_MAX = 120;
const DAY_START = minutes("08:00");
const DAY_END = minutes("20:00");

export function emptyData() {
  return {
    version: DATA_VERSION,
    courses: [],
    classes: [],
    classChanges: [],
    exams: [],
    todos: [],
    notes: [],
    focusSessions: [],
    openNoteId: null,
    lastFocusCourseId: null,
    semester: null,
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

function validateName(name) {
  const trimmed = typeof name === "string" ? name.trim() : "";
  if (!trimmed) return { error: "name-required" };
  if (trimmed.length > NAME_MAX) return { error: "name-too-long" };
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
  if (data.openNoteId && !data.notes.some((n) => n.id === data.openNoteId)) data.openNoteId = null;
  data.semester = cleanSemester(raw.semester);
  if (data.semester) data.semester.updatedAt = str(raw.semester.updatedAt);
  data.pendingSync = Array.isArray(raw.pendingSync) ? [...new Set(raw.pendingSync.filter(nonEmptyStr))].sort() : [];
  if (nonEmptyStr(raw.migratedAt)) data.migratedAt = raw.migratedAt;
  return data;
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
  out.version = DATA_VERSION; // version 5 only added empty lists, which normalizeData fills in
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
  for (const list of [data.exams, data.todos, data.notes, data.focusSessions]) {
    for (const item of list) if (item.courseId === id) item.courseId = null;
  }
  if (data.lastFocusCourseId === id) data.lastFocusCourseId = null;
  return { removedClasses: before - data.classes.length };
}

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
// updatedAt), each removed item, and the semester. Keys are "<type>/<id>" and "settings/semester".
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
  if (bare(before.semester ?? {}) !== bare(after.semester ?? {})) {
    if (after.semester) after.semester.updatedAt = stamp;
    changed.push("settings/semester");
  }
  return changed;
}

// The time a synced key was last changed: its item's updatedAt, its tombstone, or the semester's.
export function changeTime(data, key) {
  if (key === "settings/semester") return data.semester?.updatedAt ?? null;
  const [type, ...rest] = key.split("/");
  const id = rest.join("/");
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
