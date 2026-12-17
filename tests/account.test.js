import { test } from "node:test";
import assert from "node:assert/strict";
import { ACCOUNT_KEY, parseAccount, guestAccount, googleAccount, startScreen, hasAnyData, avatarFor } from "../js/account.js";

test("ACCOUNT_KEY", () => assert.equal(ACCOUNT_KEY, "weekwise-account-v1"));

test("parseAccount: guest and google round-trip", () => {
  assert.deepEqual(parseAccount(guestAccount()), { mode: "guest" });
  assert.deepEqual(parseAccount(googleAccount({ displayName: "Ana", email: "a@x.com", photoURL: "https://p/a.png" })),
    { mode: "google", name: "Ana", email: "a@x.com", photoURL: "https://p/a.png" });
  assert.deepEqual(parseAccount(googleAccount({ email: "a@x.com" })), { mode: "google", name: "", email: "a@x.com", photoURL: "" });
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
});

test("avatarFor: https photo only, initial fallback", () => {
  assert.deepEqual(avatarFor({ mode: "google", name: "ana", email: "", photoURL: "https://p/a.png" }), { photo: "https://p/a.png", initial: "A" });
  assert.deepEqual(avatarFor({ mode: "google", name: "", email: "zed@x.com", photoURL: "javascript:alert(1)" }), { photo: null, initial: "Z" });
  assert.deepEqual(avatarFor({ mode: "guest" }), { photo: null, initial: "?" });
});
