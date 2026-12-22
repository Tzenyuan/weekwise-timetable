import { test } from "node:test";
import assert from "node:assert/strict";
import { weekBounds, focusMinutes, nextClass, nextClassLabel, comingUp, deleteCourseMessage, noteText, groupNotes, searchNotes, pickOpenNoteId, inSemester, todayClasses, currentOrNextClass, todayLists, examsSoon, focusToday, deadlineLabel, plannedDaysLabel, boardStartWeek, boardWeek, addDays, boardDayLabel, boardHeading, planTargets, profileStats, classesOn, semesterWeek, weekStatus, teachingWeeks, semesterEnd, semesterProgress, shortDate, dayMonth, shownDays, monthOf, addMonths, monthWeeks, eventsOn, dayItems } from "../js/selectors.js";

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
  assert.equal(deleteCourseMessage("Calc", 2, 3), `Delete "Calc"? Its 2 classes and 3 marks will be removed. ${tail}`);
  assert.equal(deleteCourseMessage("Calc", 1, 1), `Delete "Calc"? Its 1 class and 1 mark will be removed. ${tail}`);
  assert.equal(deleteCourseMessage("Calc", 1, 2, { final: { kind: "pass", letter: null }, target: "A" }), `Delete "Calc"? Its 1 class, 2 marks and final grade will be removed. ${tail}`);
  assert.equal(deleteCourseMessage("Calc", 0, 0, { final: null, target: "A" }), `Delete "Calc"? Its 0 classes and target grade will be removed. ${tail}`);
});

test("noteText strips tags and decodes entities, including inside code blocks", () => {
  const text = noteText("<p>a &amp; b</p><pre>x &lt; y</pre>");
  assert.ok(text.includes("a & b"), text);
  assert.ok(text.includes("x < y"), text);
  assert.equal(noteText("<p>&quot;q&quot; &#39;s&#39;&nbsp;&gt;</p>").trim(), "\"q\" 's' >");
  assert.match(noteText("<p>half<b>bold</b><i>ed</i></p><p>next</p>"), /halfbolded\s+next/);
  assert.equal(noteText(""), "");
  assert.equal(noteText(undefined), "");
});

test("groupNotes: course groups by name, newest first, No course last", () => {
  const data = {
    courses: [
      { id: "z", name: "Zoology", color: "#111111" },
      { id: "a", name: "algebra", color: "#222222" },
      { id: "e", name: "Empty", color: "#333333" },
    ],
    notes: [
      { id: "n1", title: "Old Z", courseId: "z", updatedAt: "2026-12-01T10:00:00.000Z" },
      { id: "n2", title: "Loose", courseId: null, updatedAt: "2026-12-10T10:00:00.000Z" },
      { id: "n3", title: "New Z", courseId: "z", updatedAt: "2026-12-05T10:00:00.000Z" },
      { id: "n4", title: "Alg", courseId: "a", updatedAt: "2026-11-01T10:00:00.000Z" },
      { id: "n5", title: "Loose newer", courseId: null, updatedAt: "2026-12-11T10:00:00.000Z" },
    ],
  };
  const groups = groupNotes(data);
  assert.deepEqual(groups.map((g) => g.course?.id ?? null), ["a", "z", null]);
  assert.deepEqual(groups.map((g) => g.notes.map((n) => n.id)), [["n4"], ["n3", "n1"], ["n5", "n2"]]);
  assert.deepEqual(groupNotes({ courses: [], notes: [] }), []);
});

test("searchNotes matches title or text, ignoring case, including code blocks", () => {
  const notes = [
    { id: "n1", title: "Integration", content: "<p>by parts</p>" },
    { id: "n2", title: "Loops", content: '<p>see below</p><pre data-language="python"><code>for Item in BASKET:\n  print(item)</code></pre>' },
    { id: "n3", title: "Basket weaving", content: "" },
  ];
  assert.deepEqual(searchNotes(notes, "basket").map((n) => n.id), ["n2", "n3"]);
  assert.deepEqual(searchNotes(notes, "PRINT(").map((n) => n.id), ["n2"]);
  assert.deepEqual(searchNotes(notes, "  ").map((n) => n.id), ["n1", "n2", "n3"]);
  assert.deepEqual(searchNotes(notes, "").map((n) => n.id), ["n1", "n2", "n3"]);
});

