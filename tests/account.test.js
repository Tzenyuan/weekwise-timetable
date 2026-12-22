import { test } from "node:test";
import assert from "node:assert/strict";
import { ACCOUNT_KEY, parseAccount, guestAccount, googleAccount, startScreen, hasAnyData, avatarFor, accountChange, accountDataKey, GUEST_CLAIM_KEY, syncStatusLabel, lastSyncedLabel } from "../js/account.js";

test("ACCOUNT_KEY", () => assert.equal(ACCOUNT_KEY, "weekwise-account-v1"));

test("parseAccount: guest and google round-trip", () => {
  assert.deepEqual(parseAccount(guestAccount()), { mode: "guest" });
  assert.deepEqual(parseAccount(googleAccount({ displayName: "Ana", email: "a@x.com", photoURL: "https://p/a.png" })),
    { mode: "google", uid: "", name: "Ana", email: "a@x.com", photoURL: "https://p/a.png" });
  assert.deepEqual(parseAccount(googleAccount({ email: "a@x.com" })), { mode: "google", uid: "", name: "", email: "a@x.com", photoURL: "" });
});

test("parseAccount: missing, broken or unknown content is null", () => {
  for (const raw of [null, "", "not json", "[]", '{"mode":"admin"}', '"guest"']) assert.equal(parseAccount(raw), null);
});

test("startScreen", () => {
  assert.equal(startScreen({ account: null, hasData: false }), "welcome");
  assert.equal(startScreen({ account: null, hasData: true }), "app");
  assert.equal(startScreen({ account: { mode: "guest" }, hasData: false }), "app");
  assert.equal(startScreen({ account: { mode: "google", name: "", email: "", photoURL: "" }, hasData: false }), "app");
});

test("hasAnyData", () => {
  const empty = { courses: [], classes: [], exams: [], todos: [], notes: [], focusSessions: [] };
  assert.equal(hasAnyData(empty), false);
  assert.equal(hasAnyData({ ...empty, notes: [{ id: "n" }] }), true);
  for (const list of ["events", "assessments", "courseGrades", "pastSemesters", "pastCourses"]) assert.equal(hasAnyData({ [list]: [{}] }), true, list);
  assert.equal(hasAnyData({ gradeScale: { maxGpa: 4, rows: [] } }), true);
  assert.equal(hasAnyData({ gradeScale: null, gpaPlan: null }), false);
});

test("avatarFor: https photo only, initial fallback", () => {
  assert.deepEqual(avatarFor({ mode: "google", name: "ana", email: "", photoURL: "https://p/a.png" }), { photo: "https://p/a.png", initial: "A" });
  assert.deepEqual(avatarFor({ mode: "google", name: "", email: "zed@x.com", photoURL: "javascript:alert(1)" }), { photo: null, initial: "Z" });
  assert.deepEqual(avatarFor({ mode: "guest" }), { photo: null, initial: "?" });
});

test("accountChange: another tab's choice closes this tab's welcome page instead of being overwritten", () => {
  const google = { mode: "google", name: "", email: "", photoURL: "" };
  assert.equal(accountChange({ account: google, welcomeVisible: true }), "leave-welcome");
  assert.equal(accountChange({ account: { mode: "guest" }, welcomeVisible: true }), "leave-welcome");
  assert.equal(accountChange({ account: google, welcomeVisible: false }), "refresh");
  assert.equal(accountChange({ account: null, welcomeVisible: false }), "show-welcome");
  assert.equal(accountChange({ account: null, welcomeVisible: true }), "none");
});

test("google accounts carry the uid; phase-1 preferences parse with an empty uid", () => {
  assert.equal(parseAccount(googleAccount({ uid: "u1", email: "a@x.com" })).uid, "u1");
  assert.equal(parseAccount('{"mode":"google","name":"A","email":"a@x.com","photoURL":""}').uid, "");
});

test("accountDataKey and GUEST_CLAIM_KEY", () => {
  assert.equal(accountDataKey("u1"), "weekwise-data-v2-user-u1");
  assert.equal(GUEST_CLAIM_KEY, "weekwise-guest-claimed-v1");
});

test("syncStatusLabel", () => {
  assert.equal(syncStatusLabel("synced"), "Synced");
  assert.equal(syncStatusLabel("syncing"), "Syncing…");
  assert.equal(syncStatusLabel("offline"), "Offline — changes will sync");
});

test("lastSyncedLabel", () => {
  const now = new Date(2026, 11, 17, 14, 30).getTime();
  assert.equal(lastSyncedLabel(null, now), "Not synced yet");
  assert.equal(lastSyncedLabel(now - 30000, now), "Last synced just now");
  assert.equal(lastSyncedLabel(now - 5 * 60000, now), "Last synced 5 min ago");
  assert.equal(lastSyncedLabel(new Date(2026, 11, 17, 9, 5).getTime(), now), "Last synced at 9:05 AM");
  assert.equal(lastSyncedLabel(new Date(2026, 11, 3, 9, 5).getTime(), now), "Last synced on Dec 3");
});
