// Courses tab: course list, course form, and the course page (layout A: dashboard).
// All user text goes in through textContent.
import { DAYS, PALETTE, localDateString, parseLocalDate, dateOrdinal, minutes, editedLabel } from "./ui.js";
import { addCourse, updateCourse, deleteCourse } from "./store.js";
import { focusMinutes, nextClass, nextClassLabel, comingUp, deleteCourseMessage, plannedDaysLabel } from "./selectors.js";
import { initMarks, renderMarks } from "./marks.js";
import { openClassForm } from "./timetable.js";
import { openNote, createNote } from "./notes.js";

const NAME_ERRORS = {
  "name-required": "Enter a course name.",
  "name-too-long": "Course names can be up to 120 characters.",
  "name-taken": "You already have a course with that name.",
};

const $ = id => document.getElementById(id);
const listHead = $("courses-list-head");
const list = $("course-list");
const detailHead = $("course-detail-head");
const dash = $("course-dash");
const formPanel = $("course-form-panel");
const form = $("cf-form");
const formError = $("cf-error");
const palette = $("cf-palette");
const itemForm = $("dash-item-form");
const itemError = $("dash-item-error");

let store;
let showToast;
let navigate = () => {};
let data = null;
let currentCourseId = null; // the open course page, or null for the list
let editingCourseId = null; // the course in the form, or null when adding
let selectedColor = PALETTE[0];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function courseById(id) {
  return data.courses.find(course => course.id === id) || null;
}
function coursePath(id) {
  return `#courses/${encodeURIComponent(id)}`;
}
function formatMinutes(total) {
  const hours = Math.floor(total / 60);
  const mins = Math.round(total % 60);
  if (!hours) return `${mins}m`;
  return mins ? `${hours}h ${mins}m` : `${hours}h`;
}
// Today / Tomorrow / weekday within the week, else a short date (exams: days away).
function relativeDay(dateString, kind) {
  const date = parseLocalDate(dateString);
  const days = dateOrdinal(date) - dateOrdinal(new Date());
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days > 1 && days < 7) return new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(date);
  if (kind === "exam") return `${days} days`;
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(date);
}

/* ---------- list ---------- */
function renderList() {
  if (!data.courses.length) {
    const empty = el("div", "course-empty");
    empty.append(
      el("span", "course-empty-icon", "✳"),
      el("p", "course-empty-title", "No courses yet."),
      el("p", "course-empty-copy", "Add your first course, or add a class in the timetable and its course appears here.")
    );
    const actions = el("div", "course-empty-actions");
    const add = el("button", "button button-primary", "+ Add course");
    add.type = "button";
    add.dataset.focusKey = "empty-add";
    add.addEventListener("click", () => openCourseForm());
    const timetable = el("a", "button button-secondary", "Add a class in the timetable");
    timetable.href = "#timetable";
    timetable.dataset.focusKey = "empty-timetable";
    actions.append(add, timetable);
    empty.append(actions);
    list.replaceChildren(empty);
    return;
  }
  const now = new Date();
  const courses = [...data.courses].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  list.replaceChildren(...courses.map(course => {
    const block = el("a", "course-block");
    block.href = coursePath(course.id);
    block.dataset.focusKey = `course:${course.id}`;
    block.style.setProperty("--course-color", course.color);
    block.append(el("span", "course-block-name", course.name));
    if (course.code) block.append(el("span", "course-block-code", course.code));
    const next = nextClass(data, course.id, now);
    const meta = el("span", "course-block-meta");
    meta.append(el("span", "", next ? nextClassLabel({ ...next, cls: { ...next.cls, venue: "" } }, now)
      : data.classes.some(klass => klass.courseId === course.id) ? "No upcoming classes" : "No classes yet"));
    const open = data.todos.filter(todo => todo.courseId === course.id && !todo.done).length;
    meta.append(el("span", "", open ? `${open} open to-do${open === 1 ? "" : "s"}` : "No open to-dos"));
    block.append(meta);
    return block;
  }));
}

