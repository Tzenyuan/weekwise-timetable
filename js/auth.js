// The only module that talks to Firebase. Firebase is loaded on demand with import(), so guests and
// offline starts never need it, and a failed load never stops the app from opening.
import { firebaseConfig } from "./firebase-config.js";

let loading = null;

function codedError(code, cause) {
  const error = new Error(code, cause ? { cause } : undefined);
  error.code = code;
  return error;
}

// Resolves to { auth, api } (api = the firebase-auth module), or rejects with code "not-configured" / "load-failed".
function loadAuth() {
  if (!isConfigured()) return Promise.reject(codedError("not-configured"));
  if (!loading) {
    loading = Promise.all([import("../vendor/firebase/firebase-app.js"), import("../vendor/firebase/firebase-auth.js")])
      .then(([app, api]) => ({ auth: api.getAuth(app.initializeApp(firebaseConfig)), api }))
      .catch(error => {
        loading = null; // allow a retry once back online
        throw codedError("load-failed", error);
      });
  }
  return loading;
}

const profileOf = user => ({ displayName: user.displayName ?? "", email: user.email ?? "", photoURL: user.photoURL ?? "" });

export function isConfigured() {
  return firebaseConfig !== null && typeof firebaseConfig === "object";
}

// Start loading Firebase before the button is pressed: browsers only allow the Google popup
// if it opens right after the click, with no slow download in between.
export function preloadAuth() {
  if (isConfigured()) loadAuth().catch(() => {}); // a failure is reported when the button is pressed
}

export async function signInWithGoogle() {
  const { auth, api } = await loadAuth();
  const result = await api.signInWithPopup(auth, new api.GoogleAuthProvider());
  return profileOf(result.user);
}

export async function signOutGoogle() {
  try {
    const { auth, api } = await loadAuth();
    await api.signOut(auth);
  } catch (error) {
    console.warn("Could not reach Firebase to sign out; the device is signed out of WeekWise anyway.", error);
  }
}

// Calls back with the signed-in user's profile, or null when the Firebase session has ended.
export async function watchUser(callback) {
  let loaded;
  try { loaded = await loadAuth(); } catch { return; }
  loaded.api.onAuthStateChanged(loaded.auth, user => callback(user ? profileOf(user) : null));
}
