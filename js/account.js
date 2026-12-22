// Account preference rules with no DOM and no storage: guest or Google, which screen opens first,
// where each account's device copy lives, and the sync status wording.
import { DATA_KEY } from "./store.js";
import { formatTime, dateOrdinal } from "./ui.js";

export const ACCOUNT_KEY = "weekwise-account-v1";
// Holds the uid of the account that took this device's guest data in; it is offered to no other account.
export const GUEST_CLAIM_KEY = "weekwise-guest-claimed-v1";

export const accountDataKey = (uid) => `${DATA_KEY}-user-${uid}`;

const DATA_LISTS = ["courses", "classes", "exams", "events", "todos", "notes", "focusSessions",
  "assessments", "courseGrades", "pastSemesters", "pastCourses"];
const text = value => (typeof value === "string" ? value : "");

// Saved preference text -> account, or null when missing, broken or unknown.
export function parseAccount(raw) {
  if (typeof raw !== "string" || raw === "") return null;
  let value;
  try { value = JSON.parse(raw); } catch { return null; }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  if (value.mode === "guest") return { mode: "guest" };
  if (value.mode === "google") return { mode: "google", uid: text(value.uid), name: text(value.name), email: text(value.email), photoURL: text(value.photoURL) };
  return null;
}

export function guestAccount() {
  return JSON.stringify({ mode: "guest" });
}

// A Firebase user (or anything with these fields) -> saved preference text. Cached so the header works offline.
// uid "" marks a device signed in before sync existed; it is linked on the next start.
export function googleAccount({ uid, displayName, email, photoURL } = {}) {
  return JSON.stringify({ mode: "google", uid: text(uid), name: text(displayName), email: text(email), photoURL: text(photoURL) });
}

// The welcome page is only for a device with no choice made and no WeekWise data yet.
export function startScreen({ account, hasData }) {
  return account === null && !hasData ? "welcome" : "app";
}

export function hasAnyData(data) {
  return Boolean(data?.gradeScale) || DATA_LISTS.some(key => Array.isArray(data?.[key]) && data[key].length > 0);
}

// Header/profile picture: only an https photo is used; otherwise the first letter of the name or email.
export function avatarFor(account) {
  const photoURL = text(account?.photoURL);
  const photo = photoURL.startsWith("https://") ? photoURL : null;
  const source = text(account?.name).trim() || text(account?.email).trim();
  const initial = source ? [...source][0].toUpperCase() : "?";
  return { photo, initial };
}

// Another tab changed the account preference: what this tab should do.
// A choice made elsewhere closes this tab's welcome page, so it can't be overwritten from here.
export function accountChange({ account, welcomeVisible }) {
  if (account === null) return welcomeVisible ? "none" : "show-welcome";
  return welcomeVisible ? "leave-welcome" : "refresh";
}

const STATUS_LABELS = { synced: "Synced", syncing: "Syncing…", offline: "Offline — changes will sync" };
export const syncStatusLabel = (state) => STATUS_LABELS[state] ?? STATUS_LABELS.syncing;

export function lastSyncedLabel(ms, nowMs) {
  if (typeof ms !== "number") return "Not synced yet";
  const ago = nowMs - ms;
  if (ago < 60000) return "Last synced just now";
  if (ago < 3600000) return `Last synced ${Math.floor(ago / 60000)} min ago`;
  const then = new Date(ms);
  if (dateOrdinal(then) === dateOrdinal(new Date(nowMs))) {
    const hhmm = `${String(then.getHours()).padStart(2, "0")}:${String(then.getMinutes()).padStart(2, "0")}`;
    return `Last synced at ${formatTime(hhmm)}`;
  }
  return `Last synced on ${new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(then)}`;
}
