// Timetable: week grid, class form, semester progress, PDF print and .ics export.
import { DAYS, PALETTE, localDateString, parseLocalDate, dateOrdinal, minutes, formatTime, validTime, validColor } from "./ui.js";
import { ensureCourse } from "./store.js";

const weekendStorageKey = "weekwise-weekends-v1";
const semesterStorageKey = "weekwise-semester-v1";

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
const weekendToggle = document.getElementById("weekend-toggle");

let showToast;
let setSaveStatus;
let savePreference;
let store;
let navigate = () => {};
let data = null;
let editingId = null;
let weekOffset = 0;
let selectedCourseColor = PALETTE[0];

function loadSemesterSettings() {
  const today = new Date();
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7));
  try {
    const saved = JSON.parse(localStorage.getItem(semesterStorageKey) || "null");
    const start = parseLocalDate(saved?.start);
    const weeks = Number(saved?.weeks);
    return { start: start ? localDateString(start) : localDateString(monday), weeks: Number.isInteger(weeks) && weeks >= 1 && weeks <= 52 ? weeks : 16 };
  } catch (storageError) {
    console.error("Could not load semester settings.", storageError);
    return { start: localDateString(monday), weeks: 16 };
  }
}
function saveSemesterSettings() {
  const settings = { start: semesterStartInput.value, weeks: Number(semesterWeeksInput.value) };
  if (!parseLocalDate(settings.start) || !Number.isInteger(settings.weeks) || settings.weeks < 1 || settings.weeks > 52) return;
  try {
    localStorage.setItem(semesterStorageKey, JSON.stringify(settings));
    setSaveStatus("saved", "Auto-saved");
  } catch (storageError) {
    console.error("Could not save semester settings.", storageError);
    setSaveStatus("error", "Save failed");
    showToast("Could not save your semester settings.");
  }
  renderSemesterProgress();
  renderWeek();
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
  const start = parseLocalDate(semesterStartInput.value);
  const weeks = Number(semesterWeeksInput.value);
  if (!start || !Number.isInteger(weeks) || weeks < 1 || weeks > 52) return;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const elapsedDays = dateOrdinal(today) - dateOrdinal(start);
  const totalDays = weeks * 7;
  const completed = Math.max(0, Math.min(100, Math.round(elapsedDays / totalDays * 100)));
  const elapsedWeeks = Math.max(0, Math.floor(elapsedDays / 7) + 1);
  const label = elapsedDays < 0
    ? `Starts in ${Math.ceil(-elapsedDays / 7)} week${Math.ceil(-elapsedDays / 7) === 1 ? "" : "s"} · 0% done`
    : elapsedDays >= totalDays
      ? "Semester complete · 100% done"
      : `Week ${elapsedWeeks} of ${weeks} · ${completed}% done`;
  document.getElementById("semester-progress-fill").style.width = `${completed}%`;
  document.getElementById("semester-progress").setAttribute("aria-valuenow", String(completed));
  document.getElementById("semester-progress-label").textContent = label;
}
function renderWeek() {
  const courses = classViews();
  const visibleDayCount = weekendToggle.checked ? DAYS.length : 5;
  const visibleCourses = courses.filter(course => course.day < visibleDayCount);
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
    const dayCourses = courses.filter(course => course.day === day);
    dayCourses.forEach(course => {
      const start = minutes(course.start);
      const end = minutes(course.end);
      const pixelsPerMinute = 56 / 60;
      const top = (start - 8 * 60) * pixelsPerMinute;
      const height = (end - start) * pixelsPerMinute;
      const color = course.color;
      const card = document.createElement("button");
      card.type = "button";
      card.className = "course-card" + (height < 58 ? " compact" : "");
      card.style.cssText = `--course-start-offset:${start - 8 * 60};--course-duration:${end - start};--course-bg:color-mix(in srgb, ${color} 27%, var(--paper));--course-color:${color};--course-text:var(--ink)`;
      card.style.animationDelay = `${dayCourses.indexOf(course) * 35}ms`;
      card.dataset.courseId = course.id;
      const formatLabel = course.format === "online" ? "Online" : "In person";
      const typeLabel = course.type === "tutorial" ? "Tutorial" : "Lecture";
      card.setAttribute("aria-label", `${course.name}, ${typeLabel}, ${formatLabel}, ${course.start} to ${course.end}, ${course.venue}. Select to edit.`);
      card.innerHTML = `<div class="course-name"></div><div class="course-meta"></div>`;
      card.querySelector(".course-name").textContent = course.name;
      card.querySelector(".course-meta").textContent = `${typeLabel} · ${formatLabel} · ${formatTime(course.start)} – ${formatTime(course.end)} · ${course.venue}`;
      card.addEventListener("click", () => editCourse(course.id));
      column.appendChild(card);
    });
    calendarBody.appendChild(column);
  }
  if (visibleCourses.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.innerHTML = `<div><span>✳</span>${courses.length && !weekendToggle.checked ? "Your weekday schedule is clear.<br>Weekend classes are hidden." : "Your week is wide open.<br>Add a course to get started."}</div>`;
    calendarBody.appendChild(empty);
  } else {
    const empty = calendarBody.querySelector(".empty-state");
    if (empty) empty.remove();
  }
  document.getElementById("course-count").textContent = String(courses.length);
  const totalMinutes = courses.reduce((total, course) => total + minutes(course.end) - minutes(course.start), 0);
  document.getElementById("hours-count").textContent = `${Math.floor(totalMinutes / 60)}h${totalMinutes % 60 ? ` ${totalMinutes % 60}m` : ""}`;
}
function resetForm() {
  editingId = null;
  form.reset();
  courseStart.value = "09:00";
  courseEnd.value = "10:00";
  chooseCourseColor(PALETTE[0]);
  updateVenueField();
  document.getElementById("form-title").textContent = "Add a course";
  document.getElementById("submit-button").innerHTML = 'Add to timetable <span class="button-icon">↗</span>';
  document.getElementById("delete-course-button").hidden = true;
  error.style.display = "none";
}
function editCourse(id) {
  const course = classViews().find(item => item.id === id);
  if (!course) return;
  if (course.day >= 5 && !weekendToggle.checked) {
    weekendToggle.checked = true;
    savePreference(weekendStorageKey, "true");
    updateWeekendOptions();
    renderWeek();
  }
  editingId = id;
  courseName.value = course.name;
  courseType.value = course.type || "lecture";
  courseVenue.value = course.venue;
  courseDay.value = String(course.day);
  courseStart.value = course.start;
  courseEnd.value = course.end;
  courseFormat.value = course.format || "physical";
  chooseCourseColor(course.color);
  updateVenueField();
  document.getElementById("form-title").textContent = "Edit course";
  document.getElementById("submit-button").innerHTML = 'Save changes <span class="button-icon">↗</span>';
  document.getElementById("delete-course-button").hidden = false;
  error.style.display = "none";
  courseName.focus();
  if (window.matchMedia("(max-width: 760px)").matches) document.querySelector(".form-panel").scrollIntoView({ behavior: "smooth", block: "center" });
}
// Opens the class form on the Timetable tab: editing a class, or a new class for a course.
export function openClassForm({ classId, courseId } = {}) {
  navigate("#timetable");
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
function icalEscape(value) {
  return value.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}
function foldIcalLine(line) {
  const chunks = [];
  let current = "";
  let byteLength = 0;
  for (const character of line) {
    const size = new TextEncoder().encode(character).length;
    if (byteLength + size > 75) {
      chunks.push(current);
      current = " ";
      byteLength = 1;
    }
    current += character;
    byteLength += size;
  }
  chunks.push(current);
  return chunks.join("\r\n");
}
function icalDateTime(date, time) {
  return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}T${time.replace(":", "")}00`;
}
function nextCourseDate(day, start) {
  const now = new Date();
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let daysAhead = (day - ((now.getDay() + 6) % 7) + 7) % 7;
  if (daysAhead === 0 && minutes(start) <= now.getHours() * 60 + now.getMinutes()) daysAhead = 7;
  date.setDate(date.getDate() + daysAhead);
  return date;
}
function exportCalendar() {
  const dayCodes = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];
  const exportEndDate = calendarEndInput.value ? parseLocalDate(calendarEndInput.value) : null;
  if (calendarEndInput.value && !exportEndDate) {
    showToast("Choose a valid calendar export end date.");
    return;
  }
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Weekwise//Timetable//EN",
    "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:Weekwise timetable",
    "X-WR-CALDESC:Weekly class timetable exported from Weekwise"
  ];
  let omittedCourses = 0;
  classViews().forEach(course => {
    const startDate = nextCourseDate(course.day, course.start);
    if (exportEndDate && dateOrdinal(startDate) > dateOrdinal(exportEndDate)) {
      omittedCourses++;
      return;
    }
    const untilRule = exportEndDate
      ? `;UNTIL=${localDateString(exportEndDate).replace(/-/g, "")}T235959`
      : "";
    lines.push(
      "BEGIN:VEVENT",
      `UID:${course.id}@weekwise.app`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${icalDateTime(startDate, course.start)}`,
      `DTEND:${icalDateTime(startDate, course.end)}`,
      `RRULE:FREQ=WEEKLY;BYDAY=${dayCodes[course.day]}${untilRule}`,
      `SUMMARY:${icalEscape(course.name)}`,
      `LOCATION:${icalEscape(course.venue)}`,
      `DESCRIPTION:${icalEscape(`${course.type === "tutorial" ? "Tutorial" : "Lecture"} · ${course.format === "online" ? "Online class" : "In-person class"} at ${course.venue}`)}`,
      "END:VEVENT"
    );
  });
  lines.push("END:VCALENDAR");
  const blob = new Blob([lines.map(foldIcalLine).join("\r\n") + "\r\n"], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "weekwise-timetable.ics";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(omittedCourses
    ? `Calendar exported; ${omittedCourses} class${omittedCourses === 1 ? "" : "es"} start after the end date.`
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
  const semesterSettings = loadSemesterSettings();
  semesterStartInput.value = semesterSettings.start;
  semesterWeeksInput.value = String(semesterSettings.weeks);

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
    if (!validTime(start) || !validTime(end) || minutes(end) <= minutes(start)) {
      error.textContent = "The end time must be later than the start time.";
      error.style.display = "block";
      return;
    }
    if (minutes(start) < 8 * 60 || minutes(end) > 20 * 60) {
      error.textContent = "Choose times between 8:00 AM and 8:00 PM.";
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
      error.textContent = "This class overlaps another course on that day.";
      error.style.display = "block";
      return;
    }
    const wasEditing = Boolean(editingId);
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
    if (event.key === semesterStorageKey) {
      const settings = loadSemesterSettings();
      semesterStartInput.value = settings.start;
      semesterWeeksInput.value = String(settings.weeks);
      renderSemesterProgress();
    } else if (event.key === weekendStorageKey) {
      weekendToggle.checked = event.newValue === "true";
      updateWeekendOptions();
      renderWeek();
    }
  });
  store.subscribe(next => {
    data = next;
    renderCourseOptions();
    if (editingId && !data.classes.some(klass => klass.id === editingId)) resetForm();
    renderWeek();
  });
  updateWeekendOptions();
  updateVenueField();
  renderColorPicker();
  renderCourseOptions();
  renderWeek();
  renderSemesterProgress();
  setInterval(renderSemesterProgress, 3600000);
}
