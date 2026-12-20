// Sync rules with no DOM, no storage and no Firebase: how device data and cloud documents combine.
// Keys are "<type>/<id>" (and "settings/semester"); cloud document ids are the same with "_".
// Cloud docs as the adapter delivers them: { id, doc } where doc holds the item's fields, editedAt
// (device time of the edit), updatedAtMs (server time, null while the write is still local),
// deletedAt for a tombstone, and migrated: true when editedAt was only the version 4 conversion stamp.
import { SYNC_TYPES, emptyData, normalizeData, changeTime } from "./store.js";
import { parseLocalDate, weekdayIndex } from "./ui.js";

const SEMESTER_KEY = "settings/semester";
const ID_PREFIX = { courses: "c", classes: "k", classChanges: "x", exams: "e", todos: "t", notes: "n", focusSessions: "f" };
const DOC_ONLY = ["editedAt", "updatedAtMs", "updatedAt", "deletedAt", "migrated"];
const KEEP_BOTH_SUFFIX = " (from this device)";

export const docId = (key) => key.replace("/", "_");
export const keyOf = (id) => id.replace("_", "/");

const splitKey = (key) => {
  const at = key.indexOf("/");
  return [key.slice(0, at), key.slice(at + 1)];
};
const timeMs = (iso) => (typeof iso === "string" && iso !== "" ? Date.parse(iso) : -Infinity);
const bare = (value) => JSON.stringify({ ...value, updatedAt: undefined });
const nameKey = (name) => String(name ?? "").trim().toLocaleLowerCase();

// Everything that names a synced item or tombstone in `data`.
function keysOf(data) {
  const keys = [];
  for (const type of SYNC_TYPES) for (const item of data[type]) keys.push(`${type}/${item.id}`);
  if (data.semester) keys.push(SEMESTER_KEY);
  return keys;
}
function findItem(data, key) {
  const [type, id] = splitKey(key);
  return SYNC_TYPES.includes(type) ? data[type].find((i) => i.id === id) ?? null : null;
}

// The cloud document for one key of the device data, or null when the data no longer knows it.
export function docFor(data, key) {
  if (key === SEMESTER_KEY) {
    if (!data.semester) return null;
    const { start, weeks, breaks, updatedAt } = data.semester;
    return { id: docId(key), doc: { start, weeks, breaks, editedAt: updatedAt } };
  }
  const item = findItem(data, key);
  if (item) {
    const doc = { ...item, editedAt: item.updatedAt };
    delete doc.updatedAt;
    if (data.migratedAt && item.updatedAt === data.migratedAt) doc.migrated = true;
    return { id: docId(key), doc };
  }
  const deletedAt = data.deleted?.[key];
  return deletedAt ? { id: docId(key), doc: { deletedAt, editedAt: deletedAt } } : null;
}

// When the edit was made, never later than the server says it arrived (so a wrong clock can't keep winning).
export function effectiveTime(doc) {
  const edited = timeMs(doc?.editedAt);
  const server = typeof doc?.updatedAtMs === "number" ? doc.updatedAtMs : Infinity;
  return Math.min(edited, server);
}

// Put one cloud document into `data` (mutating it), replacing whatever the device has for that key.
function applyDoc(data, key, doc) {
  const iso = new Date(effectiveTime(doc)).toISOString();
  if (key === SEMESTER_KEY) {
    // A version 4 device writes no breaks.
    data.semester = { start: doc.start, weeks: doc.weeks, breaks: Array.isArray(doc.breaks) ? doc.breaks : [], updatedAt: iso };
    return;
  }
  const [type, id] = splitKey(key);
  data[type] = data[type].filter((i) => i.id !== id);
  if (doc.deletedAt) {
    data.deleted[key] = iso;
    return;
  }
  const item = { ...doc, id, updatedAt: iso };
  for (const field of DOC_ONLY) if (field !== "updatedAt") delete item[field];
  data[type].push(item);
  delete data.deleted[key];
}

const usableDoc = ({ id, doc }) => {
  if (typeof id !== "string" || !id.includes("_") || !doc || typeof doc !== "object") return false;
  const key = keyOf(id);
  return key === SEMESTER_KEY || SYNC_TYPES.includes(splitKey(key)[0]);
};
const addPending = (data, keys) => { data.pendingSync = [...new Set([...(data.pendingSync ?? []), ...keys])].sort(); };

