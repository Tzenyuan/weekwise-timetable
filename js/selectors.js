// Pure read helpers over store data. No DOM, no storage.
import { DAYS, minutes, validTime, parseLocalDate, localDateString, weekdayIndex, mondayOf } from "./ui.js";
import { canPlanOn } from "./store.js";

// Monday 00:00 local to the next Monday 00:00 (end exclusive).
export function weekBounds(now) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7);
  return { start, end };
}

// Minutes of focus sessions that ended this week. courseId undefined = all sessions.
export function focusMinutes(data, { courseId, now = new Date() } = {}) {
  const { start, end } = weekBounds(now);
  let total = 0;
  for (const s of data.focusSessions ?? []) {
    if (courseId !== undefined && s.courseId !== courseId) continue;
    const t = new Date(s.endedAt).getTime();
    if (Number.isNaN(t) || t < start.getTime() || t >= end.getTime()) continue;
    total += s.minutes;
  }
  return total;
}

// The course's soonest class starting at or after `now`, up to a year ahead: cancelled classes,
// breaks and dates outside the semester are skipped, and one-week times count.
export function nextClass(data, courseId, now) {
  if (!(data.classes ?? []).some((cls) => cls.courseId === courseId)) return null;
  const today = localDateString(now);
  for (let i = 0; i < 53 * 7; i++) {
    const date = addDays(today, i);
    for (const { cls, status } of classesOn(data, date)) {
      if (cls.courseId !== courseId || status === "cancelled") continue;
      const day = parseLocalDate(date), mins = minutes(cls.start);
      const startsAt = new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(mins / 60), mins % 60);
      if (startsAt >= now) return { cls, startsAt };
    }
  }
  return null;
}

// "Next class in 45m" / "Next class in 2h" (today) / "Next class Thu 14:00" /
// "Next class Tue 29 Dec 09:00" (a week or more away), plus " · venue".
export function nextClassLabel(next, now) {
  if (!next) return "";
  const { cls, startsAt } = next;
  const sameDay = startsAt.toDateString() === now.toDateString();
  const minsAway = Math.ceil((startsAt - now) / 60000);
  const date = localDateString(startsAt);
  const far = dayDiff(localDateString(now), date) >= 7;
  const when = sameDay && minsAway < 60 ? `in ${minsAway}m`
    : sameDay ? `in ${Math.floor(minsAway / 60)}h`
    : `${far ? shortDate(date) : DAYS[cls.day].slice(0, 3)} ${cls.start}`;
  const venue = typeof cls.venue === "string" ? cls.venue.trim() : "";
  return `Next class ${when}${venue ? ` · ${venue}` : ""}`;
}

// Unfinished to-dos and exams for this course dated today or later, by date then kind.
export function comingUp(data, courseId, today) {
  const items = [];
  for (const t of data.todos ?? []) {
    if (t.courseId === courseId && !t.done && parseLocalDate(t.deadline) && t.deadline >= today) {
      items.push({ kind: "todo", id: t.id, title: t.title, date: t.deadline });
    }
  }
  for (const e of data.exams ?? []) {
    if (e.courseId === courseId && parseLocalDate(e.date) && e.date >= today) {
      items.push({ kind: "exam", id: e.id, title: e.name, date: e.date });
    }
  }
  return items.sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind));
}

// The confirm text shown before deleting a course with `count` classes. `grade` is its courseGrades item.
export function deleteCourseMessage(name, count, marks = 0, grade = null) {
  const parts = [`${count} ${count === 1 ? "class" : "classes"}`];
  if (marks > 0) parts.push(`${marks} ${marks === 1 ? "mark" : "marks"}`);
  if (grade?.final) parts.push("final grade");
  else if (grade?.target) parts.push("target grade");
  const lost = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0];
  return `Delete "${name}"? Its ${lost} will be removed. Its exams, to-dos, notes and focus history will be kept without a course.`;
}

const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " " };

