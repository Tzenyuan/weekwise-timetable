// Shared DOM-free helpers: dates, time formatting, colour palette, ids, escaping.

export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export const PALETTE = [
  "#D94F70", "#E36B2C", "#D1A000", "#5E9B3D", "#159889", "#1683B5",
  "#4969D5", "#7554C8", "#B34B9B", "#A74343", "#5C7C94", "#809522",
  "#F08C46", "#CC3D3D", "#00A7A7", "#4466AA", "#8B5CF6", "#C026D3"
];

let idCounter = 0;
export function newId(prefix) {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}${idCounter.toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function localDateString(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function parseLocalDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
}

// Day of the week of a valid YYYY-MM-DD date, 0 = Monday, and the Monday that starts its week.
export function weekdayIndex(date) {
  return (parseLocalDate(date).getDay() + 6) % 7;
}
export function mondayOf(date) {
  const d = parseLocalDate(date);
  return localDateString(new Date(d.getFullYear(), d.getMonth(), d.getDate() - weekdayIndex(date)));
}

export function minutes(value) {
  const [hours, mins] = value.split(":").map(Number);
  return hours * 60 + mins;
}

export function formatTime(value) {
  const [hour, minute] = value.split(":").map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

export function validTime(value) { return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value); }
export function validColor(value) { return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value); }

export function colorForName(name) {
  let hash = 0;
  for (const character of name.trim().toLocaleLowerCase()) hash = Math.imul(hash, 31) + character.charCodeAt(0) | 0;
  return PALETTE[Math.abs(hash) % PALETTE.length];
}

export function escapeHtml(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function dateOrdinal(date) {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
}

// "Today", "Yesterday", a weekday within the last week, else "Dec 2". "" for a bad date.
export function editedLabel(iso, now = new Date()) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const days = dateOrdinal(now) - dateOrdinal(date);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days > 1 && days < 7) return new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(date);
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(date);
}
