// Calendar tab: the month, the chosen day's list, and the form for events, exams and to-dos.
// Rendering and input only; what is on a date comes from selectors.js. User text goes in through
// textContent or value.
import { el, showError, fillSelect } from "./dom.js";
import { localDateString, parseLocalDate, formatTime } from "./ui.js";
import { monthOf, addMonths, monthWeeks, addDays, dayItems, semesterWeek, semesterEnd } from "./selectors.js";
import { addEvent, updateEvent, deleteEvent, setTodoDone } from "./store.js";
import { openClassForm } from "./timetable.js";

const HIDDEN_KEY = "weekwise-calendar-hidden-v1";
const FILTERS = ["class", "exam", "todo", "event"];
const filterOf = { class: "class", exam: "exam", due: "todo", work: "todo", event: "event" };
const KIND_LABEL = { class: "Class", exam: "Exam", due: "To-do due", work: "Planned to-do", event: "Event" };
const NOUN = { event: "event", exam: "exam", todo: "to-do" };
const TITLE_MAX = { event: 120, exam: 60, todo: 100 };
const TITLE_HINT = { event: "e.g. Chess club", exam: "e.g. Calculus final", todo: "What needs to get done?" };
const MAX_IN_CELL = 3;
const ERRORS = {
  "name-required": "Give it a title.",
  "name-too-long": "Use a shorter title.",
  "invalid-date": "Choose a date.",
  "invalid-time": "Set a start time first, or leave both times empty for all day.",
  "end-before-start": "The end time must be after the start time.",
  "invalid-repeat": "Choose a last date on or after the event's date.",
  "not-found": "This event was deleted somewhere else. Close the form to carry on.",
};
const $ = (id) => document.getElementById(id);

let store, showToast, navigate, savePreference;
let selected = null; // the chosen date
let month = null; // the month on screen
let hidden = new Set();
let formKind = null; // "event" | "exam" | "todo" while the form is open
let editingId = null; // the event being edited

const todayKey = () => localDateString(new Date());
const format = (date, options) => new Intl.DateTimeFormat(undefined, options).format(parseLocalDate(date));
const longDate = (date) => format(date, { weekday: "long", day: "numeric", month: "long" });
const shown = (items) => items.filter((item) => !hidden.has(filterOf[item.kind]));
// "10am", "2:30pm": short enough for a month cell.
const shortTime = (time) => formatTime(time).replace(":00", "").replace(" ", "").toLowerCase();
const isBreak = (data, date) => Boolean(semesterWeek(date, data.semester)?.isBreak);

function colour(node, item) {
  if (item.course?.color) node.style.setProperty("--row-color", item.course.color);
}
function mark(item) {
  if (item.kind === "exam") return "★";
  if (item.kind === "due") return item.done ? "☑" : "☐";
  if (item.kind === "work") return "✎";
  return item.start ? shortTime(item.start) : "";
}

// ---------- month ----------
function dayCell(data, date, today) {
  const items = shown(dayItems(data, date));
  const cell = el("button", "cal-day");
  cell.type = "button";
  cell.dataset.date = date;
  cell.tabIndex = date === selected ? 0 : -1;
  cell.setAttribute("aria-pressed", String(date === selected));
  if (date === today) cell.setAttribute("aria-current", "date");
  cell.classList.toggle("is-outside", monthOf(date) !== month);
  const breakDay = isBreak(data, date);
  cell.classList.toggle("is-break", breakDay);
  const count = items.length ? `${items.length} ${items.length === 1 ? "item" : "items"}` : "nothing on";
  cell.setAttribute("aria-label", [longDate(date), date === today ? "today" : "", breakDay ? "break week" : "", count].filter(Boolean).join(", "));

  const head = el("span", "cal-day-head");
  head.append(el("span", "cal-day-number", String(Number(date.slice(8)))));
  if (breakDay && parseLocalDate(date).getDay() === 1) head.append(el("span", "cal-break-tag", "Break week"));
  const list = el("span", "cal-day-items");
  const visible = items.length > MAX_IN_CELL + 1 ? items.slice(0, MAX_IN_CELL) : items;
  for (const item of visible) {
    const chip = el("span", `cal-item cal-${item.kind}`);
    chip.classList.toggle("is-off", item.done || item.cancelled);
    colour(chip, item);
    const symbol = mark(item);
    if (symbol) chip.append(el("span", "cal-item-mark", symbol));
    chip.append(el("span", "cal-item-title", item.title));
    list.append(chip);
  }
  if (items.length > visible.length) {
    const more = el("span", "cal-more", `+${items.length - visible.length}`);
    more.append(el("span", "cal-more-word", " more"));
    list.append(more);
  }
  cell.append(head, list);
  return cell;
}