// Plain text of note HTML: inline formatting tags vanish, other tags become spaces,
// and common entities are decoded.
export function noteText(html) {
  if (typeof html !== "string") return "";
  return html
    .replace(/<\/?(?:b|i|u|s|em|strong|code|span|a|mark|sub|sup)(?:\s[^>]*)?>/gi, "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (entity) => ENTITIES[entity]);
}

const newestFirst = (a, b) => String(b.updatedAt ?? "").localeCompare(String(a.updatedAt ?? ""));

// Notes grouped by course (groups by course name, "No course" last), newest edit first in each.
export function groupNotes(data) {
  const courses = [...(data.courses ?? [])].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  const known = new Set(courses.map((c) => c.id));
  const notes = data.notes ?? [];
  const groups = courses.map((course) => ({ course, notes: notes.filter((n) => n.courseId === course.id) }));
  groups.push({ course: null, notes: notes.filter((n) => !known.has(n.courseId)) });
  return groups
    .filter((g) => g.notes.length > 0)
    .map((g) => ({ course: g.course, notes: [...g.notes].sort(newestFirst) }));
}

// Notes whose title or text contains the query, ignoring case. A blank query returns all.
export function searchNotes(notes, query) {
  const needle = String(query ?? "").trim().toLocaleLowerCase();
  if (!needle) return [...notes];
  return notes.filter((n) =>
    String(n.title ?? "").toLocaleLowerCase().includes(needle) ||
    noteText(n.content).toLocaleLowerCase().includes(needle));
}

// Which note a tab shows. Each tab keeps its own open note: a note this tab just asked for,
// else the one already loaded here, else the saved open note (only matters on first load or
// when the loaded note is gone). Returns null when none of them exists.
export function pickOpenNoteId({ requestedId, loadedId, storedOpenId, notes }) {
  const ids = new Set((notes ?? []).map((n) => n.id));
  return [requestedId, loadedId, storedOpenId].find((id) => id && ids.has(id)) ?? null;
}

// ---- Today ----
const SHORT_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// "15 Dec" and "Tue 15 Dec".
export function dayMonth(date) {
  const d = parseLocalDate(date);
  return `${d.getDate()} ${SHORT_MONTHS[d.getMonth()]}`;
}
export const shortDate = (date) => `${SHORT_DAYS[weekdayIndex(date)]} ${dayMonth(date)}`;

// Whole calendar days from `from` to `to` (both YYYY-MM-DD, valid); DST-safe.
function dayDiff(from, to) {
  const a = parseLocalDate(from), b = parseLocalDate(to);
  return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);
}

