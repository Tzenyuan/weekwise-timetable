// Entry point: shared helpers, theme, tab switching, and starting each module.
import { init as initTimetable } from "./timetable.js";
import { init as initCalendar, showCalendar } from "./calendar.js";
import { init as initStudy } from "./study.js";
import { init as initNotes } from "./notes.js";
import { init as initCourses, showCourses } from "./courses.js";
import { init as initGrades, showGrades } from "./grades.js";
import { init as initToday, showToday } from "./today.js";
import { createStore } from "./store.js";
import { markdownToSafeHtml } from "./editor.js";
import { init as initProfile, showProfile, renderAccountButton } from "./profile.js";
import { initWelcome, showWelcome, hideWelcome } from "./welcome.js";
import { ACCOUNT_KEY, parseAccount, guestAccount, googleAccount, startScreen, hasAnyData, accountChange, accountDataKey } from "./account.js";
import { watchUser, signOutGoogle } from "./auth.js";
import { initSession, ensureAccount, endAccount, isSyncing } from "./session.js";

const themeStorageKey = "weekwise-theme-v1";
const themes = ["mint", "lemon", "shu", "sumi", "yoru"];
// Themes that were replaced keep their spirit: a saved old name opens its successor.
const renamedThemes = { peach: "shu", dusk: "sumi", pine: "yoru" };
const themeFrom = name => renamedThemes[name] || (themes.includes(name) ? name : null);
const themeSelect = document.getElementById("theme-select");
const toast = document.getElementById("toast");
const autoSaveStatus = document.getElementById("auto-save-status");
const autoSaveLabel = document.getElementById("auto-save-label");
let toastTimer;

// Optional { actionLabel, onAction } adds a small button (e.g. Undo) inside the toast; duration is in ms.
function showToast(message, { actionLabel, onAction, duration = actionLabel ? 6000 : 2500 } = {}) {
  toast.textContent = message;
  if (actionLabel && typeof onAction === "function") {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "toast-action";
    button.textContent = actionLabel;
    button.addEventListener("click", () => {
      hideToast();
      onAction();
    });
    toast.append(button);
    toast.classList.add("has-action");
  }
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, duration);
}
function hideToast() {
  clearTimeout(toastTimer);
  toast.classList.remove("visible", "has-action");
  toast.replaceChildren();
}
function removePreference(key) {
  try { localStorage.removeItem(key); }
  catch (storageError) { console.error("Could not remove saved preference.", storageError); }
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
  today: ["today-page", "today-tab", "#today"],
  planner: ["planner-page", "planner-tab", "#timetable"],
  calendar: ["calendar-page", "calendar-tab", "#calendar"],
  courses: ["courses-page", "courses-tab", "#courses"],
  grades: ["grades-page", "grades-tab", "#grades"],
  study: ["study-page", "study-tab", "#study-hub"],
  notes: ["notes-page", "notes-tab", "#notes"],
  profile: ["profile-page", null, "#profile"] // reached from the header account button, not a tab
};
const pagesByHash = { "#today": "today", "#timetable": "planner", "#calendar": "calendar", "#study-hub": "study", "#notes": "notes", "#courses": "courses", "#grades": "grades", "#profile": "profile" };

// "#courses/<id>" opens a course page and "#grades/<section>" a part of Grades (`sub` holds the id or
// section); anything unknown falls back to Today.
function parseHash(hash) {
  const match = /^#courses\/(.+)$/.exec(hash);
  if (match) {
    let courseId = null;
    try { courseId = decodeURIComponent(match[1]); } catch { courseId = null; }
    return { page: "courses", sub: courseId };
  }
  const section = /^#grades\/(past|settings)$/.exec(hash);
  if (section) return { page: "grades", sub: section[1] };
  if (hash.startsWith("#grades/")) return { page: "grades", sub: null };
  return { page: pagesByHash[hash] || "today", sub: null };
}

function showPage(page, sub = null) {
  const selectedPage = pages[page] ? page : "today";
  Object.entries(pages).forEach(([name, [pageId, tabId]]) => {
    document.getElementById(pageId).hidden = name !== selectedPage;
    if (tabId) document.getElementById(tabId).setAttribute("aria-selected", String(name === selectedPage));
  });
  if (selectedPage === "today") showToday();
  if (selectedPage === "calendar") showCalendar();
  if (selectedPage === "profile") showProfile();
  let nextHash = pages[selectedPage][2];
  if (selectedPage === "courses" && showCourses(sub)) nextHash = `#courses/${encodeURIComponent(sub)}`;
  if (selectedPage === "grades") {
    showGrades(sub);
    if (sub) nextHash = `#grades/${sub}`;
  }
  if (window.location.hash !== nextHash) window.history.replaceState(null, "", nextHash);
}
function route() {
  const { page, sub } = parseHash(window.location.hash);
  showPage(page, sub);
}
// In-app navigation: adds a history entry, then shows the page straight away.
function navigate(hash) {
  if (window.location.hash !== hash) window.history.pushState(null, "", hash);
  route();
}

