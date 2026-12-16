import { test } from "node:test";
import assert from "node:assert/strict";
import { weekBounds, focusMinutes, nextClass, nextClassLabel, comingUp, deleteCourseMessage } from "../js/selectors.js";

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

// 2026-12-14 is a Monday; 2026-12-16 a Wednesday.
const classData = {
  classes: [
    { id: "k1", courseId: "A", type: "lecture", format: "physical", venue: "", day: 0, start: "10:00", end: "11:30" },
    { id: "k2", courseId: "A", type: "tutorial", format: "physical", venue: "Room 5", day: 3, start: "14:00", end: "15:00" },
    { id: "k3", courseId: "B", type: "lecture", format: "physical", venue: "", day: 2, start: "11:00", end: "12:00" },
  ],
};

test("nextClass: Wednesday 10:30 picks Thursday 14:00 over last Monday", () => {
  const next = nextClass(classData, "A", new Date(2026, 11, 16, 10, 30));
  assert.equal(next.cls.id, "k2");
  assert.equal(next.startsAt.getTime(), new Date(2026, 11, 17, 14, 0).getTime());
});

test("nextClass: Monday 09:00 picks Monday 10:00 the same day", () => {
  const next = nextClass(classData, "A", new Date(2026, 11, 14, 9, 0));
  assert.equal(next.cls.id, "k1");
  assert.equal(next.startsAt.getTime(), new Date(2026, 11, 14, 10, 0).getTime());
});

test("nextClass: a class starting exactly now counts; after it starts, next week", () => {
  assert.equal(nextClass(classData, "A", new Date(2026, 11, 14, 10, 0)).startsAt.getTime(), new Date(2026, 11, 14, 10, 0).getTime());
  assert.equal(nextClass(classData, "A", new Date(2026, 11, 17, 14, 1)).startsAt.getTime(), new Date(2026, 11, 21, 10, 0).getTime());
});

test("nextClass: null when the course has no classes", () => {
  assert.equal(nextClass(classData, "Z", new Date(2026, 11, 16)), null);
  assert.equal(nextClass({}, "A", new Date(2026, 11, 16)), null);
});

test("nextClassLabel: minutes within the hour, hours today, else day and time", () => {
  const now = new Date(2026, 11, 14, 9, 15);
  assert.equal(nextClassLabel(nextClass(classData, "A", now), now), "Next class in 45m");
  const early = new Date(2026, 11, 17, 11, 30);
  assert.equal(nextClassLabel(nextClass(classData, "A", early), early), "Next class in 2h · Room 5");
  const wed = new Date(2026, 11, 16, 10, 30);
  assert.equal(nextClassLabel(nextClass(classData, "A", wed), wed), "Next class Thu 14:00 · Room 5");
  const tue = new Date(2026, 11, 15, 12, 0);
  const onlyMon = { classes: [classData.classes[0]] };
  assert.equal(nextClassLabel(nextClass(onlyMon, "A", tue), tue), "Next class Mon 10:00");
  assert.equal(nextClassLabel(null, tue), "");
});

test("comingUp: hides done to-dos and past exams, sorts by date then kind", () => {
  const data = {
    todos: [
      { id: "t1", title: "Problem set 4", deadline: "2026-12-18", done: false, courseId: "A" },
      { id: "t2", title: "Done already", deadline: "2026-12-20", done: true, courseId: "A" },
      { id: "t3", title: "Other course", deadline: "2026-12-18", done: false, courseId: "B" },
      { id: "t4", title: "Same day", deadline: "2027-01-12", done: false, courseId: "A" },
      { id: "t5", title: "Overdue", deadline: "2026-12-10", done: false, courseId: "A" },
    ],
    exams: [
      { id: "e1", name: "Midterm", date: "2027-01-12", courseId: "A" },
      { id: "e2", name: "Quiz past", date: "2026-12-01", courseId: "A" },
      { id: "e3", name: "Today quiz", date: "2026-12-16", courseId: "A" },
    ],
  };
  assert.deepEqual(comingUp(data, "A", "2026-12-16"), [
    { kind: "exam", id: "e3", title: "Today quiz", date: "2026-12-16" },
    { kind: "todo", id: "t1", title: "Problem set 4", date: "2026-12-18" },
    { kind: "exam", id: "e1", title: "Midterm", date: "2027-01-12" },
    { kind: "todo", id: "t4", title: "Same day", date: "2027-01-12" },
  ]);
});

test("deleteCourseMessage: singular for one class, plural otherwise", () => {
  const tail = "Its exams, to-dos, notes and focus history will be kept without a course.";
  assert.equal(deleteCourseMessage("Calc", 0), `Delete "Calc"? Its 0 classes will be removed. ${tail}`);
  assert.equal(deleteCourseMessage("Calc", 1), `Delete "Calc"? Its 1 class will be removed. ${tail}`);
  assert.equal(deleteCourseMessage("Calc", 2), `Delete "Calc"? Its 2 classes will be removed. ${tail}`);
});
