import { test } from "node:test";
import assert from "node:assert/strict";
import { weekBounds, focusMinutes } from "../js/selectors.js";

test("weekBounds: Sunday belongs to the week starting the previous Monday", () => {
  const { start, end } = weekBounds(new Date(2026, 11, 20, 23, 59));
  assert.equal(start.getTime(), new Date(2026, 11, 14).getTime());
  assert.equal(end.getTime(), new Date(2026, 11, 21).getTime());
});

test("weekBounds: Monday 00:00 starts a new week", () => {
  const { start } = weekBounds(new Date(2026, 11, 21, 0, 0));
  assert.equal(start.getTime(), new Date(2026, 11, 21).getTime());
});

test("focusMinutes counts only sessions ended this week, by course or overall", () => {
  const data = {
    focusSessions: [
      { id: "f1", courseId: "A", minutes: 25, endedAt: new Date(2026, 11, 20, 23, 30).toISOString() },
      { id: "f2", courseId: "A", minutes: 25, endedAt: new Date(2026, 11, 21, 9, 0).toISOString() },
      { id: "f3", courseId: "B", minutes: 10, endedAt: new Date(2026, 11, 22, 9, 0).toISOString() },
      { id: "f4", courseId: null, minutes: 5, endedAt: "garbage" },
    ],
  };
  const now = new Date(2026, 11, 23, 12, 0);
  assert.equal(focusMinutes(data, { courseId: "A", now }), 25);
  assert.equal(focusMinutes(data, { now }), 35);
  assert.equal(focusMinutes(data, { courseId: "B", now }), 10);
});
