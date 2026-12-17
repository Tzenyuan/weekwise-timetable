// Animated welcome page: Sign in with Google or Continue as guest. Rendering and input only.
// The animation is pure CSS; any click or key jumps to its end, and reduced motion skips it.
import { ACCOUNT_KEY, guestAccount, googleAccount } from "./account.js";
import { signInWithGoogle, preloadAuth } from "./auth.js";
import { signInErrorMessage } from "./autherrors.js";

const ANIMATION_MS = 2000;
let ctx = null;
let onDone = () => {};
let focusTimer = null;
let animating = false; // only an unfinished animation is skipped, so a key on a button still reaches it
const el = id => document.getElementById(id);

let swallowClick = false; // the click that finishes a skipping press must not choose a button

function skip(event) {
  if (!animating) return;
  if (event?.type === "pointerdown") {
    swallowClick = true;
    setTimeout(() => { swallowClick = false; }, 600);
    // The press itself moves focus to the page after this handler, so put it on the button afterwards.
    setTimeout(() => el("welcome-google").focus({ preventScroll: true }), 0);
  }
  el("welcome").classList.add("skip");
  focusFirstButton();
}
function focusFirstButton() {
  animating = false;
  clearTimeout(focusTimer);
  // End state is forced too, so the page is never left blank if the browser stalls the animation.
  el("welcome").classList.add("skip", "ready");
  el("welcome-google").focus({ preventScroll: true });
}
function setBusy(busy) {
  el("welcome-google").disabled = busy;
  el("welcome-guest").disabled = busy;
}
function finish(accountText) {
  ctx.savePreference(ACCOUNT_KEY, accountText);
  hideWelcome();
  onDone();
}

export function initWelcome(context) {
  ctx = context;
  const welcome = el("welcome");
  welcome.addEventListener("pointerdown", skip, { capture: true });
  welcome.addEventListener("keydown", skip, { capture: true });
  welcome.addEventListener("click", event => {
    if (!swallowClick) return;
    swallowClick = false;
    event.preventDefault();
    event.stopPropagation();
  }, { capture: true });
  el("welcome-guest").addEventListener("click", () => finish(guestAccount()));
  el("welcome-google").addEventListener("click", async () => {
    el("welcome-error").textContent = "";
    setBusy(true);
    try {
      const user = await signInWithGoogle();
      finish(googleAccount(user));
    } catch (error) {
      el("welcome-error").textContent = signInErrorMessage(error?.code);
    } finally {
      setBusy(false);
    }
  });
}

export function showWelcome({ onDone: done } = {}) {
  onDone = typeof done === "function" ? done : () => {};
  const welcome = el("welcome");
  if (!welcome.hidden) return;
  el("welcome-error").textContent = "";
  setBusy(false);
  welcome.classList.remove("skip", "ready");
  document.querySelector(".app-shell").inert = true;
  welcome.hidden = false;
  animating = true;
  preloadAuth();
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduceMotion) focusFirstButton();
  else focusTimer = setTimeout(focusFirstButton, ANIMATION_MS);
}

export function hideWelcome() {
  animating = false;
  clearTimeout(focusTimer);
  el("welcome").hidden = true;
  document.querySelector(".app-shell").inert = false;
}
