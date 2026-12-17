// Plain-language messages for Google sign-in failures (Firebase error codes plus our own).
const MESSAGES = {
  "auth/popup-closed-by-user": "Sign-in was cancelled.",
  "auth/cancelled-popup-request": "Sign-in was cancelled.",
  "auth/popup-blocked": "Your browser blocked the Google window. Allow pop-ups for this site and try again.",
  "auth/network-request-failed": "Signing in needs an internet connection.",
  "load-failed": "Signing in needs an internet connection.",
  "not-configured": "Google sign-in isn't set up yet. You can continue as a guest."
};

export function signInErrorMessage(code) {
  return Object.hasOwn(MESSAGES, code) ? MESSAGES[code] : "Could not sign in with Google. Please try again.";
}