// Live changes from the listener -> the device data. The later edit wins per key, also over an edit
// still waiting to upload (which is then dropped: the newer copy is already in the cloud). Our own
// write coming back from the server takes the server's clamped time, so a clock that runs ahead can't
// keep beating later edits. Same-name courses are folded, and the fold's changes become pending.
export function mergeRemote(data, remoteDocs, { nowIso }) {
  const out = structuredClone(data);
  const pending = new Set(out.pendingSync ?? []);
  for (const entry of remoteDocs.filter(usableDoc)) {
    const key = keyOf(entry.id);
    const local = changeTime(out, key);
    const localMs = timeMs(local);
    const remoteTime = effectiveTime(entry.doc);
    if (!Number.isFinite(remoteTime)) continue; // unreadable edit time: ignore the document
    // This device stored this very semester as version 4, which left the breaks out: take them now.
    if (key === SEMESTER_KEY && remoteTime === localMs && !pending.has(key)) {
      applyDoc(out, key, entry.doc);
      continue;
    }
    const ownConfirmedWrite = entry.doc.editedAt === local && typeof entry.doc.updatedAtMs === "number";
    if (ownConfirmedWrite) {
      if (remoteTime < localMs) applyDoc(out, key, entry.doc);
      pending.delete(key);
    } else if (remoteTime > localMs) {
      applyDoc(out, key, entry.doc);
      pending.delete(key);
    }
  }
  out.pendingSync = [...pending].sort();
  const folded = tidy(out, nowIso);
  addPending(folded.data, folded.changedKeys);
  return folded.data;
}

// Courses whose names match (case and surrounding spaces ignored) become one: the earliest created
// (ties: lowest id) stays, the others get a tombstone and everything pointing at them moves over.
export function foldCourses(data, nowIso) {
  const out = structuredClone(data);
  out.deleted ??= {};
  const order = (c) => (c.createdAt ? c.createdAt : "￿");
  const survivors = new Map();
  const moved = new Map();
  const sorted = [...out.courses].sort((a, b) => order(a).localeCompare(order(b)) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const course of sorted) {
    const key = nameKey(course.name);
    if (survivors.has(key)) moved.set(course.id, survivors.get(key).id);
    else survivors.set(key, course);
  }
  const changedKeys = [];
  if (moved.size === 0) return { data: out, changedKeys };
  out.courses = out.courses.filter((c) => !moved.has(c.id));
  for (const id of moved.keys()) {
    out.deleted[`courses/${id}`] = nowIso;
    changedKeys.push(`courses/${id}`);
  }
  for (const type of ["classes", "exams", "todos", "notes", "focusSessions"]) {
    for (const item of out[type]) {
      if (!moved.has(item.courseId)) continue;
      item.courseId = moved.get(item.courseId);
      item.updatedAt = nowIso;
      changedKeys.push(`${type}/${item.id}`);
    }
  }
  if (moved.has(out.lastFocusCourseId)) out.lastFocusCourseId = moved.get(out.lastFocusCourseId);
  return { data: out, changedKeys };
}

// One-week changes whose class was deleted, or moved to another weekday, on some device: they get a
// tombstone, so the cloud copy goes too. A change whose class just isn't here yet is left alone,
// because a large upload arrives in parts.
export function dropStrayChanges(data, nowIso) {
  const out = structuredClone(data);
  out.deleted ??= {};
  const classes = new Map(out.classes.map((cls) => [cls.id, cls]));
  const changedKeys = [];
  out.classChanges = out.classChanges.filter((change) => {
    const cls = classes.get(change.classId);
    const stray = cls ? parseLocalDate(change.date) !== null && weekdayIndex(change.date) !== cls.day
      : Boolean(out.deleted[`classes/${change.classId}`]);
    if (!stray) return true;
    const key = `classChanges/${change.id}`;
    out.deleted[key] = timeMs(change.updatedAt) > timeMs(nowIso) ? change.updatedAt : nowIso;
    changedKeys.push(key);
    return false;
  });
  return { data: out, changedKeys };
}

// Both clean-ups after cloud data came in, before normalising.
function tidy(data, nowIso) {
  const folded = foldCourses(data, nowIso);
  const kept = dropStrayChanges(folded.data, nowIso);
  return { data: kept.data, changedKeys: [...folded.changedKeys, ...kept.changedKeys] };
}

