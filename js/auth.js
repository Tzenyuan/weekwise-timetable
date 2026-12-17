// The only module that talks to Firebase. Firebase is loaded on demand with import(), so guests and
// offline starts never need it, and a failed load never stops the app from opening.
import { firebaseConfig } from "./firebase-config.js";

let loading = null;

function codedError(code, cause) {
  const error = new Error(code, cause ? { cause } : undefined);
  error.code = code;
  return error;
}

// Resolves to { app, auth, api } (api = the firebase-auth module), or rejects with code "not-configured" / "load-failed".
// js/cloud.js shares this one Firebase app.
export function loadFirebase() {
  if (!isConfigured()) return Promise.reject(codedError("not-configured"));
  if (!loading) {
    loading = Promise.all([import("../vendor/firebase/firebase-app.js"), import("../vendor/firebase/firebase-auth.js")])
      .then(([appModule, api]) => {
        const app = appModule.initializeApp(firebaseConfig);
        return { app, auth: api.getAuth(app), api };
      })
      .catch(error => {
        loading = null; // allow a retry once back online
        throw codedError("load-failed", error);
      });
  }
  return loading;
}

export const profileOf = user => ({ uid: user.uid ?? "", displayName: user.displayName ?? "", email: user.email ?? "", photoURL: user.photoURL ?? "" });

export function isConfigured() {
  return firebaseConfig !== null && typeof firebaseConfig === "object";
}

// Start loading Firebase before the button is pressed: browsers only allow the Google popup
// if it opens right after the click, with no slow download in between.
export function preloadAuth() {
  if (isConfigured()) loadFirebase().catch(() => {}); // a failure is reported when the button is pressed
}

export async function signInWithGoogle() {
  const { auth, api } = await loadFirebase();
  const result = await api.signInWithPopup(auth, new api.GoogleAuthProvider());
  return profileOf(result.user);
}

export async function signOutGoogle() {
  try {
    const { auth, api } = await loadFirebase();
    await api.signOut(auth);
  } catch (error) {
    console.warn("Could not reach Firebase to sign out; the device is signed out of WeekWise anyway.", error);
  }
}

// Calls back with the signed-in user's profile, or null when the Firebase session has ended.
export async function watchUser(callback) {
  let loaded;
  try { loaded = await loadFirebase(); } catch { return; }
  loaded.api.onAuthStateChanged(loaded.auth, user => callback(user ? profileOf(user) : null));
}

// Confirm with Google before Delete account. Call it straight from the click, so the browser lets the
// popup open; afterwards Firebase counts the sign-in as recent and deleteCurrentUser needs no popup.
export async function reauthenticate() {
  const { auth, api } = await loadFirebase();
  if (!auth.currentUser) throw Object.assign(new Error("no-user"), { code: "no-user" });
  await api.reauthenticateWithPopup(auth.currentUser, new api.GoogleAuthProvider());
}

// Removes the Firebase sign-in for WeekWise (needs a recent sign-in; rejects otherwise).
export async function deleteCurrentUser() {
  const { auth, api } = await loadFirebase();
  if (auth.currentUser) await api.deleteUser(auth.currentUser);
}

// False once the Firebase user has been deleted (on any device); true while it still exists.
export async function userStillExists() {
  try {
    const { auth } = await loadFirebase();
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    return true;
  } catch {
    return false;
  }
}

export async function currentUid() {
  try { return (await loadFirebase()).auth.currentUser?.uid ?? null; } catch { return null; }
}