// A tab running the previous version wrote to a version 1 key: show a persistent notice until dismissed.
const oldVersionBanner = document.getElementById("old-version-banner");
document.getElementById("old-version-dismiss").addEventListener("click", () => { oldVersionBanner.hidden = true; });
// The saved data came from a newer version: the store is read-only, so say so until reload.
const newerVersionBanner = document.getElementById("newer-version-banner");
const store = createStore({
  storage: window.localStorage,
  markdownToHtml: markdownToSafeHtml,
  onOldVersion: () => { oldVersionBanner.hidden = false; },
  onNewerVersion: () => { newerVersionBanner.hidden = false; },
  // Semester dates used to be a separate setting; the version 4 conversion copies them in (the old key stays).
  legacySemester: () => JSON.parse(readPreference("weekwise-semester-v1") || "null")
});
store.subscribe((data, meta) => {
  if (meta.saveFailed) {
    setSaveStatus("error", "Save failed");
    showToast("Could not save your changes in this browser.");
  } else if (isSyncing()) {
    // Signed in: the sync engine shows Synced / Syncing… / Offline.
  } else if (meta.source === "other-tab") {
    setSaveStatus("saved", "Updated in another tab");
  } else {
    setSaveStatus("saved", "Auto-saved");
  }
});
window.addEventListener("storage", event => store.handleStorageEvent({ key: event.key, newValue: event.newValue }));

const context = { store, showToast, setSaveStatus, readPreference, savePreference, removePreference, navigate };

// Signed in on this device before: open that account's own copy straight away (works offline).
initSession(context, {
  stillSignedIn: uid => parseAccount(readPreference(ACCOUNT_KEY))?.uid === uid,
  onAccountDeleted: async () => {
    await signOutGoogle();
    removePreference(ACCOUNT_KEY);
    welcomeAfterSignOut();
  }
});
{
  const account = parseAccount(readPreference(ACCOUNT_KEY));
  if (account?.mode === "google" && account.uid && store.hasSaved(accountDataKey(account.uid))) ensureAccount(account.uid);
}

const savedTheme = themeFrom(readPreference(themeStorageKey));
if (savedTheme) {
  document.body.dataset.theme = savedTheme;
  themeSelect.value = savedTheme;
}
themeSelect.addEventListener("change", () => {
  const apply = () => { document.body.dataset.theme = themeSelect.value; };
  // Cross-fade between themes where the browser supports view transitions.
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (document.startViewTransition && !reduceMotion) document.startViewTransition(apply);
  else apply();
  savePreference(themeStorageKey, themeSelect.value);
});
window.addEventListener("storage", event => {
  const theme = event.key === themeStorageKey ? themeFrom(event.newValue) : null;
  if (theme) {
    document.body.dataset.theme = theme;
    themeSelect.value = theme;
  }
});

initTimetable(context);
initCalendar(context);
initStudy(context);
initNotes(context);
initCourses(context);
initGrades(context);
initToday(context);
initWelcome(context);
initProfile(context, { onSignedOut: welcomeAfterSignOut, onSignedIn: watchGoogleSession });

// Who is using this device: welcome page on a first visit, guest for existing users, Google session check.
function afterWelcome() {
  renderAccountButton();
  if (parseAccount(readPreference(ACCOUNT_KEY))?.mode === "google") watchGoogleSession();
  route();
}
function welcomeAfterSignOut() {
  endAccount(); // back to the guest copy; the account's copy stays for its next sign-in
  renderAccountButton();
  navigate("#today");
  showWelcome({ onDone: afterWelcome });
}
let watchingSession = false;
function watchGoogleSession() {
  if (watchingSession) return;
  watchingSession = true;
  watchUser(user => {
    if (parseAccount(readPreference(ACCOUNT_KEY))?.mode !== "google") return;
    if (user) {
      savePreference(ACCOUNT_KEY, googleAccount(user)); // keep the cached name and picture fresh for offline starts
      renderAccountButton();
      ensureAccount(user.uid); // first sign-in on this device, or reconnect this account's sync
    } else {
      removePreference(ACCOUNT_KEY); // the Google session ended outside this tab
      welcomeAfterSignOut();
    }
  });
}
const startAccount = parseAccount(readPreference(ACCOUNT_KEY));
if (startScreen({ account: startAccount, hasData: hasAnyData(store.get()) }) === "welcome") {
  showWelcome({ onDone: afterWelcome });
} else if (startAccount === null) {
  savePreference(ACCOUNT_KEY, guestAccount()); // existing user: carry on as a guest, no welcome page
} else if (startAccount.mode === "google") {
  watchGoogleSession();
}
renderAccountButton();
window.addEventListener("storage", event => {
  if (event.key !== ACCOUNT_KEY) return;
  const account = parseAccount(event.newValue);
  const action = accountChange({ account, welcomeVisible: !document.getElementById("welcome").hidden });
  if (action === "show-welcome") welcomeAfterSignOut();
  else if (action === "leave-welcome") { hideWelcome(); afterWelcome(); }
  else if (action === "refresh") {
    renderAccountButton();
    if (!document.getElementById("profile-page").hidden) showProfile();
    if (account.mode === "google") {
      watchGoogleSession();
      if (account.uid && store.hasSaved(accountDataKey(account.uid))) ensureAccount(account.uid);
    }
  }
});

document.getElementById("today-tab").addEventListener("click", () => navigate("#today"));
document.getElementById("planner-tab").addEventListener("click", () => navigate("#timetable"));
document.getElementById("calendar-tab").addEventListener("click", () => navigate("#calendar"));
document.getElementById("courses-tab").addEventListener("click", () => navigate("#courses"));
document.getElementById("grades-tab").addEventListener("click", () => navigate("#grades"));
document.getElementById("study-tab").addEventListener("click", () => navigate("#study-hub"));
document.getElementById("notes-tab").addEventListener("click", () => navigate("#notes"));
window.addEventListener("hashchange", route);
route();