test("pickOpenNoteId: another tab changing openNoteId does not move this tab off its note", () => {
  const notes = [{ id: "a" }, { id: "b" }];
  assert.equal(pickOpenNoteId({ requestedId: null, loadedId: "a", storedOpenId: "b", notes }), "a");
});

test("pickOpenNoteId: a note this tab asked for wins", () => {
  const notes = [{ id: "a" }, { id: "b" }, { id: "c" }];
  assert.equal(pickOpenNoteId({ requestedId: "c", loadedId: "a", storedOpenId: "b", notes }), "c");
});

test("pickOpenNoteId: first load starts from the stored open note", () => {
  const notes = [{ id: "a" }, { id: "b" }];
  assert.equal(pickOpenNoteId({ requestedId: null, loadedId: null, storedOpenId: "b", notes }), "b");
});

test("pickOpenNoteId: skips deleted notes and returns null when nothing fits", () => {
  const notes = [{ id: "b" }];
  assert.equal(pickOpenNoteId({ requestedId: "gone", loadedId: "a", storedOpenId: "b", notes }), "b");
  assert.equal(pickOpenNoteId({ requestedId: null, loadedId: "a", storedOpenId: "x", notes }), null);
  assert.equal(pickOpenNoteId({ requestedId: null, loadedId: null, storedOpenId: null, notes: [] }), null);
});

// ---- Today selectors ----
const C = (id, day, start, end) => ({ id, courseId: "A", type: "Lecture", format: "physical", venue: "", day, start, end });
const dayData = {
  courses: [{ id: "A", name: "Maths", color: "#ff0000" }],
  classes: [C("c1", 2, "09:00", "10:30"), C("c2", 2, "13:00", "14:30"), C("c3", 2, "15:00", "15:45"), C("c4", 3, "10:00", "11:00")],
};
const wed = (h, m) => new Date(2026, 11, 16, h, m);

test("inSemester: null is always inside; start inclusive, end exclusive", () => {
  assert.equal(inSemester("2026-12-16", null), true);
  const sem = { start: "2027-01-04", weeks: 12 };
  assert.equal(inSemester("2027-01-03", sem), false);
  assert.equal(inSemester("2027-01-04", sem), true);
  assert.equal(inSemester("2027-03-28", sem), true);
  assert.equal(inSemester("2027-03-29", sem), false);
});

test("todayClasses: states and order; outside semester is empty; missing course is null", () => {
  const list = todayClasses(dayData, wed(13, 10), null);
  assert.deepEqual(list.map((x) => x.cls.id), ["c1", "c2", "c3"]);
  assert.deepEqual(list.map((x) => x.state), ["done", "now", "later"]);
  assert.equal(list[0].course.id, "A");
  assert.deepEqual(todayClasses(dayData, wed(13, 10), { start: "2027-01-04", weeks: 12 }), []);
  const orphan = { ...dayData, courses: [] };
  assert.equal(todayClasses(orphan, wed(13, 10), null)[0].course, null);
});

test("currentOrNextClass: next, now, done, none", () => {
  const n = currentOrNextClass(dayData, wed(12, 35), null);
  assert.equal(n.kind, "next");
  assert.equal(n.minutesUntil, 25);
  assert.equal(n.cls.id, "c2");
  const now = currentOrNextClass(dayData, wed(13, 10), null);
  assert.equal(now.kind, "now");
  assert.equal(now.minutesLeft, 80);
  assert.deepEqual(currentOrNextClass(dayData, wed(16, 0), null), { kind: "done" });
  assert.deepEqual(currentOrNextClass(dayData, new Date(2026, 11, 18, 10, 0), null), { kind: "none" });
});

const T = (id, o) => ({ id, title: id, deadline: "", done: false, courseId: "A", workDays: [], doneOn: null, ...o });