/* ---------- course form ---------- */
function renderPalette() {
  palette.replaceChildren(...PALETTE.map((color, index) => {
    const swatch = el("button", "course-color-swatch");
    swatch.type = "button";
    swatch.style.setProperty("--swatch", color);
    const selected = color.toLowerCase() === selectedColor.toLowerCase();
    swatch.setAttribute("role", "radio");
    swatch.setAttribute("aria-label", `Course color ${index + 1} (${color})`);
    swatch.setAttribute("aria-checked", String(selected));
    swatch.tabIndex = selected ? 0 : -1;
    swatch.addEventListener("click", () => { selectedColor = color; renderPalette(); });
    swatch.addEventListener("keydown", event => {
      const delta = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
      if (!delta) return;
      event.preventDefault();
      const nextIndex = (index + delta + PALETTE.length) % PALETTE.length;
      selectedColor = PALETTE[nextIndex];
      renderPalette();
      palette.children[nextIndex].focus();
    });
    return swatch;
  }));
}
function showFormError(message) {
  formError.textContent = message;
  formError.style.display = message ? "block" : "none";
}
function openCourseForm(courseId = null) {
  const course = courseId ? courseById(courseId) : null;
  editingCourseId = course ? course.id : null;
  form.reset();
  showFormError("");
  $("cf-title").textContent = course ? "Edit course" : "Add a course";
  $("cf-submit").textContent = course ? "Save changes" : "Add course";
  if (course) {
    $("cf-name").value = course.name;
    $("cf-code").value = course.code || "";
    $("cf-instructor").value = course.instructor || "";
    $("cf-credits").value = course.credits ?? "";
    $("cf-goal").value = course.focusGoalHours ?? "";
    selectedColor = course.color;
  } else {
    const used = new Set(data.courses.map(item => item.color.toLowerCase()));
    selectedColor = PALETTE.find(color => !used.has(color.toLowerCase())) || PALETTE[data.courses.length % PALETTE.length];
  }
  renderPalette();
  formPanel.hidden = false;
  $("cf-name").focus();
  formPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}
function closeCourseForm() {
  formPanel.hidden = true;
  editingCourseId = null;
}
// Empty -> null; otherwise a number in range, or undefined when invalid.
function optionalNumber(input, valid) {
  const raw = input.value.trim();
  if (raw === "" && !input.validity.badInput) return null;
  const value = Number(raw);
  return raw !== "" && Number.isFinite(value) && valid(value) ? value : undefined;
}
function submitCourseForm(event) {
  event.preventDefault();
  const credits = optionalNumber($("cf-credits"), n => n >= 0 && n <= 30);
  const focusGoalHours = optionalNumber($("cf-goal"), n => n > 0 && n <= 168);
  const fields = {
    name: $("cf-name").value,
    color: selectedColor,
    code: $("cf-code").value,
    instructor: $("cf-instructor").value,
    credits,
    focusGoalHours,
  };
  // Check against a copy first, so a rejected form never writes.
  const probe = store.get();
  const check = editingCourseId ? updateCourse(probe, editingCourseId, fields) : addCourse(probe, fields);
  if (!check.ok) {
    if (check.error === "not-found") { closeCourseForm(); return; }
    showFormError(NAME_ERRORS[check.error] || "Could not save this course.");
    $("cf-name").focus();
    return;
  }
  if (credits === undefined) { showFormError("Credits must be a number from 0 to 30."); $("cf-credits").focus(); return; }
  if (focusGoalHours === undefined) { showFormError("The weekly focus goal must be more than 0 and at most 168 hours."); $("cf-goal").focus(); return; }
  const editing = editingCourseId;
  let newCourseId = null;
  const saved = store.update((draft, { newId, now }) => {
    if (editing) updateCourse(draft, editing, fields);
    else newCourseId = addCourse(draft, fields, { id: newId("c"), now: now() }).course?.id ?? null;
  });
  closeCourseForm();
  if (saved) showToast(editing ? "Course updated" : "Course added");
  if (newCourseId) navigate(coursePath(newCourseId));
}

