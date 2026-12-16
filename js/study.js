// Study hub: exams, to-dos and the Pomodoro timer with its chime.
import { localDateString, parseLocalDate, dateOrdinal } from "./ui.js";
import { plannedDaysLabel } from "./selectors.js";
import { addFocusSession, setTodoDone } from "./store.js";

const chimeStorageKey = "weekwise-pomodoro-chime-v1";

const pomodoroChimeToggle = document.getElementById("pomodoro-chime");

let showToast;
let setSaveStatus;
let savePreference;
let store;
let data = null;
let timerMode = "focus";
let timerRunning = false;
let timerRemaining = 25 * 60;
let timerDeadline = 0;
let timerInterval = null;
let audioContext = null;

function courseById(id) {
  return id ? data.courses.find(course => course.id === id) || null : null;
}
function courseChip(courseId) {
  const course = courseById(courseId);
  if (!course) return null;
  const chip = document.createElement("div");
  chip.className = "course-chip";
  chip.style.setProperty("--chip", course.color);
  chip.textContent = course.name;
  return chip;
}
// Fills a course <select> ("No course" first), keeping the chosen course if it still exists.
function fillCourseSelect(select, selectedId) {
  const keep = selectedId !== undefined ? selectedId : select.value;
  const none = document.createElement("option");
  none.value = "";
  none.textContent = "No course";
  select.replaceChildren(none, ...data.courses.map(course => {
    const option = document.createElement("option");
    option.value = course.id;
    option.textContent = course.name;
    return option;
  }));
  select.value = data.courses.some(course => course.id === keep) ? keep : "";
}
function renderCourseSelects() {
  ["exam-course", "todo-course"].forEach(id => fillCourseSelect(document.getElementById(id)));
  fillCourseSelect(document.getElementById("pomodoro-course"), data.lastFocusCourseId);
}
function renderExams() {
  const list = document.getElementById("exam-list");
  list.replaceChildren();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const validExams = data.exams.filter(exam => exam && typeof exam.id === "string" && typeof exam.name === "string" && parseLocalDate(exam.date))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!validExams.length) {
    const empty = document.createElement("p");
    empty.className = "study-empty";
    empty.textContent = "No exams yet. Add one to start your countdown.";
    list.appendChild(empty);
    return;
  }
  validExams.forEach(exam => {
    const examDate = parseLocalDate(exam.date);
    const daysAway = dateOrdinal(examDate) - dateOrdinal(today);
    const item = document.createElement("div");
    item.className = "exam-item";
    const copy = document.createElement("div");
    copy.style.minWidth = "0";
    copy.style.flex = "1";
    const title = document.createElement("div");
    title.className = "exam-title";
    title.textContent = exam.name;
    const date = document.createElement("div");
    date.className = "exam-date";
    date.textContent = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(examDate);
    const countdown = document.createElement("div");
    countdown.className = "exam-countdown";
    countdown.textContent = daysAway === 0 ? "Today" : daysAway === 1 ? "Tomorrow" : daysAway > 0 ? `In ${daysAway} days` : `${Math.abs(daysAway)} days ago`;
    const remove = document.createElement("button");
    remove.className = "exam-remove";
    remove.type = "button";
    remove.textContent = "×";
    remove.setAttribute("aria-label", `Remove ${exam.name}`);
    remove.addEventListener("click", () => {
      store.update(draft => { draft.exams = draft.exams.filter(item => item.id !== exam.id); });
    });
    copy.append(title, date);
    const examChip = courseChip(exam.courseId);
    if (examChip) copy.append(examChip);
    item.append(copy, countdown, remove);
    list.appendChild(item);
  });
}
function renderTodos() {
  const list = document.getElementById("todo-list");
  list.replaceChildren();
  const validTodos = data.todos.filter(todo => todo && typeof todo.id === "string" && typeof todo.title === "string" && (!todo.deadline || parseLocalDate(todo.deadline)))
    .sort((a, b) => Number(a.done) - Number(b.done) || Number(!a.deadline) - Number(!b.deadline) || (a.deadline || "").localeCompare(b.deadline || ""));
  if (!validTodos.length) {
    const empty = document.createElement("p");
    empty.className = "study-empty";
    empty.textContent = "Your list is clear. Add a task when you are ready.";
    list.appendChild(empty);
    return;
  }
  const today = localDateString(new Date());
  validTodos.forEach(todo => {
    const item = document.createElement("div");
    item.className = `todo-item${todo.done ? " completed" : ""}`;
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = Boolean(todo.done);
    checkbox.setAttribute("aria-label", `Mark ${todo.title} as ${todo.done ? "incomplete" : "complete"}`);
    checkbox.addEventListener("change", () => {
      store.update(draft => {
        setTodoDone(draft, todo.id, checkbox.checked, localDateString(new Date()));
      });
    });
    const copy = document.createElement("div");
    copy.className = "todo-copy";
    const title = document.createElement("div");
    title.className = "todo-title";
    title.textContent = todo.title;
    const deadline = document.createElement("div");
    const hasDeadline = Boolean(todo.deadline);
    deadline.className = `todo-deadline${hasDeadline && !todo.done && todo.deadline < today ? " todo-overdue" : ""}`;
    if (hasDeadline) {
      const deadlineDate = parseLocalDate(todo.deadline);
      deadline.textContent = `${!todo.done && todo.deadline < today ? "Overdue · " : "Due "}${new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(deadlineDate)}`;
    } else {
      deadline.textContent = "No deadline";
    }
    const remove = document.createElement("button");
    remove.className = "todo-remove";
    remove.type = "button";
    remove.textContent = "×";
    remove.setAttribute("aria-label", `Remove task ${todo.title}`);
    remove.addEventListener("click", () => {
      store.update(draft => { draft.todos = draft.todos.filter(entry => entry.id !== todo.id); });
    });
    copy.append(title, deadline);
    const planned = plannedDaysLabel(todo, today);
    if (planned) {
      const plannedLine = document.createElement("div");
      plannedLine.className = "todo-deadline";
      plannedLine.textContent = planned;
      copy.append(plannedLine);
    }
    const todoChip = courseChip(todo.courseId);
    if (todoChip) copy.append(todoChip);
    item.append(checkbox, copy, remove);
    list.appendChild(item);
  });
}
function timerDuration(mode) {
  const value = Number(document.getElementById(mode === "focus" ? "focus-minutes" : "break-minutes").value);
  return Math.min(mode === "focus" ? 90 : 30, Math.max(1, Number.isFinite(value) ? value : mode === "focus" ? 25 : 5)) * 60;
}
function renderPomodoro() {
  const minutes = Math.floor(timerRemaining / 60);
  const seconds = timerRemaining % 60;
  document.getElementById("pomodoro-time").textContent = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  document.getElementById("pomodoro-mode").textContent = timerMode === "focus" ? "Focus time" : "Break time";
  document.getElementById("pomodoro-toggle").textContent = timerRunning ? "Pause" : timerRemaining === timerDuration(timerMode) ? `Start ${timerMode}` : "Resume";
  const progress = Math.max(0, Math.min(100, (1 - timerRemaining / timerDuration(timerMode)) * 100));
  document.getElementById("pomodoro-clock").style.setProperty("--timer-progress", `${progress}%`);
}
function stopPomodoroInterval() {
  if (timerInterval !== null) clearInterval(timerInterval);
  timerInterval = null;
}
function preparePomodoroAudio() {
  const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextConstructor) {
    showToast("This browser does not support the focus timer chime.");
    return Promise.resolve(false);
  }
  try {
    if (!audioContext) audioContext = new AudioContextConstructor();
    if (audioContext.state === "suspended") {
      return audioContext.resume().then(() => audioContext.state === "running").catch(audioError => {
        console.error("Could not enable the Pomodoro chime.", audioError);
        showToast("Allow audio in your browser to hear the timer chime.");
        return false;
      });
    }
    return Promise.resolve(audioContext.state === "running");
  } catch (audioError) {
    console.error("Could not enable the Pomodoro chime.", audioError);
    showToast("Could not enable the timer chime in this browser.");
    return Promise.resolve(false);
  }
}
function playPomodoroChime() {
  if (!audioContext || audioContext.state !== "running") return;
  const notes = [880, 1174.66, 1396.91, 1760, 1396.91, 1760];
  const startAt = audioContext.currentTime;
  notes.forEach((frequency, index) => {
    const noteStart = startAt + index * 0.3;
    [[frequency, "sine", 0.3], [frequency * 2, "triangle", 0.08]].forEach(([tone, shape, peak]) => {
      const oscillator = audioContext.createOscillator();
      const volume = audioContext.createGain();
      oscillator.type = shape;
      oscillator.frequency.value = tone;
      volume.gain.setValueAtTime(0.0001, noteStart);
      volume.gain.exponentialRampToValueAtTime(peak, noteStart + 0.025);
      volume.gain.exponentialRampToValueAtTime(0.0001, noteStart + 0.48);
      oscillator.connect(volume);
      volume.connect(audioContext.destination);
      oscillator.start(noteStart);
      oscillator.stop(noteStart + 0.5);
    });
  });
}
function recordFocusSession() {
  const courseId = document.getElementById("pomodoro-course").value || null;
  const planned = timerDuration("focus") / 60;
  store.update((draft, { now }) => {
    addFocusSession(draft, { courseId, minutes: planned, endedAt: now().toISOString() });
  });
}
function tickPomodoro() {
  timerRemaining = Math.max(0, Math.ceil((timerDeadline - Date.now()) / 1000));
  if (timerRemaining === 0) {
    timerRunning = false;
    stopPomodoroInterval();
    if (timerMode === "focus") recordFocusSession();
    if (pomodoroChimeToggle.checked) playPomodoroChime();
    timerMode = timerMode === "focus" ? "break" : "focus";
    timerRemaining = timerDuration(timerMode);
    showToast(timerMode === "break" ? "Focus session complete. Take a break!" : "Break is over. Ready to focus?");
  }
  renderPomodoro();
}
function savePomodoroSettings() {
  const focus = document.getElementById("focus-minutes");
  const pause = document.getElementById("break-minutes");
  focus.value = String(Math.min(90, Math.max(1, Number(focus.value) || 25)));
  pause.value = String(Math.min(30, Math.max(1, Number(pause.value) || 5)));
  timerRunning = false;
  stopPomodoroInterval();
  timerRemaining = timerDuration(timerMode);
  renderPomodoro();
}