// "YYYY-MM-DD" plus `n` days.
export function addDays(date, n) {
  const d = parseLocalDate(date);
  return localDateString(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
}

// Semester weeks run Monday to Sunday: week 1 is the week that holds the start date, so a
// semester ends on a Sunday. Days of week 1 before the start date are still outside.
export function semesterEnd(semester) {
  return addDays(mondayOf(semester.start), semester.weeks * 7 - 1);
}

// True from the start date to the semester's last day, or when there is no semester.
export function inSemester(date, semester) {
  if (!semester) return true;
  if (!parseLocalDate(semester.start) || !Number.isInteger(semester.weeks)) return true;
  return date >= semester.start && date <= semesterEnd(semester);
}

// The date's week number in the semester, or null outside it (or with no semester).
export function semesterWeek(date, semester) {
  if (!semester || !inSemester(date, semester)) return null;
  const number = Math.floor(dayDiff(mondayOf(semester.start), date) / 7) + 1;
  return { number, isBreak: (semester.breaks ?? []).includes(number) };
}

// What the week starting on `monday` is; "outside" only when none of its days are in the semester.
export function weekStatus(monday, semester) {
  if (!semester) return "teaching";
  const week = semesterWeek(addDays(monday, 6), semester); // the Sunday is inside whenever any day is
  return !week ? "outside" : week.isBreak ? "break" : "teaching";
}

export function teachingWeeks(semester) {
  return semester.weeks - (semester.breaks ?? []).length;
}

// How far through the semester `today` is. Breaks count toward the total.
export function semesterProgress(semester, today) {
  const elapsed = dayDiff(semester.start, today);
  if (elapsed < 0) {
    const weeks = Math.ceil(-elapsed / 7);
    return { percent: 0, label: `Starts in ${weeks} week${weeks === 1 ? "" : "s"} · 0% done` };
  }
  const week = semesterWeek(today, semester);
  if (!week) return { percent: 100, label: "Semester complete · 100% done" };
  const percent = Math.round(elapsed / (dayDiff(semester.start, semesterEnd(semester)) + 1) * 100);
  return { percent, label: `Week ${week.number} of ${semester.weeks}${week.isBreak ? " · Break" : ""} · ${percent}% done` };
}

// The classes on one date, by start time: the only place that decides this. `cls` already has the
// one-week day, times and venue; `usual` is the stored class and `usualDate` the date it belongs to.
// status: "usual", "changed" (also when moved here from another day) or "cancelled".
export function classesOn(data, date, semester = data.semester ?? null) {
  const teaching = (d) => inSemester(d, semester) && !semesterWeek(d, semester)?.isBreak;
  const courses = new Map((data.courses ?? []).map((c) => [c.id, c]));
  const classes = (data.classes ?? []).filter((cls) => validTime(cls.start) && validTime(cls.end));
  const changes = (data.classChanges ?? []).filter((x) => (x.date === date || x.newDate === date) && teaching(x.date));
  const weekday = weekdayIndex(date);
  const out = [];
  const add = (cls, usual, usualDate, status) =>
    out.push({ cls, usual, course: courses.get(usual.courseId) ?? null, usualDate, status });

  if (teaching(date)) {
    for (const usual of classes) {
      if (usual.day !== weekday) continue;
      const change = changes.find((x) => x.classId === usual.id && x.date === date);
      if (!change) add(usual, usual, date, "usual");
      else if (change.kind === "cancel") add(usual, usual, date, "cancelled");
    }
  }
  for (const { classId, kind, date: usualDate, newDate, start, end, venue } of changes) {
    const usual = kind === "change" && newDate === date ? classes.find((cls) => cls.id === classId) : null;
    if (usual) add({ ...usual, day: weekday, start, end, venue }, usual, usualDate, "changed");
  }
  return out.sort((a, b) => minutes(a.cls.start) - minutes(b.cls.start));
}

// A weekday class moved to the weekend for one week: shown even when weekends are hidden, or it
// would look lost.
const movedToWeekend = ({ cls, usual, status }) => status === "changed" && cls.day >= 5 && usual.day < 5;

// How many day columns the week starting on `monday` needs.
export function shownDays(data, monday, weekends) {
  if (weekends) return 7;
  for (const day of [6, 5]) if (classesOn(data, addDays(monday, day)).some(movedToWeekend)) return day + 1;
  return 5;
}

// Today's classes by start time, each with its course (or null) and state.
export function todayClasses(data, now, semester) {
  const nowMins = now.getHours() * 60 + now.getMinutes();
  return classesOn(data, localDateString(now), semester).map(({ cls, course, status }) => ({
    cls,
    course,
    state: status === "cancelled" ? "cancelled"
      : nowMins >= minutes(cls.end) ? "done" : nowMins >= minutes(cls.start) ? "now" : "later",
  }));
}

// The class in progress, else the next one today, else "done" (had classes) or "none".
export function currentOrNextClass(data, now, semester) {
  const list = todayClasses(data, now, semester).filter((x) => x.state !== "cancelled");
  if (list.length === 0) return { kind: "none" };
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const current = list.find((x) => x.state === "now");
  const exact = nowMins + now.getSeconds() / 60 + now.getMilliseconds() / 60000;
  if (current) return { kind: "now", cls: current.cls, course: current.course, minutesLeft: Math.ceil(minutes(current.cls.end) - exact) };
  const next = list.find((x) => x.state === "later");
  if (next) return { kind: "next", cls: next.cls, course: next.course, minutesUntil: Math.ceil(minutes(next.cls.start) - exact) };
  return { kind: "done" };
}

// Deadline ascending (no valid deadline last), then title.
const byDeadlineThenTitle = (a, b) => {
  const hasA = Boolean(parseLocalDate(a.deadline)), hasB = Boolean(parseLocalDate(b.deadline));
  if (hasA !== hasB) return hasA ? -1 : 1;
  if (hasA && a.deadline !== b.deadline) return a.deadline < b.deadline ? -1 : 1;
  return String(a.title ?? "").localeCompare(String(b.title ?? ""));
};

// Unfinished to-dos for today: planned > carried over > due soon, each in at most one list.
export function todayLists(data, today) {
  const planned = [], carried = [], dueSoon = [];
  const limit = addDays(today, 2);
  for (const todo of data.todos ?? []) {
    if (todo.done) continue;
    const days = Array.isArray(todo.workDays) ? todo.workDays : [];
    if (days.includes(today)) { planned.push(todo); continue; }
    const past = days.filter((d) => d < today);
    if (past.length > 0 && !days.some((d) => d >= today)) {
      carried.push({ todo, from: past.reduce((a, b) => (b > a ? b : a)) });
      continue;
    }
    if (parseLocalDate(todo.deadline) && todo.deadline <= limit) dueSoon.push(todo);
  }
  planned.sort(byDeadlineThenTitle);
  carried.sort((a, b) => byDeadlineThenTitle(a.todo, b.todo));
  dueSoon.sort(byDeadlineThenTitle);
  return { planned, carried, dueSoon };
}

// Exams from today up to `days` days ahead, nearest first.
export function examsSoon(data, today, days = 14) {
  const out = [];
  for (const exam of data.exams ?? []) {
    if (!parseLocalDate(exam.date)) continue;
    const daysAway = dayDiff(today, exam.date);
    if (daysAway >= 0 && daysAway <= days) out.push({ exam, daysAway });
  }
  return out.sort((a, b) => a.daysAway - b.daysAway || String(a.exam.name ?? "").localeCompare(String(b.exam.name ?? "")));
}

// Minutes of focus sessions that ended on `now`'s local date.
export function focusToday(data, now) {
  const key = localDateString(now);
  let total = 0;
  for (const s of data.focusSessions ?? []) {
    const t = new Date(s.endedAt);
    if (Number.isNaN(t.getTime()) || localDateString(t) !== key) continue;
    total += s.minutes;
  }
  return total;
}

// "due today", "due Fri", "due 3 Jan", "2 days late", or "" without a valid deadline.
export function deadlineLabel(deadline, today) {
  const d = parseLocalDate(deadline);
  if (!d) return "";
  const diff = dayDiff(today, deadline);
  if (diff < 0) return diff === -1 ? "1 day late" : `${-diff} days late`;
  if (diff === 0) return "due today";
  if (diff === 1) return "due tomorrow";
  if (diff <= 6) return `due ${SHORT_DAYS[(d.getDay() + 6) % 7]}`;
  return `due ${d.getDate()} ${SHORT_MONTHS[d.getMonth()]}`;
}

// "planned Tue, Thu" from work days today or later; at most 3 names, then "+N".
export function plannedDaysLabel(todo, today) {
  if (todo.done) return "";
  const days = (todo.workDays ?? []).filter((d) => parseLocalDate(d) && d >= today);
  if (days.length === 0) return "";
  const weekEnd = addDays(addDays(today, -((parseLocalDate(today).getDay() + 6) % 7)), 6);
  const names = days.slice(0, 3).map((d) => {
    const date = parseLocalDate(d);
    const name = SHORT_DAYS[(date.getDay() + 6) % 7];
    return d <= weekEnd ? name : `${name} ${date.getDate()}`;
  });
  return `planned ${names.join(", ")}${days.length > 3 ? ` +${days.length - 3}` : ""}`;
}

// Monday of `today`'s week; the next Monday on a weekend when weekends are hidden.
export function boardStartWeek(today, weekends) {
  const index = (parseLocalDate(today).getDay() + 6) % 7;
  return addDays(today, !weekends && index >= 5 ? 7 - index : -index);
}

// The planner board for the week starting `weekStart`: day columns plus the unplanned tray.
export function boardWeek(data, weekStart, { weekends, today, semester }) {
  const courses = new Map((data.courses ?? []).map((c) => [c.id, c]));
  const todos = data.todos ?? [];
  const exams = data.exams ?? [];
  const days = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(weekStart, i);
    const planned = todos
      .filter((t) => Array.isArray(t.workDays) && t.workDays.includes(date) && (!t.done || t.doneOn === today))
      .sort(byDeadlineThenTitle);
    const due = todos.filter((t) => !t.done && t.deadline === date).sort(byDeadlineThenTitle);
    const dayExams = exams.filter((e) => e.date === date);
    const classes = classesOn(data, date, semester).filter((x) => x.status !== "cancelled");
    if (i >= 5 && !weekends && !classes.some(movedToWeekend) && planned.every((t) => t.done) && due.length === 0 && dayExams.length === 0) continue;
    days.push({
      date,
      isToday: date === today,
      isPast: date < today,
      classes: classes.map(({ cls, course }) => ({ cls, course })),
      todos: planned.map((todo) => ({ todo, done: Boolean(todo.done) })),
      due,
      exams: dayExams,
      busy: planned.filter((t) => !t.done).length >= 4,
    });
  }
  const tray = [];
  for (const todo of todos) {
    if (todo.done) continue;
    const workDays = Array.isArray(todo.workDays) ? todo.workDays : [];
    if (workDays.some((d) => d >= today)) continue;
    const past = workDays.filter((d) => d < today);
    tray.push({ todo, carriedFrom: past.length ? past.reduce((a, b) => (b > a ? b : a)) : null });
  }
  tray.sort((a, b) => byDeadlineThenTitle(a.todo, b.todo));
  return { days, tray };
}