test("todayLists: planned, carried, dueSoon, priority and exclusions", () => {
  const data = { todos: [
    T("planned", { workDays: ["2026-12-16"], deadline: "2026-12-16" }),
    T("carried", { workDays: ["2026-12-15"] }),
    T("future", { workDays: ["2026-12-15", "2026-12-18"] }),
    T("futureDue", { workDays: ["2026-12-15", "2026-12-18"], deadline: "2026-12-17" }),
    T("soon", { deadline: "2026-12-18" }),
    T("late", { deadline: "2026-12-10" }),
    T("far", { deadline: "2026-12-19" }),
    T("finished", { done: true, workDays: ["2026-12-16"] }),
    T("orphan", { courseId: null, workDays: ["2026-12-16"] }),
    T("badDate", { deadline: "nope" }),
  ] };
  const l = todayLists(data, "2026-12-16");
  assert.deepEqual(l.planned.map((t) => t.id), ["planned", "orphan"]);
  assert.deepEqual(l.carried.map((c) => [c.todo.id, c.from]), [["carried", "2026-12-15"]]);
  assert.deepEqual(l.dueSoon.map((t) => t.id), ["late", "futureDue", "soon"]);
});

test("examsSoon: day 0 and 14 included, 15 and past excluded", () => {
  const data = { exams: [
    { id: "e15", name: "x", date: "2012-12-31", courseId: "A" },
    { id: "e0", name: "x", date: "2026-12-16", courseId: "A" },
    { id: "e14", name: "x", date: "2026-12-30", courseId: "A" },
    { id: "e15b", name: "x", date: "2026-12-31", courseId: "A" },
    { id: "past", name: "x", date: "2026-12-15", courseId: "A" },
  ] };
  const r = examsSoon(data, "2026-12-16");
  assert.deepEqual(r.map((x) => [x.exam.id, x.daysAway]), [["e0", 0], ["e14", 14]]);
});

test("focusToday counts today's local date only", () => {
  const data = { focusSessions: [
    { id: "a", courseId: "A", minutes: 20, endedAt: new Date(2026, 11, 16, 0, 5).toISOString() },
    { id: "b", courseId: "A", minutes: 30, endedAt: new Date(2026, 11, 15, 23, 55).toISOString() },
  ] };
  assert.equal(focusToday(data, wed(12, 0)), 20);
});

test("deadlineLabel", () => {
  const t = "2026-12-16";
  assert.equal(deadlineLabel("", t), "");
  assert.equal(deadlineLabel("bad", t), "");
  assert.equal(deadlineLabel("2026-12-16", t), "due today");
  assert.equal(deadlineLabel("2026-12-17", t), "due tomorrow");
  assert.equal(deadlineLabel("2026-12-18", t), "due Fri");
  assert.equal(deadlineLabel("2026-12-22", t), "due Tue");
  assert.equal(deadlineLabel("2027-01-03", t), "due 3 Jan");
  assert.equal(deadlineLabel("2026-12-15", t), "1 day late");
  assert.equal(deadlineLabel("2026-12-13", t), "3 days late");
});

test("plannedDaysLabel", () => {
  const t = "2026-12-16";
  assert.equal(plannedDaysLabel({ workDays: ["2026-12-15", "2026-12-17", "2026-12-18"] }, t), "planned Thu, Fri");
  assert.equal(plannedDaysLabel({ workDays: ["2026-12-15"] }, t), "");
  assert.equal(plannedDaysLabel({ workDays: ["2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"] }, t), "planned Wed, Thu, Fri +2");
  // later weeks add the day of month; the week runs Monday to Sunday
  assert.equal(plannedDaysLabel({ workDays: ["2026-12-17", "2026-12-29"] }, t), "planned Thu, Tue 29");
  assert.equal(plannedDaysLabel({ workDays: ["2026-12-20", "2026-12-21"] }, t), "planned Sun, Mon 21");
  // done to-dos show no plan
  assert.equal(plannedDaysLabel({ done: true, workDays: ["2026-12-17"] }, t), "");
});

// ---- planner board ----
const todo = (o) => ({ id: o.title, title: o.title, deadline: "", done: false, courseId: null, workDays: [], doneOn: null, ...o });
const opts = (o = {}) => ({ weekends: false, today: "2026-12-16", semester: null, ...o });