// First sign-in on a device: what to do with the guest data and the account's cloud data.
// Guest data already taken in by an account on this device counts as nothing to offer.
export function firstSignInCase({ guestHasData, cloudHasData, guestClaimed }) {
  const guest = guestHasData && !guestClaimed;
  if (guest && cloudHasData) return "ask";
  if (guest) return "upload";
  return cloudHasData ? "download" : "empty";
}

// Every cloud document -> device data, plus the keys whose edit time was only a conversion stamp and
// the keys changed by folding same-name courses (folded before normalising, which would drop one).
export function cloudToData(remoteDocs, { nowIso }) {
  const data = emptyData();
  const migratedKeys = new Set();
  for (const entry of remoteDocs.filter(usableDoc)) {
    if (!Number.isFinite(effectiveTime(entry.doc))) continue;
    const key = keyOf(entry.id);
    applyDoc(data, key, entry.doc);
    if (entry.doc.migrated === true && !entry.doc.deletedAt) migratedKeys.add(key);
  }
  const folded = tidy(data, nowIso);
  return { data: normalizeData(folded.data, { now: () => new Date(nowIso) }), migratedKeys, foldedKeys: folded.changedKeys };
}

// Build the account's device copy on first sign-in. choice: "merge" | "use-account" | "use-device"
// ("download" is use-account, "upload" is use-device with an empty cloud). Keys to upload are in pendingSync.
export function firstSignIn(device, cloudDocs, choice, { newId, nowIso }) {
  const { data: cloud, migratedKeys, foldedKeys } = cloudToData(cloudDocs, { nowIso });
  const finish = (data) => normalizeData(data, { now: () => new Date(nowIso) });

  if (choice === "use-account") {
    return finish({ ...cloud, pendingSync: [...foldedKeys].sort() });
  }

  if (choice === "use-device") {
    const out = { ...structuredClone(device), deleted: {}, pendingSync: [] };
    const pending = keysOf(out);
    for (const key of keysOf(cloud)) {
      if (key === SEMESTER_KEY) {
        if (!out.semester) out.semester = cloud.semester; // nothing here to replace it with
        continue;
      }
      if (!findItem(out, key)) {
        out.deleted[key] = nowIso;
        pending.push(key);
      }
    }
    const folded = tidy(out, nowIso);
    addPending(folded.data, [...pending, ...folded.changedKeys]);
    return finish(folded.data);
  }

  // Merge both: nothing is dropped. Identical copies become one; two real edits -> the later wins;
  // when either side only has the conversion stamp nobody knows which is newer, so both are kept.
  const out = { ...structuredClone(cloud), openNoteId: device.openNoteId, lastFocusCourseId: device.lastFocusCourseId, pendingSync: [] };
  const pending = [...foldedKeys];
  const deviceReal = (stamp) => !device.migratedAt || stamp !== device.migratedAt;
  for (const type of SYNC_TYPES) {
    for (const item of device[type]) {
      const key = `${type}/${item.id}`;
      const theirs = findItem(out, key);
      if (!theirs) {
        if (timeMs(out.deleted[key]) >= timeMs(item.updatedAt)) continue;
        out[type].push(structuredClone(item));
        delete out.deleted[key];
        pending.push(key);
      } else if (bare(theirs) === bare(item)) {
        continue;
      } else if (deviceReal(item.updatedAt) && !migratedKeys.has(key)) {
        if (timeMs(item.updatedAt) > timeMs(theirs.updatedAt)) {
          out[type] = out[type].map((i) => (i.id === item.id ? structuredClone(item) : i));
          pending.push(key);
        }
      } else {
        const copy = { ...structuredClone(item), id: newId(ID_PREFIX[type]) };
        if (type === "notes") copy.title = `${copy.title}${KEEP_BOTH_SUFFIX}`;
        out[type].push(copy);
        pending.push(`${type}/${copy.id}`);
      }
    }
  }
  if (device.semester) {
    const theirs = out.semester;
    const real = deviceReal(device.semester.updatedAt) && !migratedKeys.has(SEMESTER_KEY);
    if (!theirs || (bare(theirs) !== bare(device.semester) && real && timeMs(device.semester.updatedAt) > timeMs(theirs.updatedAt))) {
      out.semester = structuredClone(device.semester);
      pending.push(SEMESTER_KEY);
    }
  }
  const folded = tidy(out, nowIso);
  addPending(folded.data, [...pending, ...folded.changedKeys]);
  return finish(folded.data);
}