function renderMonth(data) {
  const grid = $("cal-days");
  const hadFocus = grid.contains(document.activeElement);
  const today = todayKey();
  $("cal-month").textContent = format(`${month}-01`, { month: "long", year: "numeric" });
  grid.replaceChildren(...monthWeeks(month).flat().map((date) => dayCell(data, date, today)));
  // With the chosen day in another month, the first of this one can be reached by keyboard.
  if (!grid.querySelector('[tabindex="0"]')) grid.querySelector(`[data-date="${month}-01"]`).tabIndex = 0;
  if (hadFocus) grid.querySelector('[tabindex="0"]').focus({ preventScroll: true });
}

// ---------- the chosen day ----------
function openItem(item) {
  if (item.kind === "event") { openForm("event", item.id); return; }
  if (item.kind === "class") { openClassForm({ classId: item.id, date: item.usualDate }); return; }
  navigate("#study-hub");
  $(item.kind === "exam" ? "exams-heading" : "todos-heading").scrollIntoView({ block: "start" });
}

function dayRow(item) {
  const row = el("div", `today-row cal-row cal-row-${item.kind}`);
  row.classList.toggle("is-off", item.done || item.cancelled);
  colour(row, item);
  const key = `${item.kind}:${item.id}`;
  if (item.kind === "due" || item.kind === "work") {
    const check = el("input", "today-check");
    check.type = "checkbox";
    check.checked = item.done;
    check.dataset.focusKey = `check:${item.id}`;
    check.setAttribute("aria-label", `Mark "${item.title}" ${item.done ? "not done" : "done"}`);
    check.addEventListener("change", () => {
      const done = check.checked;
      if (!save((d) => setTodoDone(d, item.id, done, todayKey())).ok) { render(); return; }
      if (done) showToast("Marked done", { actionLabel: "Undo", onAction: () => save((d) => setTodoDone(d, item.id, false, todayKey())) });
    });
    row.append(check);
  }
  const open = el("button", "today-row-main today-row-link");
  open.type = "button";
  open.dataset.focusKey = key;
  open.append(el("span", "today-row-title", item.title));
  const when = item.start ? formatTime(item.start) + (item.end ? ` – ${formatTime(item.end)}` : "") : item.kind === "event" ? "All day" : "";
  const course = item.kind === "class" ? "" : item.course?.name;
  open.append(el("span", "today-row-sub", [item.cancelled ? "Cancelled" : KIND_LABEL[item.kind], when, item.place, course].filter(Boolean).join(" · ")));
  open.addEventListener("click", () => openItem(item));
  row.append(open);
  return row;
}

function renderDay(data) {
  const list = $("cal-day-list");
  const focusKey = list.contains(document.activeElement) ? document.activeElement.dataset.focusKey : null;
  const week = semesterWeek(selected, data.semester);
  $("cal-day-title").textContent = longDate(selected);
  $("cal-day-note").textContent = [selected === todayKey() ? "Today" : "", week ? `Week ${week.number}` : "", week?.isBreak ? "Break week" : ""].filter(Boolean).join(" · ");
  const all = dayItems(data, selected);
  const items = shown(all);
  list.replaceChildren(...items.map(dayRow));
  if (!items.length) list.append(el("p", "today-none", all.length ? "Nothing to show" : "Nothing on this day"));
  if (all.length > items.length) list.append(el("p", "cal-hidden-note", `${all.length - items.length} hidden by the filters`));
  if (focusKey) ([...list.querySelectorAll("[data-focus-key]")].find((n) => n.dataset.focusKey === focusKey) ?? $("cal-day-title")).focus({ preventScroll: true });
}