// "Thu 17" for a YYYY-MM-DD date.
export function boardDayLabel(date) {
  const d = parseLocalDate(date);
  return `${SHORT_DAYS[(d.getDay() + 6) % 7]} ${d.getDate()}`;
}

// "This week · 14–18 Dec" from the shown dates (first is the Monday); "Next week", "Last week",
// else "Week", counted from the week holding `today`. Spans months as "28 Dec – 3 Jan".
export function boardHeading(dates, today) {
  const first = parseLocalDate(dates[0]), last = parseLocalDate(dates[dates.length - 1]);
  const offset = Math.round(dayDiff(boardStartWeek(today, true), dates[0]) / 7);
  const name = offset === 0 ? "This week" : offset === 1 ? "Next week" : offset === -1 ? "Last week" : "Week";
  const range = first.getMonth() === last.getMonth() && first.getFullYear() === last.getFullYear()
    ? `${first.getDate()}–${last.getDate()} ${SHORT_MONTHS[last.getMonth()]}`
    : `${first.getDate()} ${SHORT_MONTHS[first.getMonth()]} – ${last.getDate()} ${SHORT_MONTHS[last.getMonth()]}`;
  return `${name} · ${range}`;
}

// The dates among `dates` where an unfinished to-do can get a new work day.
export function planTargets(todo, dates, today) {
  if (!todo || todo.done) return [];
  const planned = Array.isArray(todo.workDays) ? todo.workDays : [];
  return dates.filter((date) => canPlanOn(todo, date, today) && !planned.includes(date));
}

