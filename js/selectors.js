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
