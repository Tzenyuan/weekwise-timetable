// Today tab: the day at a glance. Rendering only; the logic lives in selectors.js.
// All user text goes in through textContent.
import { localDateString, parseLocalDate, formatTime } from "./ui.js";
import { setTodoDone } from "./store.js";
import { todayClasses, currentOrNextClass, todayLists, examsSoon, focusToday, deadlineLabel, dayItems } from "./selectors.js";
import { openCalendarDay } from "./calendar.js";
import { initBoard, renderBoard, takeFocusRequest } from "./board.js";

const SHORT_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const $ = id => document.getElementById(id);

let store = null;
let showToast = () => {};
let readPreference = () => null;
let navigate = () => {};
let timer = null;

// Read on every render, never cached, so a page left open past midnight moves to the new day.
const todayKey = () => localDateString(new Date());

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function coursePath(id) { return `#courses/${encodeURIComponent(id)}`; }
function colorStyle(node, course) {
  if (course && course.color) node.style.setProperty("--row-color", course.color);
}
function pluralDays(n) { return n === 1 ? "tomorrow" : `in ${n} days`; }
function venueOf(cls) {
  const venue = typeof cls.venue === "string" ? cls.venue.trim() : "";
  return venue || (cls.format === "online" ? "Online" : "");
}
function classTitle(cls, course) { return (course && course.name) || cls.title || cls.name || "Class"; }
function timeRange(cls) { return `${formatTime(cls.start)} – ${formatTime(cls.end)}`; }

// A row that opens its course page when it has a course, else plain.
function rowShell(course, className) {
  if (!course) return el("div", className);
  const button = el("button", className);
  button.type = "button";
  button.addEventListener("click", () => navigate(coursePath(course.id)));
  return button;
}

function renderNext(data, now, semester) {
  const box = $("today-next");
  box.replaceChildren();
  const info = currentOrNextClass(data, now, semester);
  box.append(el("span", "today-next-tag", info.kind === "now" ? "Now" : "Next"));
  if (info.kind === "done" || info.kind === "none") {
    box.append(el("p", "today-next-line", info.kind === "done" ? "Classes are done for today" : "No classes today"));
    return;
  }
  const row = rowShell(info.course, "today-next-main");
  row.dataset.focusKey = "next";
  row.append(el("strong", "today-next-title", classTitle(info.cls, info.course)));
  const when = info.kind === "now" ? `now · ${info.minutesLeft} min left` : `in ${info.minutesUntil} min`;
  const venue = venueOf(info.cls);
  row.append(el("span", "today-next-detail", [when, timeRange(info.cls), venue].filter(Boolean).join(" · ")));
  box.append(row);
}

function section(id, title) {
  const box = $(id);
  const heading = el("h2", "today-box-title", title);
  heading.tabIndex = -1;
  box.replaceChildren(heading);
  return box;
}

function renderClasses(data, now, semester) {
  const box = section("today-classes", "Today's classes");
  const classes = todayClasses(data, now, semester);
  if (!classes.length) { box.append(el("p", "today-none", "No classes today")); return 0; }
  const rows = el("div", "today-rows");
  for (const { cls, course, state } of classes) {
    const row = rowShell(course, "today-row today-class");
    row.dataset.state = state;
    row.dataset.focusKey = `class:${cls.id}`;
    colorStyle(row, course);
    if (state === "now") row.setAttribute("aria-current", "true");
    row.append(el("span", "today-mark", state === "done" ? "✓" : state === "now" ? "▶" : state === "cancelled" ? "✕" : ""));
    row.append(el("span", "today-row-time", formatTime(cls.start)));
    const main = el("span", "today-row-main");
    main.append(el("span", "today-row-title", classTitle(cls, course)));
    const detail = state === "cancelled" ? "Cancelled" : venueOf(cls);
    if (detail) main.append(el("span", "today-row-sub", detail));
    row.append(main);
    rows.append(row);
  }
  box.append(rows);
  return classes.filter(({ state }) => state !== "cancelled").length;
}