function render() {
  const data = store.get();
  renderMonth(data);
  renderDay(data);
  const course = $("cal-course");
  const value = data.courses.some((c) => c.id === course.value) ? course.value : "";
  fillSelect(course, [["", "No course"], ...data.courses.map((c) => [c.id, c.name])], value);
}

// Shows `date`. A new item being added follows along; an event being edited keeps its own date.
function choose(date) {
  selected = date;
  month = monthOf(date);
  if (formKind && !editingId) $("cal-date").value = date;
  render();
}

// ---------- form ----------
// Runs a store operation that answers { ok, error }.
function save(operation) {
  let result = { ok: false };
  const saved = store.update((draft, opts) => { result = operation(draft, opts); });
  // Other failed saves are reported by main.js.
  if (!saved && store.isReadOnly()) showToast("This data was saved by a newer version, so changes can't be saved.");
  return { ...result, ok: Boolean(saved && result.ok) };
}

function showRepeat() {
  $("cal-until-field").hidden = !$("cal-repeat").checked;
}

function openForm(kind, eventId = null) {
  const event = eventId ? store.get().events.find((e) => e.id === eventId) : null;
  formKind = kind;
  editingId = event?.id ?? null;
  $("cal-form").reset();
  $("cal-form-title").textContent = event ? "Edit event" : `Add ${kind === "todo" ? "a to-do" : `an ${NOUN[kind]}`}`;
  $("cal-submit").textContent = event ? "Save changes" : `Add ${NOUN[kind]}`;
  $("cal-title").maxLength = TITLE_MAX[kind];
  $("cal-title").placeholder = TITLE_HINT[kind];
  $("cal-date-label").textContent = kind === "todo" ? "Due date" : "Date";
  $("cal-event-fields").hidden = kind !== "event";
  $("cal-delete").hidden = !event;
  $("cal-delete").textContent = event?.repeatUntil ? "Delete every week" : "Delete";
  $("cal-title").value = event?.title ?? "";
  $("cal-date").value = event?.date ?? selected;
  $("cal-start").value = event?.start ?? "";
  $("cal-end").value = event?.end ?? "";
  $("cal-place").value = event?.place ?? "";
  $("cal-course").value = event?.courseId ?? "";
  $("cal-repeat").checked = Boolean(event?.repeatUntil);
  $("cal-until").value = event?.repeatUntil ?? "";
  showRepeat();
  showError($("cal-error"), "");
  $("cal-form").hidden = false;
  $("cal-add").hidden = true;
  $("cal-title").focus({ preventScroll: true });
  $("cal-form").scrollIntoView({ block: "nearest" });
}

function closeForm() {
  formKind = editingId = null;
  $("cal-form").hidden = true;
  $("cal-add").hidden = false;
}

function submitForm(event) {
  event.preventDefault();
  const kind = formKind;
  const problem = (error) => showError($("cal-error"), ERRORS[error] ?? "Could not save.");
  const title = $("cal-title").value.trim();
  const date = $("cal-date").value;
  const courseId = $("cal-course").value || null;
  // A half-typed time reads as empty; don't quietly save it as all day.
  if (kind === "event" && ($("cal-start").validity.badInput || $("cal-end").validity.badInput)) {
    showError($("cal-error"), "Finish typing the time, or clear it.");
    return;
  }
  let operation;
  if (kind === "event") {
    const repeats = $("cal-repeat").checked;
    if (repeats && !$("cal-until").value) { problem("invalid-repeat"); return; }
    const fields = { title, date, courseId, start: $("cal-start").value, end: $("cal-end").value, place: $("cal-place").value,
      repeatUntil: repeats ? $("cal-until").value : null };
    operation = (d, { newId }) => (editingId ? updateEvent(d, editingId, fields) : addEvent(d, fields, { id: newId("v") }));
  } else {
    if (!title) { problem("name-required"); return; }
    if (!parseLocalDate(date)) { problem("invalid-date"); return; }
    operation = (d, { newId }) => {
      if (kind === "exam") d.exams.push({ id: newId("e"), name: title, date, courseId });
      else d.todos.push({ id: newId("t"), title, deadline: date, done: false, courseId, workDays: [], doneOn: null });
      return { ok: true };
    };
  }
  const result = save(operation);
  if (!result.ok) { problem(result.error); return; }
  showToast(editingId ? "Event saved" : `${NOUN[kind][0].toUpperCase()}${NOUN[kind].slice(1)} added`);
  closeForm();
  if (hidden.has(kind)) setHidden(kind, false); // what was just added should be seen
  choose(date);
  $("cal-day-title").focus({ preventScroll: true });
}