test("boardStartWeek: Monday of the week, next Monday on a weekend when weekends are off", () => {
  assert.equal(boardStartWeek("2026-12-19", false), "2026-12-21");
  assert.equal(boardStartWeek("2026-12-19", true), "2026-12-14");
  assert.equal(boardStartWeek("2026-12-16", false), "2026-12-14");
});

test("boardWeek: week across a month and year boundary", () => {
  const { days } = boardWeek({}, "2026-12-28", opts({ today: "2026-12-29" }));
  assert.deepEqual(days.map((d) => d.date), ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01"]);
  assert.deepEqual(days.map((d) => d.isToday), [false, true, false, false, false]);
  assert.deepEqual(days.map((d) => d.isPast), [true, false, false, false, false]);
});

test("boardWeek: weekend day appears when it has a planned to-do, due to-do or exam", () => {
  const planned = boardWeek({ todos: [todo({ title: "a", workDays: ["2026-12-19"] })] }, "2026-12-14", opts());
  assert.equal(planned.days.length, 6);
  assert.equal(planned.days[5].date, "2026-12-19");
  const due = boardWeek({ todos: [todo({ title: "a", deadline: "2026-12-20" })] }, "2026-12-14", opts());
  assert.deepEqual(due.days.map((d) => d.date).slice(5), ["2026-12-20"]);
  const exam = boardWeek({ exams: [{ id: "e", name: "E", date: "2026-12-19", courseId: null }] }, "2026-12-14", opts());
  assert.equal(exam.days.length, 6);
  assert.equal(boardWeek({}, "2026-12-14", opts({ weekends: true })).days.length, 7);
});

test("boardWeek: busy at 4 unfinished planned, finished ones do not count", () => {
  const mk = (n, extra = []) => ({ todos: [...Array(n)].map((_, i) => todo({ title: `t${i}`, workDays: ["2026-12-17"] })).concat(extra) });
  const day = (data) => boardWeek(data, "2026-12-14", opts()).days[3];
  assert.equal(day(mk(4)).busy, true);
  assert.equal(day(mk(3)).busy, false);
  assert.equal(day(mk(3, [todo({ title: "x", workDays: ["2026-12-17"], done: true, doneOn: "2026-12-16" })])).busy, false);
});

test("boardWeek: to-do finished today stays on its day, finished earlier is gone", () => {
  const data = { todos: [
    todo({ title: "today", workDays: ["2026-12-16"], done: true, doneOn: "2026-12-16" }),
    todo({ title: "old", workDays: ["2026-12-16"], done: true, doneOn: "2026-12-15" }),
    todo({ title: "open", workDays: ["2026-12-16"] }),
  ] };
  const d = boardWeek(data, "2026-12-14", opts()).days[2];
  assert.deepEqual(d.todos.map((x) => [x.todo.title, x.done]), [["open", false], ["today", true]]);
});

test("boardWeek: due lists unfinished to-dos by deadline date", () => {
  const data = { todos: [todo({ title: "a", deadline: "2026-12-17" }), todo({ title: "b", deadline: "2026-12-17", done: true })] };
  assert.deepEqual(boardWeek(data, "2026-12-14", opts()).days[3].due.map((t) => t.title), ["a"]);
});

test("boardWeek: tray order and carriedFrom", () => {
  const data = { todos: [
    todo({ title: "none" }),
    todo({ title: "late", deadline: "2026-12-20" }),
    todo({ title: "soon", deadline: "2026-12-17" }),
    todo({ title: "carried", deadline: "2026-12-18", workDays: ["2026-12-14", "2026-12-15"] }),
    todo({ title: "planned", workDays: ["2026-12-16"] }),
    todo({ title: "finished", done: true }),
  ] };
  const { tray } = boardWeek(data, "2026-12-14", opts());
  assert.deepEqual(tray.map((x) => x.todo.title), ["soon", "carried", "late", "none"]);
  assert.deepEqual(tray.map((x) => x.carriedFrom), [null, "2026-12-15", null, null]);
});

test("boardWeek: classes only inside the semester; missing course gives null", () => {
  const data = { courses: [{ id: "c", name: "C", color: "#fff" }], classes: [
    { id: "1", courseId: "gone", day: 2, start: "10:00", end: "11:00" },
    { id: "2", courseId: "c", day: 2, start: "09:00", end: "10:00" },
  ] };
  const wed = boardWeek(data, "2026-12-14", opts()).days[2];
  assert.deepEqual(wed.classes.map((x) => [x.cls.id, x.course?.id ?? null]), [["2", "c"], ["1", null]]);
  const out = boardWeek(data, "2026-12-14", opts({ semester: { start: "2027-01-04", weeks: 10 } }));
  assert.equal(out.days[2].classes.length, 0);
});

test("addDays crosses month and year", () => {
  assert.equal(addDays("2026-12-28", 7), "2027-01-04");
  assert.equal(addDays("2027-01-04", -7), "2026-12-28");
});

test("boardDayLabel", () => {
  assert.equal(boardDayLabel("2026-12-17"), "Thu 17");
  assert.equal(boardDayLabel("2027-01-03"), "Sun 3");
});

test("boardHeading: week name relative to today's week, and the shown range", () => {
  const t = "2026-12-16";
  assert.equal(boardHeading(["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"], t), "This week · 14–18 Dec");
  assert.equal(boardHeading(["2026-12-21", "2026-12-25"], t), "Next week · 21–25 Dec");
  assert.equal(boardHeading(["2026-12-07", "2026-12-11"], t), "Last week · 7–11 Dec");
  assert.equal(boardHeading(["2026-12-28", "2027-01-03"], t), "Week · 28 Dec – 3 Jan");
  // Saturday with weekends hidden: the board opens on next week
  assert.equal(boardHeading(["2026-12-21", "2026-12-25"], "2026-12-19"), "Next week · 21–25 Dec");
  assert.equal(boardHeading(["2026-12-28", "2027-01-01"], "2026-12-30"), "This week · 28 Dec – 1 Jan");
});

test("planTargets: today or later, not after a future deadline, not already planned", () => {
  const dates = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"];
  const t = "2026-12-16";
  assert.deepEqual(planTargets(todo({ title: "a" }), dates, t), ["2026-12-16", "2026-12-17", "2026-12-18"]);
  assert.deepEqual(planTargets(todo({ title: "a", deadline: "2026-12-17", workDays: ["2026-12-16"] }), dates, t), ["2026-12-17"]);
  assert.deepEqual(planTargets(todo({ title: "a", deadline: "2026-12-10" }), dates, t), ["2026-12-16", "2026-12-17", "2026-12-18"]);
  assert.deepEqual(planTargets(todo({ title: "a", done: true }), dates, t), []);
});

test("profileStats: empty data is all zeros and no exam", () => {
  assert.deepEqual(profileStats({ courses: [], classes: [], exams: [], todos: [], notes: [], focusSessions: [] }, new Date(2026, 11, 17, 12)), {
    courses: 0, classesPerWeek: 0, todosDone: 0, todosOpen: 0, notes: 0, focusWeekMinutes: 0, focusTotalMinutes: 0, nextExam: null
  });
});

test("profileStats: counts, focus this week vs total, soonest upcoming exam", () => {
  const data = {
    courses: [{ id: "c1" }, { id: "c2" }],
    classes: [{ id: "k1" }, { id: "k2" }, { id: "k3" }],
    todos: [{ id: "t1", done: true }, { id: "t2", done: false }, { id: "t3", done: false }],
    notes: [{ id: "n1" }],
    focusSessions: [
      { minutes: 25, endedAt: new Date(2026, 11, 16, 10).toISOString() },
      { minutes: 50, endedAt: new Date(2026, 11, 1, 10).toISOString() }
    ],
    exams: [
      { name: "Old", date: "2026-12-01" },
      { name: "Bad", date: "not a date" },
      { name: "Later", date: "2027-01-12" },
      { name: "Today", date: "2026-12-17" }
    ]
  };
  const s = profileStats(data, new Date(2026, 11, 17, 12));
  assert.equal(s.courses, 2);
  assert.equal(s.classesPerWeek, 3);
  assert.equal(s.todosDone, 1);
  assert.equal(s.todosOpen, 2);
  assert.equal(s.notes, 1);
  assert.equal(s.focusWeekMinutes, 25);
  assert.equal(s.focusTotalMinutes, 75);
  assert.deepEqual(s.nextExam, { name: "Today", date: "2026-12-17", daysAway: 0 });
});

// ---- One-week changes and break weeks ----
// Semester: Monday 2026-12-07, 4 weeks, week 3 (21-27 Dec) is a break. k1 is Tuesdays 09:00.
const sem4 = { start: "2026-12-07", weeks: 4, breaks: [3] };
const change = (date, extra = {}) => ({ id: `x-k1-${date}`, classId: "k1", date, kind: "cancel", ...extra });
const toThursday = { kind: "change", newDate: "2026-12-17", start: "08:00", end: "09:00", venue: "B2" };
const weekly = (classChanges = [], semester = sem4) => ({
  courses: [{ id: "A", name: "Maths", color: "#ff0000" }],
  classes: [
    { id: "k1", courseId: "A", type: "lecture", format: "physical", venue: "A1", day: 1, start: "09:00", end: "10:00" },
    { id: "k2", courseId: "A", type: "lecture", format: "physical", venue: "A1", day: 3, start: "10:00", end: "11:00" },
  ],
  classChanges, semester,
});
const brief = (list) => list.map((x) => [x.usual.id, x.status, x.cls.start, x.cls.venue]);

test("classesOn: usual, cancelled, and moved to another day", () => {
  assert.deepEqual(brief(classesOn(weekly(), "2026-12-15")), [["k1", "usual", "09:00", "A1"]]);
  assert.deepEqual(brief(classesOn(weekly([change("2026-12-15")]), "2026-12-15")), [["k1", "cancelled", "09:00", "A1"]]);
  const d = weekly([change("2026-12-15", toThursday)]);
  assert.deepEqual(classesOn(d, "2026-12-15"), []);
  const thursday = classesOn(d, "2026-12-17");
  assert.deepEqual(brief(thursday), [["k1", "changed", "08:00", "B2"], ["k2", "usual", "10:00", "A1"]]);
  assert.equal(thursday[0].usualDate, "2026-12-15");
  assert.equal(thursday[0].cls.day, 3);
  assert.equal(thursday[0].course.name, "Maths");
  assert.deepEqual(brief(classesOn(d, "2026-12-08")), [["k1", "usual", "09:00", "A1"]]);
});

test("classesOn: nothing in a break or outside the semester, even for a changed class; all weeks without a semester", () => {
  const inBreak = change("2026-12-22", { kind: "change", newDate: "2026-12-23", start: "09:00", end: "10:00", venue: "B" });
  assert.deepEqual(classesOn(weekly([inBreak]), "2026-12-22"), []);
  assert.deepEqual(classesOn(weekly([inBreak]), "2026-12-23"), []);
  assert.deepEqual(classesOn(weekly(), "2026-12-01"), []);
  assert.deepEqual(classesOn(weekly(), "2027-01-05"), []);
  assert.equal(classesOn(weekly([], null), "2027-01-05").length, 1);
});

test("classesOn: a class moved to a day of week 1 before the semester start still shows", () => {
  const d = weekly([change("2026-12-08", { kind: "change", newDate: "2026-12-07", start: "09:00", end: "10:00", venue: "B" })],
    { start: "2026-12-08", weeks: 4, breaks: [] });
  assert.deepEqual(brief(classesOn(d, "2026-12-07")), [["k1", "changed", "09:00", "B"]]);
});

test("semester weeks run Monday to Sunday, also for a mid-week start", () => {
  const wed = { start: "2026-09-09", weeks: 14, breaks: [9] };
  assert.equal(inSemester("2026-09-08", wed), false);
  assert.deepEqual(semesterWeek("2026-09-09", wed), { number: 1, isBreak: false });
  assert.deepEqual(semesterWeek("2026-09-14", wed), { number: 2, isBreak: false });
  assert.deepEqual(semesterWeek("2026-11-02", wed), { number: 9, isBreak: true });
  assert.equal(semesterEnd(wed), "2026-12-13");
  assert.equal(semesterWeek("2026-12-14", wed), null);
  assert.equal(teachingWeeks(wed), 13);
});

test("weekStatus: teaching, break, outside, partly inside, no semester", () => {
  assert.equal(weekStatus("2026-12-14", sem4), "teaching");
  assert.equal(weekStatus("2026-12-21", sem4), "break");
  assert.equal(weekStatus("2027-01-04", sem4), "outside");
  assert.equal(weekStatus("2026-09-07", { start: "2026-09-09", weeks: 14, breaks: [] }), "teaching");
  assert.equal(weekStatus("2027-01-04", null), "teaching");
});

test("semesterProgress: the break counts toward the total", () => {
  const s = { start: "2026-09-07", weeks: 14, breaks: [9] };
  assert.deepEqual(semesterProgress(s, "2026-11-04"), { percent: 59, label: "Week 9 of 14 · Break · 59% done" });
  assert.deepEqual(semesterProgress(s, "2026-11-09"), { percent: 64, label: "Week 10 of 14 · 64% done" });
  assert.deepEqual(semesterProgress(s, "2026-09-01"), { percent: 0, label: "Starts in 1 week · 0% done" });
  assert.deepEqual(semesterProgress(s, "2026-12-14"), { percent: 100, label: "Semester complete · 100% done" });
});

test("nextClass skips cancelled classes and breaks, and uses one-week times", () => {
  const monday = new Date(2026, 11, 14, 8, 0);
  assert.equal(nextClass(weekly([change("2026-12-15")]), "A", monday).cls.id, "k2");
  const next = nextClass(weekly([change("2026-12-15", toThursday)]), "A", monday);
  assert.equal(next.startsAt.getTime(), new Date(2026, 11, 17, 8, 0).getTime());
  const afterThursday = new Date(2026, 11, 17, 12, 0);
  const afterBreak = nextClass(weekly(), "A", afterThursday);
  assert.equal(afterBreak.startsAt.getTime(), new Date(2026, 11, 29, 9, 0).getTime());
  assert.equal(nextClassLabel(afterBreak, afterThursday), "Next class Tue 29 Dec 09:00 · A1");
  assert.equal(nextClass(weekly(), "A", new Date(2027, 0, 4)), null);
});

test("Today lists a cancelled class but never calls it now or next; the board leaves it out", () => {
  const d = weekly([change("2026-12-15")]);
  const tuesday = new Date(2026, 11, 15, 8, 30);
  assert.deepEqual(todayClasses(d, tuesday, sem4).map((x) => x.state), ["cancelled"]);
  assert.deepEqual(currentOrNextClass(d, tuesday, sem4), { kind: "none" });
  const { days } = boardWeek(d, "2026-12-14", opts({ semester: sem4 }));
  assert.deepEqual(days.map((day) => day.classes.length), [0, 0, 0, 1, 0]);
});

test("shortDate and dayMonth", () => {
  assert.equal(shortDate("2026-12-15"), "Tue 15 Dec");
  assert.equal(dayMonth("2026-09-07"), "7 Sep");
});

test("a weekday class moved to the weekend shows even when weekends are hidden", () => {
  const saturday = weekly([change("2026-12-15", { kind: "change", newDate: "2026-12-19", start: "09:00", end: "10:00", venue: "B" })]);
  assert.equal(shownDays(saturday, "2026-12-14", false), 6);
  assert.equal(shownDays(saturday, "2026-12-07", false), 5);
  assert.equal(shownDays(saturday, "2026-12-14", true), 7);
  const { days } = boardWeek(saturday, "2026-12-14", opts({ semester: sem4 }));
  assert.deepEqual(days.map((day) => day.date).slice(5), ["2026-12-19"]);
  // A class that is always on the weekend still follows the setting.
  const usual = weekly();
  usual.classes[0].day = 5;
  assert.equal(shownDays(usual, "2026-12-14", false), 5);
});

// ---- Calendar ----
test("monthOf and addMonths cross years", () => {
  assert.equal(monthOf("2026-12-22"), "2026-12");
  assert.equal(addMonths("2026-12", 1), "2027-01");
  assert.equal(addMonths("2027-01", -1), "2026-12");
  assert.equal(addMonths("2026-12", -24), "2024-12");
});

test("monthWeeks: whole Monday-first weeks, 4 to 6 of them", () => {
  const shape = (month) => { const w = monthWeeks(month); return [w.length, w[0][0], w.at(-1)[6]]; };
  assert.deepEqual(shape("2026-12"), [5, "2026-11-30", "2027-01-03"]);
  assert.deepEqual(shape("2027-02"), [4, "2027-02-01", "2027-02-28"]);
  assert.deepEqual(shape("2026-08"), [6, "2026-07-27", "2026-09-06"]);
  assert.ok(monthWeeks("2026-08").every((week) => week.length === 7));
});

test("eventsOn: once, or weekly up to and including the last date", () => {
  const events = [
    { id: "once", title: "Once", date: "2026-12-16", repeatUntil: null },
    { id: "weekly", title: "Weekly", date: "2026-12-16", repeatUntil: "2027-01-06" },
    { id: "offday", title: "Off day", date: "2026-12-16", repeatUntil: "2027-01-05" },
    { id: "summer", title: "Over clock changes", date: "2026-03-01", repeatUntil: "2026-12-31" },
  ];
  const on = (date) => eventsOn({ events }, date).map((e) => e.id);
  assert.deepEqual(on("2026-12-16"), ["once", "weekly", "offday"]);
  assert.deepEqual(on("2026-12-09"), []);
  assert.deepEqual(on("2026-12-17"), []);
  assert.deepEqual(on("2027-01-06"), ["weekly"]);
  assert.deepEqual(on("2027-01-13"), []);
  assert.deepEqual(on("2026-03-29"), ["summer"]);
  assert.deepEqual(on("2026-11-01"), ["summer"]);
  assert.deepEqual(eventsOn({}, "2026-12-16"), []);
});

test("dayItems: exams, due, all-day, then by time, then planned work", () => {
  const date = "2026-12-16"; // Wednesday
  const data = {
    courses: [{ id: "A", name: "Maths", color: "#D94F70" }],
    classes: [{ id: "k1", courseId: "A", type: "lecture", format: "physical", venue: "R1", day: 2, start: "10:00", end: "11:00" },
      { id: "k2", courseId: "A", type: "lecture", format: "online", venue: "", day: 2, start: "15:00", end: "16:00" }],
    classChanges: [{ id: "x-k2-" + date, classId: "k2", date, kind: "cancel" }],
    exams: [{ id: "e1", name: "Final", date, courseId: "A" }, { id: "e2", name: "Other", date: "2026-12-17", courseId: null }],
    todos: [
      { id: "t1", title: "Due and planned", deadline: date, done: false, courseId: null, workDays: [date] },
      { id: "t2", title: "Planned", deadline: "", done: false, courseId: null, workDays: [date] },
      { id: "t3", title: "Done, planned", deadline: "", done: true, courseId: null, workDays: [date] },
      { id: "t4", title: "Done, due", deadline: date, done: true, courseId: null, workDays: [] },
    ],
    events: [{ id: "v1", title: "Gym", date, start: "09:00", end: null, place: "Pool", courseId: null, repeatUntil: null },
      { id: "v2", title: "Holiday", date, start: null, end: null, place: "", courseId: null, repeatUntil: null }],
  };
  const items = dayItems(data, date);
  assert.deepEqual(items.map((i) => `${i.kind}:${i.id}`), ["exam:e1", "due:t1", "due:t4", "event:v2", "event:v1", "class:k1", "class:k2", "work:t2"]);
  assert.equal(items[0].course.name, "Maths");
  assert.deepEqual([items[2].done, items[6].cancelled, items[5].cancelled], [true, true, false]);
  assert.deepEqual([items[5].title, items[5].place, items[5].usualDate, items[6].place], ["Maths", "R1", date, "Online"]);
  assert.deepEqual(dayItems({}, date), []);
});