// The student's own events today; the box is only there when there are some.
function renderEvents(data, today) {
  const box = section("today-events", "Today's events");
  const events = dayItems(data, today).filter(item => item.kind === "event");
  box.hidden = !events.length;
  const rows = el("div", "today-rows");
  for (const event of events) {
    const row = el("button", "today-row");
    row.type = "button";
    row.dataset.focusKey = `event:${event.id}`;
    colorStyle(row, event.course);
    row.append(el("span", "today-row-time", event.start ? formatTime(event.start) : "All day"));
    const main = el("span", "today-row-main");
    main.append(el("span", "today-row-title", event.title));
    if (event.place) main.append(el("span", "today-row-sub", event.place));
    row.append(main);
    row.addEventListener("click", () => openCalendarDay(today));
    rows.append(row);
  }
  box.append(rows);
  return events.length;
}

function todoRow(todo, course, label) {
  const row = el("div", "today-row today-todo");
  colorStyle(row, course);
  const check = el("input", "today-check");
  check.type = "checkbox";
  check.dataset.focusKey = `todo-check:${todo.id}`;
  check.checked = Boolean(todo.done);
  check.setAttribute("aria-label", `Mark "${todo.title}" done`);
  check.addEventListener("change", () => {
    const done = check.checked;
    const saved = store.update(d => { setTodoDone(d, todo.id, done, todayKey()); });
    if (saved !== false && done) {
      showToast("Marked done", { actionLabel: "Undo", onAction: () => { store.update(d => { setTodoDone(d, todo.id, false, todayKey()); }); } });
    }
    if (saved === false) {
      // A failed write already toasts through the store subscriber; read-only stores notify nothing.
      if (store.isReadOnly()) showToast("Could not save your changes in this browser.");
      render();
    }
  });
  row.append(check);
  const main = course ? el("button", "today-row-main today-row-link") : el("span", "today-row-main");
  if (course) {
    main.type = "button";
    main.dataset.focusKey = `todo:${todo.id}`;
    main.addEventListener("click", () => navigate(coursePath(course.id)));
  }
  main.append(el("span", "today-row-title", todo.title));
  row.append(main);
  if (label) row.append(el("span", "today-row-when", label));
  return row;
}

function renderLists(data, today) {
  const box = section("today-lists", "Planned & due");
  const courses = new Map(data.courses.map(c => [c.id, c]));
  const lists = todayLists(data, today);
  const groups = [
    ["Planned for today", lists.planned.map(todo => ({ todo, label: deadlineLabel(todo.deadline, today) }))],
    ["Carried over", lists.carried.map(({ todo, from }) => {
      const fromDay = parseLocalDate(from);
      return { todo, label: `from ${SHORT_DAYS[(fromDay.getDay() + 6) % 7]}` };
    })],
    ["Due soon", lists.dueSoon.map(todo => ({ todo, label: deadlineLabel(todo.deadline, today) }))],
  ];
  let count = 0;
  for (const [title, items] of groups) {
    if (!items.length) continue;
    count += items.length;
    box.append(el("h3", "today-group-title", title));
    const rows = el("div", "today-rows");
    for (const { todo, label } of items) rows.append(todoRow(todo, courses.get(todo.courseId) ?? null, label));
    box.append(rows);
  }
  if (!count) box.append(el("p", "today-none", "Nothing planned or due"));
  return count;
}

