// Study hub: exams, to-dos and the Pomodoro timer with its chime.
import { localDateString, parseLocalDate, dateOrdinal } from "./ui.js";

const examsStorageKey = "weekwise-exams-v1";
const todosStorageKey = "weekwise-todos-v1";
const chimeStorageKey = "weekwise-pomodoro-chime-v1";

const pomodoroChimeToggle = document.getElementById("pomodoro-chime");

let showToast;
let setSaveStatus;
let savePreference;
let exams = [];
let todos = [];
let timerMode = "focus";
let timerRunning = false;
let timerRemaining = 25 * 60;
let timerDeadline = 0;
let timerInterval = null;
let audioContext = null;

function loadCollection(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(saved) ? saved : [];
  } catch (storageError) {
    console.error(`Could not load saved data for ${key}.`, storageError);
    return [];
  }
}
function saveCollection(key, collection) {
  try {
    localStorage.setItem(key, JSON.stringify(collection));
    setSaveStatus("saved", "Auto-saved");
  } catch (storageError) {
    console.error(`Could not save data for ${key}.`, storageError);
    setSaveStatus("error", "Save failed");
    showToast("Could not save this study data in your browser.");
  }
}
function renderExams() {
  const list = document.getElementById("exam-list");
  list.replaceChildren();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const validExams = exams.filter(exam => exam && typeof exam.id === "string" && typeof exam.name === "string" && parseLocalDate(exam.date))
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
      exams = exams.filter(item => item.id !== exam.id);
      saveCollection(examsStorageKey, exams);
      renderExams();
    });
    copy.append(title, date);
    item.append(copy, countdown, remove);
    list.appendChild(item);
  });
}
function renderTodos() {
  const list = document.getElementById("todo-list");
  list.replaceChildren();
  const validTodos = todos.filter(todo => todo && typeof todo.id === "string" && typeof todo.title === "string" && parseLocalDate(todo.deadline))
    .sort((a, b) => Number(a.done) - Number(b.done) || a.deadline.localeCompare(b.deadline));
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
      todos = todos.map(entry => entry.id === todo.id ? { ...entry, done: checkbox.checked } : entry);
      saveCollection(todosStorageKey, todos);
      renderTodos();
    });
    const copy = document.createElement("div");
    copy.className = "todo-copy";
    const title = document.createElement("div");
    title.className = "todo-title";
    title.textContent = todo.title;
    const deadline = document.createElement("div");
    deadline.className = `todo-deadline${!todo.done && todo.deadline < today ? " todo-overdue" : ""}`;
    const deadlineDate = parseLocalDate(todo.deadline);
    deadline.textContent = `${!todo.done && todo.deadline < today ? "Overdue · " : "Due "}${new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(deadlineDate)}`;
    const remove = document.createElement("button");
    remove.className = "todo-remove";
    remove.type = "button";
    remove.textContent = "×";
    remove.setAttribute("aria-label", `Remove task ${todo.title}`);
    remove.addEventListener("click", () => {
      todos = todos.filter(entry => entry.id !== todo.id);
      saveCollection(todosStorageKey, todos);
      renderTodos();
    });
    copy.append(title, deadline);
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
function tickPomodoro() {
  timerRemaining = Math.max(0, Math.ceil((timerDeadline - Date.now()) / 1000));
  if (timerRemaining === 0) {
    timerRunning = false;
    stopPomodoroInterval();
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
  exams = loadCollection(examsStorageKey);
  todos = loadCollection(todosStorageKey);
  pomodoroChimeToggle.checked = context.readPreference(chimeStorageKey) !== "false";

  document.getElementById("exam-form").addEventListener("submit", event => {
    event.preventDefault();
    const name = document.getElementById("exam-name").value.trim();
    const date = document.getElementById("exam-date").value;
    if (!name || !parseLocalDate(date)) return;
    exams.push({ id: crypto.randomUUID(), name, date });
    exams.sort((a, b) => a.date.localeCompare(b.date));
    saveCollection(examsStorageKey, exams);
    event.currentTarget.reset();
    renderExams();
    showToast("Exam countdown added");
  });
  document.getElementById("todo-form").addEventListener("submit", event => {
    event.preventDefault();
    const title = document.getElementById("todo-title-input").value.trim();
    const deadline = document.getElementById("todo-deadline-input").value;
    if (!title || !parseLocalDate(deadline)) return;
    todos.push({ id: crypto.randomUUID(), title, deadline, done: false });
    saveCollection(todosStorageKey, todos);
    event.currentTarget.reset();
    renderTodos();
    showToast("Task added to your list");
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
    if (event.key === examsStorageKey) {
      exams = loadCollection(examsStorageKey);
      renderExams();
    } else if (event.key === todosStorageKey) {
      todos = loadCollection(todosStorageKey);
      renderTodos();
    } else if (event.key === chimeStorageKey) {
      pomodoroChimeToggle.checked = event.newValue !== "false";
    }
  });
  renderExams();
  renderTodos();
  renderPomodoro();
  setInterval(renderExams, 60000);
}
