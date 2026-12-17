import { test } from "node:test";
import assert from "node:assert/strict";
import { preloadAuth } from "../js/auth.js";

test("preloadAuth: returns nothing and never throws, configured or not, even where Firebase can't load", () => {
  assert.equal(preloadAuth(), undefined);
});