function deleteEditing() {
  const event = store.get().events.find((e) => e.id === editingId);
  if (event && !save((d) => deleteEvent(d, event.id)).ok) return;
  closeForm();
  $("cal-day-title").focus({ preventScroll: true });
  if (event) showToast("Event deleted", { actionLabel: "Undo", onAction: () => save((d) => addEvent(d, event, { id: event.id })) });
}

// ---------- filters, keys and start-up ----------
function setHidden(filter, hide) {
  if (hide) hidden.add(filter);
  else hidden.delete(filter);
  $(`cal-show-${filter}`).checked = !hide;
  savePreference(HIDDEN_KEY, [...hidden].join(","));
}

const KEY_STEPS = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
function moveByKey(event) {
  const cell = event.target.closest(".cal-day");
  if (!cell || !KEY_STEPS[event.key] || event.ctrlKey || event.metaKey || event.altKey) return;
  event.preventDefault();
  choose(addDays(cell.dataset.date, KEY_STEPS[event.key]));
}

const pageShown = () => !$("calendar-page").hidden;

export function showCalendar() {
  if (!selected) { selected = todayKey(); month = monthOf(selected); }
  render();
}

export function openCalendarDay(date) {
  closeForm();
  selected = date;
  month = monthOf(date);
  navigate("#calendar");
}

export function init(context) {
  ({ store, showToast, navigate, savePreference } = context);
  hidden = new Set((context.readPreference(HIDDEN_KEY) || "").split(",").filter((f) => FILTERS.includes(f)));
  for (const filter of FILTERS) {
    const box = $(`cal-show-${filter}`);
    box.checked = !hidden.has(filter);
    box.addEventListener("change", () => { setHidden(filter, !box.checked); render(); });
  }
  $("cal-prev").addEventListener("click", () => { month = addMonths(month, -1); render(); });
  $("cal-next").addEventListener("click", () => { month = addMonths(month, 1); render(); });
  $("cal-today").addEventListener("click", () => choose(todayKey()));
  $("cal-days").addEventListener("click", (event) => {
    const cell = event.target.closest(".cal-day");
    if (cell) choose(cell.dataset.date);
  });
  $("cal-days").addEventListener("keydown", moveByKey);
  $("cal-add-main").addEventListener("click", () => openForm("event"));
  for (const kind of ["event", "exam", "todo"]) $(`cal-add-${kind}`).addEventListener("click", () => openForm(kind));
  $("cal-repeat").addEventListener("change", () => {
    showRepeat();
    const { semester } = store.get();
    const end = semester ? semesterEnd(semester) : "";
    if ($("cal-repeat").checked && !$("cal-until").value && end >= $("cal-date").value) $("cal-until").value = end;
  });
  $("cal-form").addEventListener("submit", submitForm);
  $("cal-cancel").addEventListener("click", () => { closeForm(); $("cal-day-title").focus({ preventScroll: true }); });
  $("cal-delete").addEventListener("click", deleteEditing);
  store.subscribe((_, meta) => {
    if (meta.source === "switch") closeForm(); // another account's data: the open event isn't in it
    if (pageShown()) render();
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && pageShown()) render(); });
}