/* ---------- course page ---------- */
function renderDetail(course) {
  const now = new Date();
  $("course-head").style.setProperty("--course-color", course.color);
  dash.style.setProperty("--course-color", course.color);
  $("course-head-name").textContent = course.name;
  const details = [course.code, course.instructor];
  if (course.credits !== null && course.credits !== undefined) details.push(`${course.credits} credit${course.credits === 1 ? "" : "s"}`);
  const detailText = details.filter(Boolean).join(" · ");
  $("course-head-details").textContent = detailText;
  $("course-head-details").hidden = !detailText;
  const next = nextClass(data, course.id, now);
  $("course-next-tag").textContent = nextClassLabel(next, now);
  $("course-next-tag").hidden = !next;

  // Classes
  const classes = data.classes.filter(klass => klass.courseId === course.id)
    .sort((a, b) => a.day - b.day || minutes(a.start) - minutes(b.start));
  $("dash-classes").replaceChildren(...(classes.length ? classes.map(klass => {
    const row = el("button", "dash-row dash-row-button");
    row.type = "button";
    row.dataset.focusKey = `class:${klass.id}`;
    const type = klass.type === "tutorial" ? "Tutorial" : "Lecture";
    const when = `${DAYS[klass.day].slice(0, 3)} ${klass.start}–${klass.end}`;
    const left = el("span", "dash-row-main");
    left.append(el("span", "dash-row-title", type));
    if (klass.venue) left.append(el("span", "dash-row-sub", klass.venue));
    row.append(left, el("span", "dash-row-when", when));
    row.setAttribute("aria-label", `${type}, ${when}${klass.venue ? `, ${klass.venue}` : ""}. Edit in timetable.`);
    row.addEventListener("click", () => openClassForm({ classId: klass.id }));
    return row;
  }) : [el("p", "dash-empty", "No classes yet.")]));

  // Coming up
  const items = comingUp(data, course.id, localDateString(now));
  $("dash-coming").replaceChildren(...(items.length ? items.map(item => {
    const row = el("div", "dash-row");
    const left = el("span", "dash-row-main dash-row-inline");
    left.append(el("span", `dash-tag dash-tag-${item.kind}`, item.kind === "exam" ? "Exam" : "To-do"), el("span", "dash-row-title", item.title));
    const planned = item.kind === "todo" ? plannedDaysLabel(data.todos.find(todo => todo.id === item.id) || {}, localDateString(now)) : "";
    if (planned) left.append(el("span", "dash-row-sub", planned));
    row.append(left, el("span", "dash-row-when", relativeDay(item.date, item.kind)));
    return row;
  }) : [el("p", "dash-empty", "Nothing coming up.")]));

  renderMarks(data, course);

  // Notes, most recently edited first
  const notes = data.notes.filter(note => note.courseId === course.id)
    .sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
  $("dash-notes").replaceChildren(...(notes.length ? notes.map(note => {
    const row = el("button", "dash-row dash-row-button");
    row.type = "button";
    row.dataset.focusKey = `note:${note.id}`;
    row.append(el("span", "dash-row-title", note.title || "Untitled note"), el("span", "dash-row-when", editedLabel(note.updatedAt)));
    row.addEventListener("click", () => openNote(note.id));
    return row;
  }) : [el("p", "dash-empty", "No notes for this course yet.")]));

  // Focus this week
  const total = focusMinutes(data, { courseId: course.id, now });
  $("dash-focus-total").textContent = formatMinutes(total);
  const goal = course.focusGoalHours;
  $("dash-goal").hidden = !goal;
  if (goal) {
    const percent = Math.round(total / (goal * 60) * 100);
    $("dash-goal-fill").style.width = `${Math.min(100, percent)}%`;
    $("dash-goal-bar").setAttribute("aria-valuenow", String(Math.min(100, percent)));
    $("dash-goal-label").textContent = `${percent}% of your ${goal}h goal`;
  }
}

