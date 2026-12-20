// The .ics calendar file as text (pure): one weekly series per class inside the semester. Cancelled
// dates and break weeks are left out, and a one-week change is its own event within the series.
import { localDateString, mondayOf, weekdayIndex, minutes } from "./ui.js";
import { addDays, classesOn, semesterEnd } from "./selectors.js";

const DAY_CODES = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];

function icalEscape(value) {
  return value.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}
function foldIcalLine(line) {
  const chunks = [];
  let current = "";
  let byteLength = 0;
  for (const character of line) {
    const size = new TextEncoder().encode(character).length;
    if (byteLength + size > 75) {
      chunks.push(current);
      current = " ";
      byteLength = 1;
    }
    current += character;
    byteLength += size;
  }
  chunks.push(current);
  return chunks.join("\r\n");
}
// Local time with no zone, so a class stays at its time wherever the calendar is opened.
const icalDateTime = (date, time) => `${date.replace(/-/g, "")}T${time.replace(":", "")}00`;

const earlier = (a, b) => (a && b ? (a < b ? a : b) : a || b);
const later = (a, b) => (a > b ? a : b);

// Every class occurrence between two dates (whole weeks), by class and usual date.
function occurrences(data, from, to) {
  const found = new Map();
  for (let date = mondayOf(from); date <= addDays(mondayOf(to), 6); date = addDays(date, 1)) {
    for (const entry of classesOn(data, date)) found.set(`${entry.usual.id}/${entry.usualDate}`, { ...entry, date });
  }
  return found;
}

// now: Date. endDate: "YYYY-MM-DD" or null. Classes with no dates left are counted in `omitted`.
export function buildCalendar(data, { now, endDate = null }) {
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Weekwise//Timetable//EN",
    "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:Weekwise timetable",
    "X-WR-CALDESC:Weekly class timetable exported from Weekwise",
  ];
  const { semester } = data;
  const today = localDateString(now);
  const nowTime = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const last = earlier(endDate, semester && semesterEnd(semester)); // null: the series never ends
  // From this week's Monday: a class whose usual day has passed may have moved to later this week.
  const from = later(mondayOf(today), semester?.start ?? "");
  // An endless series only needs checking as far as there are one-week changes.
  const lastChange = (data.classChanges ?? []).reduce((max, x) => later(max, x.date), addDays(from, 7));
  const to = last ?? lastChange;
  const found = occurrences(data, from, to);

  const courses = new Map(data.courses.map((c) => [c.id, c]));
  const classes = data.classes.filter((cls) => courses.has(cls.courseId))
    .sort((a, b) => a.day - b.day || minutes(a.start) - minutes(b.start));
  let exported = 0;
  let omitted = 0;
  for (const usual of classes) {
    const event = (cls, date, extra) => [
      "BEGIN:VEVENT",
      `UID:${usual.id}@weekwise.app`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${icalDateTime(date, cls.start)}`,
      `DTEND:${icalDateTime(date, cls.end)}`,
      ...extra,
      `SUMMARY:${icalEscape(courses.get(usual.courseId).name)}`,
      `LOCATION:${icalEscape(cls.venue)}`,
      `DESCRIPTION:${icalEscape(`${cls.type === "tutorial" ? "Tutorial" : "Lecture"} · ${cls.format === "online" ? "Online class" : "In-person class"} at ${cls.venue}`)}`,
      "END:VEVENT",
    ];
    let first = null;
    const skipped = [];
    const changed = [];
    const start = addDays(from, (usual.day - weekdayIndex(from) + 7) % 7);
    for (let date = start; first ? date <= to : !last || date <= last; date = addDays(date, 7)) {
      const entry = found.get(`${usual.id}/${date}`) ?? (date > to ? { cls: usual, date, status: "usual" } : null);
      const happens = entry !== null && entry.status !== "cancelled";
      if (!first) {
        if (!happens || entry.date < today || (entry.date === today && entry.cls.start <= nowTime)) continue;
        first = date;
      }
      if (!happens) skipped.push(`EXDATE:${icalDateTime(date, usual.start)}`);
      else if (entry.status === "changed") changed.push({ ...entry, usualDate: date });
    }
    if (!first) { omitted += 1; continue; }
    exported += 1;
    const until = last ? `;UNTIL=${last.replace(/-/g, "")}T235959` : "";
    lines.push(...event(usual, first, [`RRULE:FREQ=WEEKLY;BYDAY=${DAY_CODES[usual.day]}${until}`, ...skipped]));
    for (const { cls, date, usualDate } of changed) {
      lines.push(...event(cls, date, [`RECURRENCE-ID:${icalDateTime(usualDate, usual.start)}`]));
    }
  }
  lines.push("END:VCALENDAR");
  return { text: lines.map(foldIcalLine).join("\r\n") + "\r\n", exported, omitted };
}
