// Timetable: week grid, class form, semester progress, PDF print and .ics export.
import { DAYS, PALETTE, localDateString, parseLocalDate, minutes, formatTime, validTime, validColor, mondayOf } from "./ui.js";
import { ensureCourse, setSemester, cancelOccurrence, changeOccurrence, restoreOccurrence } from "./store.js";
import { addDays, classesOn, dayMonth, semesterEnd, semesterProgress, shortDate, shownDays, teachingWeeks, weekStatus } from "./selectors.js";
import { buildCalendar } from "./ical.js";

const weekendStorageKey = "weekwise-weekends-v1";

const courseColorPicker = document.getElementById("course-color-picker");
const courseFormat = document.getElementById("course-format");
const venueLabel = document.getElementById("venue-label");
const calendarEndInput = document.getElementById("calendar-end-date");
const semesterStartInput = document.getElementById("semester-start");
const semesterWeeksInput = document.getElementById("semester-weeks");
const calendarBody = document.getElementById("calendar-body");
const headings = document.getElementById("day-headings");
const form = document.getElementById("course-form");
const error = document.getElementById("form-error");
const courseName = document.getElementById("course-name");
const courseOptions = document.getElementById("course-options");
const courseType = document.getElementById("course-type");
const courseVenue = document.getElementById("course-venue");
const courseDay = document.getElementById("course-day");
const courseStart = document.getElementById("course-start");
const courseEnd = document.getElementById("course-end");
const occurrencePanel = document.getElementById("occurrence-panel");
const occurrenceForm = document.getElementById("occurrence-form");
const occurrenceDay = document.getElementById("occurrence-day");
const occurrenceStart = document.getElementById("occurrence-start");
const occurrenceEnd = document.getElementById("occurrence-end");
const occurrenceVenue = document.getElementById("occurrence-venue");
const occurrenceError = document.getElementById("occurrence-error");
const weekendToggle = document.getElementById("weekend-toggle");

let showToast;
let setSaveStatus;
let savePreference;
let store;
let navigate = () => {};
let data = null;
let editingId = null;
let editingDate = null; // the usual date of the tapped class, for the "This week" section; null when opened without one
let weekOffset = 0;
let selectedCourseColor = PALETTE[0];

