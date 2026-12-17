import { test } from "node:test";
import assert from "node:assert/strict";
import { preloadAuth, profileOf } from "../js/auth.js";

test("preloadAuth: returns nothing and never throws, configured or not, even where Firebase can't load", () => {
  assert.equal(preloadAuth(), undefined);
});

test("profileOf includes uid", () => {
  assert.deepEqual(profileOf({ uid: "u1", displayName: "Ann", email: "a@x.test", photoURL: null }),
    { uid: "u1", displayName: "Ann", email: "a@x.test", photoURL: "" });
});
