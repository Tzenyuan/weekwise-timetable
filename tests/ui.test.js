import test from "node:test";
import assert from "node:assert/strict";
import { PALETTE, DAYS, newId, localDateString, parseLocalDate, minutes, formatTime, validTime, validColor, colorForName, escapeHtml, editedLabel, weekdayIndex, mondayOf } from "../js/ui.js";

test("minutes converts HH:MM to minutes", () => {
  assert.equal(minutes("09:30"), 570);
});

test("localDateString formats local dates as YYYY-MM-DD", () => {
  assert.equal(localDateString(new Date(2026, 11, 7)), "2026-12-07");
});

test("parseLocalDate rejects impossible and malformed dates", () => {
  assert.equal(parseLocalDate("2026-02-30"), null);
  assert.equal(parseLocalDate("2026-2-3"), null);
  assert.equal(parseLocalDate(undefined), null);
  assert.equal(localDateString(parseLocalDate("2026-12-07")), "2026-12-07");
});

test("validColor and validTime", () => {
  assert.equal(validColor("#E36B2C"), true);
  assert.equal(validColor("E36B2C"), false);
  assert.equal(validTime("23:59"), true);
  assert.equal(validTime("24:00"), false);
});

test("escapeHtml escapes &, < and >", () => {
  assert.equal(escapeHtml("<a&b>"), "&lt;a&amp;b&gt;");
});

test("newId returns distinct prefixed ids", () => {
  const a = newId("c");
  const b = newId("c");
  assert.notEqual(a, b);
  assert.ok(a.startsWith("c_") && b.startsWith("c_"));
});

test("formatTime gives 12-hour times", () => {
  assert.equal(formatTime("00:05"), "12:05 AM");
  assert.equal(formatTime("13:30"), "1:30 PM");
});

test("palette, days and colorForName", () => {
  assert.equal(PALETTE.length, 18);
  assert.equal(DAYS.length, 7);
  assert.equal(DAYS[0], "Monday");
  assert.equal(colorForName("Calculus"), colorForName("  calculus "));
  assert.ok(PALETTE.includes(colorForName("Anything")));
});

test("editedLabel: today, yesterday, weekday within a week, else month and day", () => {
  const now = new Date(2026, 11, 16, 12, 0);
  assert.equal(editedLabel(new Date(2026, 11, 16, 0, 5).toISOString(), now), "Today");
  assert.equal(editedLabel(new Date(2026, 11, 15, 23, 59).toISOString(), now), "Yesterday");
  assert.equal(editedLabel(new Date(2026, 11, 12, 9, 0).toISOString(), now), new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(new Date(2026, 11, 12)));
  assert.equal(editedLabel(new Date(2026, 11, 2, 9, 0).toISOString(), now), new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(new Date(2026, 11, 2)));
  assert.equal(editedLabel("", now), "");
  assert.equal(editedLabel("garbage", now), "");
});

test("weekdayIndex and mondayOf use Monday-first weeks", () => {
  assert.equal(weekdayIndex("2026-12-14"), 0);
  assert.equal(weekdayIndex("2026-12-20"), 6);
  assert.equal(mondayOf("2026-12-20"), "2026-12-14");
  assert.equal(mondayOf("2027-01-01"), "2026-12-28");
});