// Semester dates live in the store (they sync); with none saved the form shows this week and 16 weeks.
function loadSemesterSettings() {
  const today = new Date();
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7));
  return data?.semester ?? { start: localDateString(monday), weeks: 16, breaks: [] };
}
function showSemesterSettings() {
  const settings = loadSemesterSettings();
  if (document.activeElement !== semesterStartInput) semesterStartInput.value = settings.start;
  if (document.activeElement !== semesterWeeksInput) semesterWeeksInput.value = String(settings.weeks);
}
function saveSemesterSettings() {
  const settings = { start: semesterStartInput.value, weeks: Number(semesterWeeksInput.value) };
  if (!parseLocalDate(settings.start) || !Number.isInteger(settings.weeks) || settings.weeks < 1 || settings.weeks > 52) return;
  store.update(d => { setSemester(d, settings); }); // the store's notice redraws; a failed save toasts there too
}
// Classes joined with their course's name and colour, in timetable order.
function classViews() {
  const byId = new Map(data.courses.map(course => [course.id, course]));
  return data.classes
    .filter(klass => byId.has(klass.courseId))
    .map(klass => ({ ...klass, name: byId.get(klass.courseId).name, color: byId.get(klass.courseId).color }))
    .sort((a, b) => a.day - b.day || minutes(a.start) - minutes(b.start));
}
function selectedColorForName(name, fallback) {
  const normalizedName = name.trim().toLocaleLowerCase();
  return data.courses.find(course => course.name.trim().toLocaleLowerCase() === normalizedName)?.color || fallback;
}
function renderCourseOptions() {
  courseOptions.replaceChildren(...data.courses.map(course => {
    const option = document.createElement("option");
    option.value = course.name;
    return option;
  }));
}
function renderColorPicker() {
  courseColorPicker.replaceChildren();
  PALETTE.forEach((color, index) => {
    const swatch = document.createElement("button");
    swatch.type = "button";
    swatch.className = "course-color-swatch";
    swatch.style.setProperty("--swatch", color);
    swatch.dataset.color = color;
    swatch.setAttribute("role", "radio");
    const selected = color.toLowerCase() === selectedCourseColor.toLowerCase();
    swatch.setAttribute("aria-label", `Course color ${index + 1} (${color})`);
    swatch.setAttribute("aria-checked", String(selected));
    swatch.tabIndex = selected ? 0 : -1;
    swatch.addEventListener("click", () => {
      selectedCourseColor = color;
      renderColorPicker();
    });
    swatch.addEventListener("keydown", event => {
      const delta = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
      if (!delta) return;
      event.preventDefault();
      const nextIndex = (index + delta + PALETTE.length) % PALETTE.length;
      selectedCourseColor = PALETTE[nextIndex];
      renderColorPicker();
      courseColorPicker.children[nextIndex].focus();
    });
    courseColorPicker.appendChild(swatch);
  });
}
function chooseCourseColor(color) {
  selectedCourseColor = validColor(color) ? color : PALETTE[0];
  renderColorPicker();
}
function weekDate(dayIndex) {
  const now = new Date();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7) + weekOffset * 7);
  monday.setDate(monday.getDate() + dayIndex);
  return monday;
}
function renderSemesterProgress() {
  const { percent, label } = semesterProgress(loadSemesterSettings(), localDateString(new Date()));
  document.getElementById("semester-progress-fill").style.width = `${percent}%`;
  document.getElementById("semester-progress").setAttribute("aria-valuenow", String(percent));
  document.getElementById("semester-progress-label").textContent = label;
}
// One chip per semester week; pressed means it is a break.
function renderBreakWeeks() {
  const semester = loadSemesterSettings();
  const box = document.getElementById("break-weeks");
  const focused = box.contains(document.activeElement) ? document.activeElement.dataset.week : null;
  const first = mondayOf(semester.start);
  box.replaceChildren(...Array.from({ length: semester.weeks }, (_, i) => {
    const week = i + 1;
    const isBreak = semester.breaks.includes(week);
    const monday = addDays(first, i * 7);
    const label = `Week ${week}, ${dayMonth(monday)} – ${dayMonth(addDays(monday, 6))}${isBreak ? ", break" : ""}`;
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "break-chip";
    chip.dataset.week = String(week);
    chip.textContent = String(week);
    chip.title = label;
    chip.setAttribute("aria-label", label);
    chip.setAttribute("aria-pressed", String(isBreak));
    chip.addEventListener("click", () => toggleBreak(week));
    return chip;
  }));
  if (focused) box.querySelector(`[data-week="${focused}"]`)?.focus({ preventScroll: true });
  const teaching = teachingWeeks(semester);
  document.getElementById("teaching-weeks").textContent = `${teaching} teaching week${teaching === 1 ? "" : "s"}`;
}
function toggleBreak(week) {
  const { start, weeks, breaks } = loadSemesterSettings();
  const next = breaks.includes(week) ? breaks.filter(n => n !== week) : [...breaks, week];
  if (next.length >= weeks) { showToast("At least one week needs classes."); return; }
  store.update(d => { setSemester(d, { start, weeks, breaks: next }); });
}
function renderWeek() {
  const courses = classViews();
  const monday = localDateString(weekDate(0));
  const visibleDayCount = shownDays(data, monday, weekendToggle.checked);
  const days = Array.from({ length: visibleDayCount }, (_, day) => classesOn(data, addDays(monday, day)).filter(entry => entry.course));
  const status = weekStatus(monday, data.semester);
  const firstDate = weekDate(0);
  const lastDate = weekDate(visibleDayCount - 1);
  const dateFormat = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
  const dayNumberFormat = new Intl.DateTimeFormat(undefined, { day: "numeric" });
  document.getElementById("week-label").textContent = `${dateFormat.format(firstDate)} – ${dateFormat.format(lastDate)}`;
  const columnsStyle = `57px repeat(${visibleDayCount}, minmax(105px, 1fr))`;
  headings.style.gridTemplateColumns = columnsStyle;
  headings.style.setProperty("--visible-day-count", visibleDayCount);
  calendarBody.style.gridTemplateColumns = columnsStyle;
  calendarBody.style.setProperty("--visible-day-count", visibleDayCount);
  document.querySelector(".timetable").style.minWidth = `${57 + visibleDayCount * 105}px`;
  headings.innerHTML = '<div></div>' + DAYS.slice(0, visibleDayCount).map((day, index) => {
    const date = weekDate(index);
    const isToday = date.toDateString() === new Date().toDateString();
    return `<div class="day-heading${isToday ? " today" : ""}">${day}<strong>${dayNumberFormat.format(date)}</strong></div>`;
  }).join("");
  calendarBody.querySelectorAll(".day-column").forEach(column => column.remove());
  const timeColumn = document.getElementById("time-column");
  timeColumn.innerHTML = Array.from({ length: 12 }, (_, i) => {
    const hour = i + 8;
    return `<div class="time-label">${hour < 12 ? hour + " AM" : hour === 12 ? "12 PM" : (hour - 12) + " PM"}</div>`;
  }).join("");
  for (let day = 0; day < visibleDayCount; day++) {
    const column = document.createElement("div");
    column.className = "day-column";
    column.dataset.day = String(day);
    if (weekDate(day).toDateString() === new Date().toDateString()) column.classList.add("today");
    // Cancelled classes first, so a class moved into that slot lies on top.
    const entries = [...days[day]].sort((a, b) => (b.status === "cancelled") - (a.status === "cancelled"));
    entries.forEach(({ cls, usual, usualDate, course: owner, status: state }, index) => {
      const course = { ...cls, name: owner.name, color: owner.color };
      const start = minutes(course.start);
      const end = minutes(course.end);
      const pixelsPerMinute = 56 / 60;
      const top = (start - 8 * 60) * pixelsPerMinute;
      const height = (end - start) * pixelsPerMinute;
      const color = course.color;
      const card = document.createElement("button");
      card.type = "button";
      card.className = "course-card" + (height < 58 ? " compact" : "") + (height < 42 ? " tiny" : "")
        + (state === "usual" ? "" : ` is-${state}`);
      card.style.cssText = `--course-start-offset:${start - 8 * 60};--course-duration:${end - start};--course-bg:color-mix(in srgb, ${color} 27%, var(--paper));--course-color:${color};--course-text:var(--ink)`;
      card.style.animationDelay = `${index * 35}ms`;
      const beneath = entries.slice(0, index).filter(({ cls: other }) => start < minutes(other.end) && end > minutes(other.start)).length;
      card.style.setProperty("--stack", String(beneath));
      card.dataset.courseId = course.id;
      const formatLabel = course.format === "online" ? "Online" : "In person";
      const typeLabel = course.type === "tutorial" ? "Tutorial" : "Lecture";
      const tagLabel = { cancelled: "Cancelled", changed: "This week only" }[state];
      card.setAttribute("aria-label", `${course.name}, ${typeLabel}, ${formatLabel}, ${course.start} to ${course.end}, ${course.venue}${tagLabel ? `, ${tagLabel}` : ""}. Select to edit.`);
      card.innerHTML = `<div class="course-name"></div><div class="course-meta"></div>`;
      card.querySelector(".course-name").textContent = course.name;
      card.querySelector(".course-meta").textContent = `${typeLabel} · ${formatLabel} · ${formatTime(course.start)} – ${formatTime(course.end)} · ${course.venue}`;
      if (tagLabel) {
        const tag = document.createElement("span");
        tag.className = "course-tag";
        tag.textContent = tagLabel;
        card.prepend(tag);
      }
      card.addEventListener("click", () => editCourse(usual.id, usualDate));
      column.appendChild(card);
    });
    calendarBody.appendChild(column);
  }
  renderWeekBanner(status);
  calendarBody.querySelector(".empty-state")?.remove();
  if (status === "teaching" && days.every(entries => entries.length === 0)) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.innerHTML = `<div><span>✳</span>${courses.length && !weekendToggle.checked ? "Your weekday schedule is clear.<br>Weekend classes are hidden." : "Your week is wide open.<br>Add a class to get started."}</div>`;
    calendarBody.appendChild(empty);
  }
  document.getElementById("course-count").textContent = String(courses.length);
  const totalMinutes = courses.reduce((total, course) => total + minutes(course.end) - minutes(course.start), 0);
  document.getElementById("hours-count").textContent = `${Math.floor(totalMinutes / 60)}h${totalMinutes % 60 ? ` ${totalMinutes % 60}m` : ""}`;
}
// A break week, or a week outside the semester dates, shows no classes: say why.
function renderWeekBanner(status) {
  const banner = document.getElementById("week-banner");
  banner.hidden = status === "teaching";
  const lines = [];
  if (status !== "teaching") {
    const title = document.createElement("strong");
    title.textContent = status === "break" ? "Break week" : "Outside semester";
    lines.push(title);
  }
  if (status === "outside") {
    const last = semesterEnd(data.semester);
    lines.push(`Your semester runs ${dayMonth(data.semester.start)} – ${dayMonth(last)} ${last.slice(0, 4)}. Change the dates under Semester progress.`);
  }
  banner.replaceChildren(...lines);
}
// The tapped class as it stands in its week, or null when it no longer falls on that date.
function currentOccurrence() {
  if (!editingId || !editingDate) return null;
  for (let i = 0; i < 7; i++) {
    const date = addDays(mondayOf(editingDate), i);
    const entry = classesOn(data, date).find(({ usual, usualDate }) => usual.id === editingId && usualDate === editingDate);
    if (entry) return { ...entry, date };
  }
  return null;
}
function renderOccurrence() {
  const entry = currentOccurrence();
  if (!entry) { editingDate = null; showOccurrenceForm(false); }
  occurrencePanel.hidden = !entry;
  document.getElementById("every-week-title").hidden = !entry;
  if (!entry) return;
  const { cls, status, date } = entry;
  document.getElementById("occurrence-title").textContent = `This week (${shortDate(editingDate)})`;
  document.getElementById("occurrence-status").textContent = status === "cancelled" ? "Cancelled this week."
    : status === "changed" ? `This week only: ${shortDate(date)}, ${formatTime(cls.start)} – ${formatTime(cls.end)} · ${cls.venue}`
    : "As usual this week.";
  document.getElementById("occurrence-cancel").hidden = status === "cancelled";
  document.getElementById("occurrence-restore").hidden = status === "usual";
  document.getElementById("occurrence-venue-label").textContent = cls.format === "online" ? "Platform or meeting link" : "Venue";
}
function showOccurrenceForm(open) {
  occurrenceForm.hidden = !open;
  document.getElementById("occurrence-change").setAttribute("aria-expanded", String(open));
  occurrenceError.style.display = "none";
  const entry = open ? currentOccurrence() : null;
  if (!entry) return;
  const monday = mondayOf(editingDate);
  occurrenceDay.replaceChildren(...Array.from({ length: weekendToggle.checked || entry.cls.day >= 5 ? 7 : 5 }, (_, i) => {
    const option = document.createElement("option");
    option.value = addDays(monday, i);
    option.textContent = shortDate(option.value);
    return option;
  }));
  occurrenceDay.value = entry.date;
  occurrenceStart.value = entry.cls.start;
  occurrenceEnd.value = entry.cls.end;
  occurrenceVenue.value = entry.cls.venue;
  occurrenceDay.focus();
}
// Saves a one-week change, then keeps the keyboard in the section.
function updateOccurrence(mutator, message) {
  if (!currentOccurrence()) return;
  const id = editingId, date = editingDate;
  let result = null;
  const saved = store.update(draft => { result = mutator(draft, id, date); });
  if (!result?.ok) { if (result) showToast("That change could not be saved."); return; }
  showOccurrenceForm(false);
  document.getElementById("occurrence-title").focus();
  if (saved) showToast(message);
}
function timeError(start, end) {
  if (!validTime(start) || !validTime(end) || minutes(end) <= minutes(start)) return "The end time must be later than the start time.";
  if (minutes(start) < 8 * 60 || minutes(end) > 20 * 60) return "Choose times between 8:00 AM and 8:00 PM.";
  return "";
}
function saveOccurrence(event) {
  event.preventDefault();
  const entry = currentOccurrence();
  if (!entry) return;
  const newDate = occurrenceDay.value, start = occurrenceStart.value, end = occurrenceEnd.value, venue = occurrenceVenue.value.trim();
  let problem = venue ? timeError(start, end)
    : entry.cls.format === "online" ? "Add an online platform or meeting link to continue." : "Add a venue to continue.";
  if (!problem && classesOn(data, newDate).some(({ cls, usual, status }) => usual.id !== editingId && status !== "cancelled" &&
    minutes(start) < minutes(cls.end) && minutes(end) > minutes(cls.start))) problem = "This class overlaps another class on that day.";
  if (problem) {
    occurrenceError.textContent = problem;
    occurrenceError.style.display = "block";
    return;
  }
  updateOccurrence((draft, id, date) => changeOccurrence(draft, id, date, { newDate, start, end, venue }), "Class changed for this week");
}
function resetForm() {
  document.getElementById("form-close").hidden = true;
  editingId = null;
  editingDate = null;
  renderOccurrence();
  form.reset();
  courseStart.value = "09:00";
  courseEnd.value = "10:00";
  chooseCourseColor(PALETTE[0]);
  updateVenueField();
  document.getElementById("form-title").textContent = "Add a class";
  document.getElementById("submit-button").innerHTML = 'Add to timetable <span class="button-icon">↗</span>';
  document.getElementById("delete-course-button").hidden = true;
  error.style.display = "none";
}
// `date`: the usual date of the tapped class; without one the "This week" section stays hidden.
function editCourse(id, date = null) {
  const course = classViews().find(item => item.id === id);
  if (!course) return;
  if (course.day >= 5 && !weekendToggle.checked) {
    weekendToggle.checked = true;
    savePreference(weekendStorageKey, "true");
    updateWeekendOptions();
    renderWeek();
  }
  editingId = id;
  editingDate = date;
  showOccurrenceForm(false);
  renderOccurrence();
  courseName.value = course.name;
  courseType.value = course.type || "lecture";
  courseVenue.value = course.venue;
  courseDay.value = String(course.day);
  courseStart.value = course.start;
  courseEnd.value = course.end;
  courseFormat.value = course.format || "physical";
  chooseCourseColor(course.color);
  updateVenueField();
  document.getElementById("form-title").textContent = "Edit class";
  document.getElementById("submit-button").innerHTML = 'Save changes <span class="button-icon">↗</span>';
  document.getElementById("delete-course-button").hidden = false;
  document.getElementById("form-close").hidden = false;
  error.style.display = "none";
  if (date) {
    document.getElementById("occurrence-title").focus({ preventScroll: true });
    const below = window.matchMedia("(max-width: 1150px)").matches;
    (below ? document.querySelector(".form-panel") : occurrencePanel).scrollIntoView({ behavior: "smooth", block: below ? "start" : "nearest" });
    return;
  }
  courseName.focus();
  if (window.matchMedia("(max-width: 760px)").matches) document.querySelector(".form-panel").scrollIntoView({ behavior: "smooth", block: "center" });
}
// Opens the class form on the Timetable tab: editing a class, or a new class for a course. With
// `date`, the class's usual date, that week is shown with its one-week options.
export function openClassForm({ classId, courseId, date } = {}) {
  navigate("#timetable");
  if (date) {
    const monday = day => parseLocalDate(mondayOf(day));
    weekOffset = Math.round((monday(date) - monday(localDateString(new Date()))) / (7 * 86400000));
    renderWeek();
    editCourse(classId, date);
    return;
  }
  if (classId && data.classes.some(klass => klass.id === classId)) {
    editCourse(classId);
  } else {
    resetForm();
    const course = data.courses.find(item => item.id === courseId);
    if (course) {
      courseName.value = course.name;
      chooseCourseColor(course.color);
    }
    (course ? courseVenue : courseName).focus();
  }
  if (window.matchMedia("(max-width: 1150px)").matches) document.querySelector(".form-panel").scrollIntoView({ behavior: "smooth", block: "center" });
}
function updateWeekendOptions() {
  [...courseDay.options].forEach(option => {
    if (Number(option.value) >= 5) {
      option.disabled = !weekendToggle.checked;
      option.textContent = weekendToggle.checked ? DAYS[Number(option.value)] : `${DAYS[Number(option.value)]} (enable weekends)`;
    }
  });
}
function updateVenueField() {
  const online = courseFormat.value === "online";
  venueLabel.textContent = online ? "Platform or meeting link" : "Venue";
  courseVenue.placeholder = online ? "e.g. Zoom · course.example.edu" : "e.g. Arts Building · 204";
}
function exportCalendar() {
  if (calendarEndInput.value && !parseLocalDate(calendarEndInput.value)) {
    showToast("Choose a valid calendar export end date.");
    return;
  }
  const { text, exported, omitted } = buildCalendar(data, { now: new Date(), endDate: calendarEndInput.value || null });
  if (!exported) {
    showToast("No upcoming classes to export.");
    return;
  }
  const blob = new Blob([text], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "weekwise-timetable.ics";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(omitted
    ? `Calendar exported; ${omitted} ${omitted === 1 ? "class has" : "classes have"} no dates left to export.`
    : "Recurring calendar file exported");
}

export function init(context) {
  showToast = context.showToast;
  setSaveStatus = context.setSaveStatus;
  savePreference = context.savePreference;
  store = context.store;
  navigate = context.navigate;
  data = store.get();
  weekendToggle.checked = context.readPreference(weekendStorageKey) === "true";
  showSemesterSettings();

  form.addEventListener("submit", event => {
    event.preventDefault();
    const name = courseName.value.trim();
    const type = courseType.value === "tutorial" ? "tutorial" : "lecture";
    const venue = courseVenue.value.trim();
    const format = courseFormat.value === "online" ? "online" : "physical";
    const color = selectedCourseColor;
    const day = Number(courseDay.value);
    const start = courseStart.value;
    const end = courseEnd.value;
    if (!name || !venue) {
      error.textContent = format === "online" ? "Add a course name and online platform or meeting link to continue." : "Add a course name and venue to continue.";
      error.style.display = "block";
      return;
    }
    const badTime = timeError(start, end);
    if (badTime) {
      error.textContent = badTime;
      error.style.display = "block";
      return;
    }
    if (!Number.isInteger(day) || day < 0 || day >= DAYS.length || (day >= 5 && !weekendToggle.checked)) {
      error.textContent = "Enable weekends before scheduling a Saturday or Sunday class.";
      error.style.display = "block";
      return;
    }
    const overlapping = data.classes.some(course => course.id !== editingId && course.day === day &&
      minutes(start) < minutes(course.end) && minutes(end) > minutes(course.start));
    if (overlapping) {
      error.textContent = "This class overlaps another class on that day.";
      error.style.display = "block";
      return;
    }
    const wasEditing = Boolean(editingId);
    // One-week changes belong to the old day's dates, so the store drops them when the day changes.
    const changes = data.classChanges.filter(change => change.classId === editingId).length;
    if (changes && data.classes.find(klass => klass.id === editingId)?.day !== day &&
      !window.confirm(`This also removes ${changes} one-week change${changes === 1 ? "" : "s"}. Save anyway?`)) return;
    let nameRejected = false;
    const saved = store.update((draft, { newId, now }) => {
      const courseId = ensureCourse(draft, name, color, { id: newId("c"), now: now() });
      if (!courseId) { nameRejected = true; return; }
      draft.courses.find(course => course.id === courseId).color = color;
      const fields = { courseId, type, venue, format, day, start, end };
      const existing = wasEditing ? draft.classes.find(klass => klass.id === editingId) : null;
      if (existing) Object.assign(existing, fields);
      else draft.classes.push({ id: newId("k"), ...fields });
    });
    if (nameRejected) {
      error.textContent = "Course names must be 1 to 120 characters.";
      error.style.display = "block";
      return;
    }
    resetForm();
    if (saved) showToast(wasEditing ? "Class updated" : "Class added to your week");
  });
  courseName.addEventListener("input", () => {
    const matchingColor = selectedColorForName(courseName.value, "");
    if (matchingColor) chooseCourseColor(matchingColor);
  });
  weekendToggle.addEventListener("change", () => {
    updateWeekendOptions();
    savePreference(weekendStorageKey, String(weekendToggle.checked));
    renderWeek();
  });
  courseFormat.addEventListener("change", updateVenueField);
  document.getElementById("occurrence-cancel").addEventListener("click", () => updateOccurrence(cancelOccurrence, "Class cancelled for this week"));
  document.getElementById("occurrence-restore").addEventListener("click", () => updateOccurrence(restoreOccurrence, "Usual class restored"));
  document.getElementById("occurrence-change").addEventListener("click", () => showOccurrenceForm(occurrenceForm.hidden));
  occurrenceForm.addEventListener("submit", saveOccurrence);
  document.getElementById("form-close").addEventListener("click", () => {
    resetForm();
    document.getElementById("form-title").focus({ preventScroll: true });
  });
  [semesterStartInput, semesterWeeksInput].forEach(input => input.addEventListener("change", saveSemesterSettings));
  document.getElementById("previous-week").addEventListener("click", () => { weekOffset--; renderWeek(); });
  document.getElementById("next-week").addEventListener("click", () => { weekOffset++; renderWeek(); });
  document.getElementById("today-button").addEventListener("click", () => { weekOffset = 0; renderWeek(); });
  document.getElementById("clear-button").addEventListener("click", () => {
    if (!data.classes.length) { showToast("Your timetable is already clear"); return; }
    if (!window.confirm("Remove all classes from your timetable? Your courses, exams, to-dos and notes stay.")) return;
    const saved = store.update(draft => { draft.classes = []; });
    resetForm();
    if (saved) showToast("All classes removed");
  });
  document.getElementById("delete-course-button").addEventListener("click", () => {
    const klass = classViews().find(item => item.id === editingId);
    if (!klass || !window.confirm(`Remove this ${klass.type} of "${klass.name}" from your timetable?`)) return;
    const saved = store.update(draft => { draft.classes = draft.classes.filter(item => item.id !== klass.id); });
    resetForm();
    if (saved) showToast("Class removed");
  });
  document.getElementById("export-button").addEventListener("click", () => {
    const previousTitle = document.title;
    document.title = "my-timetable";
    window.addEventListener("afterprint", () => { document.title = previousTitle; }, { once: true });
    window.print();
  });
  document.getElementById("calendar-export-button").addEventListener("click", exportCalendar);

  window.addEventListener("storage", event => {
    if (event.key === weekendStorageKey) {
      weekendToggle.checked = event.newValue === "true";
      updateWeekendOptions();
      renderWeek();
    }
  });
  store.subscribe(next => {
    data = next;
    renderCourseOptions();
    if (editingId && !data.classes.some(klass => klass.id === editingId)) resetForm();
    renderOccurrence();
    showSemesterSettings();
    renderBreakWeeks();
    renderSemesterProgress();
    renderWeek();
  });
  updateWeekendOptions();
  updateVenueField();
  renderColorPicker();
  renderCourseOptions();
  renderWeek();
  renderBreakWeeks();
  renderSemesterProgress();
  setInterval(renderSemesterProgress, 3600000);
}
