// Account preference rules with no DOM and no storage: guest or Google, and which screen opens first.
// Signing in does not touch WeekWise data; this only records who is using this device.

export const ACCOUNT_KEY = "weekwise-account-v1";

const DATA_LISTS = ["courses", "classes", "exams", "todos", "notes", "focusSessions"];
const text = value => (typeof value === "string" ? value : "");

// Saved preference text -> account, or null when missing, broken or unknown.
export function parseAccount(raw) {
  if (typeof raw !== "string" || raw === "") return null;
  let value;
  try { value = JSON.parse(raw); } catch { return null; }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  if (value.mode === "guest") return { mode: "guest" };
  if (value.mode === "google") return { mode: "google", name: text(value.name), email: text(value.email), photoURL: text(value.photoURL) };
  return null;
}

export function guestAccount() {
  return JSON.stringify({ mode: "guest" });
}

// A Firebase user (or anything with these fields) -> saved preference text. Cached so the header works offline.
export function googleAccount({ displayName, email, photoURL } = {}) {
  return JSON.stringify({ mode: "google", name: text(displayName), email: text(email), photoURL: text(photoURL) });
}

// The welcome page is only for a device with no choice made and no WeekWise data yet.
export function startScreen({ account, hasData }) {
  return account === null && !hasData ? "welcome" : "app";
}

export function hasAnyData(data) {
  return DATA_LISTS.some(key => Array.isArray(data?.[key]) && data[key].length > 0);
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
