import test from "node:test";
import assert from "node:assert/strict";
import { PALETTE, DAYS, newId, localDateString, parseLocalDate, minutes, formatTime, validTime, validColor, colorForName, escapeHtml } from "../js/ui.js";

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