export function init(context) {
  showToast = context.showToast;
  setSaveStatus = context.setSaveStatus;
  savePreference = context.savePreference;
  store = context.store;
  data = store.get();
  pomodoroChimeToggle.checked = context.readPreference(chimeStorageKey) !== "false";

  document.getElementById("exam-form").addEventListener("submit", event => {
    event.preventDefault();
    const name = document.getElementById("exam-name").value.trim();
    const date = document.getElementById("exam-date").value;
    if (!name || !parseLocalDate(date)) return;
    const courseId = document.getElementById("exam-course").value || null;
    const saved = store.update((draft, { newId }) => { draft.exams.push({ id: newId("e"), name, date, courseId }); });
    event.currentTarget.reset();
    renderCourseSelects();
    if (saved) showToast("Exam countdown added");
  });
  document.getElementById("todo-form").addEventListener("submit", event => {
    event.preventDefault();
    const title = document.getElementById("todo-title-input").value.trim();
    const deadline = document.getElementById("todo-deadline-input").value;
    if (!title || !parseLocalDate(deadline)) return;
    const courseId = document.getElementById("todo-course").value || null;
    const saved = store.update((draft, { newId }) => { draft.todos.push({ id: newId("t"), title, deadline, done: false, courseId, workDays: [], doneOn: null }); });
    event.currentTarget.reset();
    renderCourseSelects();
    if (saved) showToast("Task added to your list");
  });
  document.getElementById("pomodoro-toggle").addEventListener("click", () => {
    if (timerRunning) {
      tickPomodoro();
      timerRunning = false;
      stopPomodoroInterval();
    } else {
      if (pomodoroChimeToggle.checked) preparePomodoroAudio();
      timerDeadline = Date.now() + timerRemaining * 1000;
      timerRunning = true;
      timerInterval = setInterval(tickPomodoro, 250);
    }
    renderPomodoro();
  });
  document.getElementById("pomodoro-chime-preview").addEventListener("click", () => {
    preparePomodoroAudio().then(ready => {
      if (ready) playPomodoroChime();
    });
  });
  document.getElementById("pomodoro-reset").addEventListener("click", () => {
    timerRunning = false;
    stopPomodoroInterval();
    timerRemaining = timerDuration(timerMode);
    renderPomodoro();
  });
  ["focus-minutes", "break-minutes"].forEach(id => document.getElementById(id).addEventListener("change", savePomodoroSettings));
  pomodoroChimeToggle.addEventListener("change", () => {
    savePreference(chimeStorageKey, String(pomodoroChimeToggle.checked));
    if (pomodoroChimeToggle.checked) preparePomodoroAudio();
  });

  window.addEventListener("storage", event => {
    if (event.key === chimeStorageKey) {
      pomodoroChimeToggle.checked = event.newValue !== "false";
    }
  });
  document.getElementById("pomodoro-course").addEventListener("change", event => {
    const courseId = event.currentTarget.value || null;
    store.update(draft => { draft.lastFocusCourseId = courseId; });
  });
  store.subscribe(next => {
    data = next;
    renderCourseSelects();
    renderExams();
    renderTodos();
  });
  renderCourseSelects();
  renderExams();
  renderTodos();
  renderPomodoro();
  setInterval(renderExams, 60000);
}