function resetItemForm() {
  itemForm.reset();
  itemForm.hidden = true;
  $("dash-add-item").hidden = false;
  $("dash-add-item").setAttribute("aria-expanded", "false");
  itemError.style.display = "none";
  updateItemKind();
}
function itemKind() {
  return itemForm.querySelector('input[name="dash-kind"]:checked')?.value === "exam" ? "exam" : "todo";
}
function updateItemKind() {
  const exam = itemKind() === "exam";
  const title = $("dash-item-title");
  title.placeholder = exam ? "Exam name" : "What needs to get done?";
  title.maxLength = exam ? 60 : 100;
  $("dash-item-date").setAttribute("aria-label", exam ? "Exam date" : "Deadline");
  $("dash-item-submit").textContent = exam ? "Add exam" : "Add to-do";
}
function submitItemForm(event) {
  event.preventDefault();
  const kind = itemKind();
  const title = $("dash-item-title").value.trim().slice(0, kind === "exam" ? 60 : 100);
  const date = $("dash-item-date").value;
  if (!title || !parseLocalDate(date)) {
    itemError.textContent = kind === "exam" ? "Add an exam name and date." : "Add a task and a deadline.";
    itemError.style.display = "block";
    return;
  }
  const courseId = currentCourseId;
  const saved = store.update((draft, { newId }) => {
    if (kind === "exam") draft.exams.push({ id: newId("e"), name: title, date, courseId });
    else draft.todos.push({ id: newId("t"), title, deadline: date, done: false, courseId, workDays: [], doneOn: null });
  });
  resetItemForm();
  if (saved) showToast(kind === "exam" ? "Exam countdown added" : "Task added to your list");
}

function render() {
  // Rebuilt rows replace the focused one; put focus back on its replacement afterwards.
  const active = document.activeElement;
  const focusKey = active && (list.contains(active) || dash.contains(active)) ? active.dataset.focusKey : undefined;
  const course = currentCourseId ? courseById(currentCourseId) : null;
  listHead.hidden = Boolean(course);
  list.hidden = Boolean(course);
  detailHead.hidden = !course;
  dash.hidden = !course;
  if (course) renderDetail(course);
  else renderList();
  if (focusKey && !active.isConnected) {
    const again = [...list.querySelectorAll("[data-focus-key]"), ...dash.querySelectorAll("[data-focus-key]")]
      .find(node => node.dataset.focusKey === focusKey && !node.closest("[hidden]"));
    again?.focus({ preventScroll: true });
  }
}

// Called by main.js routing. Returns true when the course page for courseId is shown.
export function showCourses(courseId = null) {
  const course = courseId ? courseById(courseId) : null;
  const target = course ? course.id : null;
  if (target !== currentCourseId) {
    resetItemForm();
    closeCourseForm();
  }
  currentCourseId = target;
  render();
  return Boolean(course);
}

export function init(context) {
  store = context.store;
  showToast = context.showToast;
  navigate = context.navigate;
  data = store.get();
  initMarks(context);

  $("add-course-button").addEventListener("click", () => openCourseForm());
  $("edit-course-button").addEventListener("click", () => openCourseForm(currentCourseId));
  $("cf-cancel").addEventListener("click", closeCourseForm);
  form.addEventListener("submit", submitCourseForm);
  $("delete-course-page-button").addEventListener("click", () => {
    const course = courseById(currentCourseId);
    if (!course) return;
    const count = data.classes.filter(klass => klass.courseId === course.id).length;
    const marks = data.assessments.filter(item => item.courseId === course.id).length;
    const grade = data.courseGrades.find(item => item.courseId === course.id);
    if (!window.confirm(deleteCourseMessage(course.name, count, marks, grade))) return;
    const saved = store.update(draft => { deleteCourse(draft, course.id); });
    navigate("#courses");
    if (saved) showToast("Course deleted");
  });
  $("dash-add-class").addEventListener("click", () => openClassForm({ courseId: currentCourseId }));
  $("dash-new-note").addEventListener("click", () => createNote({ courseId: currentCourseId }));
  $("dash-add-item").addEventListener("click", () => {
    itemForm.hidden = false;
    $("dash-add-item").hidden = true;
    $("dash-add-item").setAttribute("aria-expanded", "true");
    $("dash-item-title").focus();
  });
  $("dash-item-cancel").addEventListener("click", resetItemForm);
  itemForm.querySelectorAll('input[name="dash-kind"]').forEach(radio => radio.addEventListener("change", updateItemKind));
  itemForm.addEventListener("submit", submitItemForm);

  store.subscribe(next => {
    data = next;
    if (editingCourseId && !courseById(editingCourseId)) closeCourseForm();
    if (currentCourseId && !courseById(currentCourseId)) {
      // The open course was deleted (here or in another tab): back to the list.
      currentCourseId = null;
      resetItemForm();
      if (!$("courses-page").hidden && window.location.hash !== "#courses") window.history.replaceState(null, "", "#courses");
    }
    render();
  });
  render();
  setInterval(() => { if (!$("courses-page").hidden) render(); }, 60000);
}