function renderExams(data, today) {
  const box = section("today-exams", "Exams soon");
  const courses = new Map(data.courses.map(c => [c.id, c]));
  const exams = examsSoon(data, today);
  if (!exams.length) { box.append(el("p", "today-none", "No exams in the next 14 days")); return 0; }
  const rows = el("div", "today-rows");
  for (const { exam, daysAway } of exams) {
    const course = courses.get(exam.courseId) ?? null;
    const row = rowShell(course, "today-row today-exam");
    colorStyle(row, course);
    row.dataset.focusKey = `exam:${exam.id}`;
    const main = el("span", "today-row-main");
    main.append(el("span", "today-row-title", exam.name));
    row.append(main);
    row.append(el("span", "today-row-when", daysAway === 0 ? "today" : pluralDays(daysAway)));
    rows.append(row);
  }
  box.append(rows);
  return exams.length;
}

function renderFocus(data, now) {
  const box = section("today-focus", "Focus today");
  const total = focusToday(data, now);
  const whole = Math.round(total);
  const hours = Math.floor(whole / 60), mins = whole % 60;
  box.append(el("p", "today-focus-total", hours ? `${hours}h ${mins}m` : `${mins}m`));
}

const SECTIONS = ["today-next", "today-classes", "today-events", "today-lists", "today-exams", "today-focus", "today-board"];
const keysIn = box => [...box.querySelectorAll("[data-focus-key]")].map(node => node.dataset.focusKey);
const nodeFor = (box, key) => [...box.querySelectorAll("[data-focus-key]")].find(node => node.dataset.focusKey === key);

// Redraws replace the focused element: remember it and put focus back afterwards.
function render() {
  if (!store) return;
  const active = document.activeElement;
  const box = active && SECTIONS.map($).find(section => section.contains(active));
  const key = box && active.dataset.focusKey;
  const before = box ? keysIn(box) : [];
  draw();
  // A board action names where focus goes next (e.g. the card it just placed).
  const requested = takeFocusRequest();
  const asked = requested && nodeFor($("today-board"), requested);
  if (asked) {
    if (asked !== document.activeElement) asked.focus({ preventScroll: true });
    // Bring it into view, e.g. a card placed in a column scrolled off to the side on a phone.
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    asked.scrollIntoView({ block: "nearest", inline: "nearest", behavior: smooth ? "smooth" : "auto" });
    return;
  }
  if (!box || !key) return;
  const fresh = $(box.id);
  let target = nodeFor(fresh, key);
  if (!target) {
    // Gone (e.g. a ticked to-do): the next item in the same section, else the one before, else the heading.
    const at = before.indexOf(key);
    const order = [...before.slice(at + 1), ...before.slice(0, at).reverse()];
    for (const other of order) { target = nodeFor(fresh, other); if (target) break; }
    target = target || fresh.querySelector(".today-box-title, .board-title");
  }
  if (target && target !== document.activeElement) target.focus({ preventScroll: true });
}

function draw() {
  const now = new Date();
  const today = todayKey();
  const data = store.get();
  const semester = data.semester; // null: no semester limit
  $("today-heading").textContent = new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long" }).format(now);
  renderNext(data, now, semester);
  const classCount = renderClasses(data, now, semester);
  const eventCount = renderEvents(data, today);
  const todoCount = renderLists(data, today);
  const examCount = renderExams(data, today);
  renderFocus(data, now);
  $("today-empty").hidden = Boolean(classCount || eventCount || todoCount || examCount);
  renderBoard(data, { today, semester });
}

const pageShown = () => !$("today-page").hidden;
function startTimer() {
  stopTimer();
  timer = setInterval(() => { if (pageShown()) render(); }, 60000);
}
function stopTimer() {
  if (timer !== null) { clearInterval(timer); timer = null; }
}

export function showToday() { render(); }

export function init(context) {
  store = context.store;
  showToast = context.showToast;
  readPreference = context.readPreference;
  navigate = context.navigate;
  initBoard({ store, showToast, readPreference, navigate, requestRender: render, todayKey });
  // Redraw on store writes only while Today is shown; showToday() redraws when the tab opens.
  store.subscribe(() => { if (pageShown()) render(); });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopTimer();
    else { if (pageShown()) render(); startTimer(); }
  });
  if (!document.hidden) startTimer();
  render();
}
