// Pure read helpers over store data. No DOM, no storage.
import { DAYS, minutes, validTime, parseLocalDate } from "./ui.js";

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

// The soonest weekly occurrence of this course's classes starting at or after `now`.
export function nextClass(data, courseId, now) {
  const todayIndex = (now.getDay() + 6) % 7;
  let best = null;
  for (const cls of data.classes ?? []) {
    if (cls.courseId !== courseId || !Number.isInteger(cls.day) || !validTime(cls.start)) continue;
    const mins = minutes(cls.start);
    const daysAhead = (cls.day - todayIndex + 7) % 7;
    let startsAt = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysAhead, Math.floor(mins / 60), mins % 60);
    if (startsAt < now) startsAt = new Date(startsAt.getFullYear(), startsAt.getMonth(), startsAt.getDate() + 7, startsAt.getHours(), startsAt.getMinutes());
    if (!best || startsAt < best.startsAt) best = { cls, startsAt };
  }
  return best;
}

// "Next class in 45m" / "Next class in 2h" (today) / "Next class Thu 14:00", plus " · venue".
export function nextClassLabel(next, now) {
  if (!next) return "";
  const { cls, startsAt } = next;
  const sameDay = startsAt.toDateString() === now.toDateString();
  const minsAway = Math.ceil((startsAt - now) / 60000);
  const when = sameDay && minsAway < 60 ? `in ${minsAway}m`
    : sameDay ? `in ${Math.floor(minsAway / 60)}h`
    : `${DAYS[cls.day].slice(0, 3)} ${cls.start}`;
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

// The confirm text shown before deleting a course with `count` classes.
export function deleteCourseMessage(name, count) {
  const noun = count === 1 ? "class" : "classes";
  return `Delete "${name}"? Its ${count} ${noun} will be removed. Its exams, to-dos, notes and focus history will be kept without a course.`;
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
