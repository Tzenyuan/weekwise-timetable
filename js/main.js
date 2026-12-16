// Entry point: shared helpers, theme, tab switching, and starting each module.
import { init as initTimetable } from "./timetable.js";
import { init as initStudy } from "./study.js";
import { init as initNotes } from "./notes.js";

const themeStorageKey = "weekwise-theme-v1";
const themes = ["mint", "lemon", "peach", "dusk", "pine"];
const themeSelect = document.getElementById("theme-select");
const toast = document.getElementById("toast");
const autoSaveStatus = document.getElementById("auto-save-status");
const autoSaveLabel = document.getElementById("auto-save-label");
let toastTimer;

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 2500);
}
function setSaveStatus(state, label) {
  autoSaveStatus.dataset.state = state;
  autoSaveLabel.textContent = label;
}
function readPreference(key) {
  try { return localStorage.getItem(key); }
  catch (storageError) { console.error("Could not read saved preference.", storageError); return null; }
}
function savePreference(key, value) {
  try {
    localStorage.setItem(key, value);
    setSaveStatus("saved", "Auto-saved");
  } catch (storageError) {
    console.error("Could not save preference.", storageError);
    setSaveStatus("error", "Save failed");
    showToast("Could not save your preference in this browser.");
  }
}

const pages = {
  planner: ["planner-page", "planner-tab", "#timetable"],
  study: ["study-page", "study-tab", "#study-hub"],
  notes: ["notes-page", "notes-tab", "#notes"]
};
const pagesByHash = { "#study-hub": "study", "#notes": "notes" };

function showPage(page) {
  const selectedPage = pages[page] ? page : "planner";
  Object.entries(pages).forEach(([name, [pageId, tabId]]) => {
    document.getElementById(pageId).hidden = name !== selectedPage;
    document.getElementById(tabId).setAttribute("aria-selected", String(name === selectedPage));
  });
  const nextHash = pages[selectedPage][2];
  if (window.location.hash !== nextHash) window.history.replaceState(null, "", nextHash);
}

const context = { showToast, setSaveStatus, readPreference, savePreference };

const savedTheme = readPreference(themeStorageKey);
if (themes.includes(savedTheme)) {
  document.body.dataset.theme = savedTheme;
  themeSelect.value = savedTheme;
}
themeSelect.addEventListener("change", () => {
  document.body.dataset.theme = themeSelect.value;
  savePreference(themeStorageKey, themeSelect.value);
});
window.addEventListener("storage", event => {
  if (event.key === themeStorageKey && themes.includes(event.newValue)) {
    document.body.dataset.theme = event.newValue;
    themeSelect.value = event.newValue;
  }
});

initTimetable(context);
initStudy(context);
initNotes(context);

document.getElementById("planner-tab").addEventListener("click", () => showPage("planner"));
document.getElementById("study-tab").addEventListener("click", () => showPage("study"));
document.getElementById("notes-tab").addEventListener("click", () => showPage("notes"));
window.addEventListener("hashchange", () => showPage(pagesByHash[window.location.hash] || "planner"));
showPage(pagesByHash[window.location.hash] || "planner");
