import { test } from "node:test";
import assert from "node:assert/strict";
import { preloadAuth, isConfigured } from "../js/auth.js";

test("preloadAuth: starts nothing and never throws while sign-in isn't set up", () => {
  assert.equal(isConfigured(), false);
  assert.equal(preloadAuth(), undefined);
});