// Numbers for the profile page. Missing lists count as empty.
export function profileStats(data, now) {
  const list = key => Array.isArray(data?.[key]) ? data[key] : [];
  const todos = list("todos");
  const today = localDateString(now);
  let nextExam = null;
  for (const exam of list("exams")) {
    if (!parseLocalDate(exam.date)) continue;
    const daysAway = dayDiff(today, exam.date);
    if (daysAway < 0) continue;
    const name = String(exam.name ?? "");
    if (!nextExam || daysAway < nextExam.daysAway || (daysAway === nextExam.daysAway && name.localeCompare(nextExam.name) < 0)) {
      nextExam = { name, date: exam.date, daysAway };
    }
  }
  return {
    courses: list("courses").length,
    classesPerWeek: list("classes").length,
    todosDone: todos.filter(t => t.done).length,
    todosOpen: todos.filter(t => !t.done).length,
    notes: list("notes").length,
    focusWeekMinutes: focusMinutes({ focusSessions: list("focusSessions") }, { now }),
    focusTotalMinutes: list("focusSessions").reduce((sum, s) => sum + (Number.isFinite(s.minutes) ? s.minutes : 0), 0),
    nextExam
  };
}

// --- Calendar ---------------------------------------------------------------
// Months are "YYYY-MM".
export const monthOf = (date) => date.slice(0, 7);

export function addMonths(month, n) {
  const first = parseLocalDate(`${month}-01`);
  return monthOf(localDateString(new Date(first.getFullYear(), first.getMonth() + n, 1)));
}

// The whole Monday-first weeks that hold a month, as lists of seven dates.
export function monthWeeks(month) {
  const next = `${addMonths(month, 1)}-01`;
  const weeks = [];
  for (let monday = mondayOf(`${month}-01`); monday < next; monday = addDays(monday, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(monday, i)));
  }
  return weeks;
}

// The student's events on a date. Weekly ones keep their weekday, whatever the semester does.
export function eventsOn(data, date) {
  return (data.events ?? []).filter((e) => e.date === date
    || (e.repeatUntil && date > e.date && date <= e.repeatUntil && dayDiff(e.date, date) % 7 === 0));
}

// Everything on one date in the order it is shown: exams, to-dos due, all-day events, classes and
// events by time, then to-dos planned for the day. A to-do due that day isn't listed again as planned.
export function dayItems(data, date) {
  const courses = new Map((data.courses ?? []).map((c) => [c.id, c]));
  const item = (kind, source, title, extra = {}) => ({
    kind, id: source.id, title, course: courses.get(source.courseId) ?? null,
    start: null, end: null, place: "", done: false, cancelled: false, usualDate: null, ...extra,
  });
  const todos = data.todos ?? [];
  const events = eventsOn(data, date).map((e) => item("event", e, e.title, { start: e.start, end: e.end, place: e.place }));
  const classes = classesOn(data, date).map(({ cls, course, usualDate, status }) => item("class", cls, course?.name ?? "Class", {
    start: cls.start, end: cls.end, place: cls.venue || (cls.format === "online" ? "Online" : ""), usualDate, cancelled: status === "cancelled",
  }));
  return [
    ...(data.exams ?? []).filter((e) => e.date === date).map((e) => item("exam", e, e.name)),
    ...todos.filter((t) => t.deadline === date).map((t) => item("due", t, t.title, { done: t.done })),
    ...events.filter((e) => !e.start),
    ...[...events.filter((e) => e.start), ...classes].sort((a, b) => minutes(a.start) - minutes(b.start)),
    ...todos.filter((t) => !t.done && t.deadline !== date && t.workDays.includes(date)).map((t) => item("work", t, t.title)),
  ];
}
