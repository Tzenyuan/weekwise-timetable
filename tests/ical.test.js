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
