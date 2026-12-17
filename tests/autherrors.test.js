import { test } from "node:test";
import assert from "node:assert/strict";
import { signInErrorMessage } from "../js/autherrors.js";

test("signInErrorMessage", () => {
  assert.equal(signInErrorMessage("auth/popup-closed-by-user"), "Sign-in was cancelled.");
  assert.equal(signInErrorMessage("auth/cancelled-popup-request"), "Sign-in was cancelled.");
  assert.equal(signInErrorMessage("auth/popup-blocked"), "Your browser blocked the Google window. Allow pop-ups for this site and try again.");
  assert.equal(signInErrorMessage("auth/network-request-failed"), "Signing in needs an internet connection.");
  assert.equal(signInErrorMessage("load-failed"), "Signing in needs an internet connection.");
  assert.equal(signInErrorMessage("not-configured"), "Google sign-in isn't set up yet. You can continue as a guest.");
  assert.equal(signInErrorMessage("anything-else"), "Could not sign in with Google. Please try again.");
});
