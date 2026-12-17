# Google Sign-in, Welcome and Profile Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an animated welcome page, optional Google sign-in (or guest), and a profile page with account details and WeekWise stats, on the laptop website. No data sync.

**Architecture:** DOM-free rules (which screen to open, the saved account preference, profile stats) are pure functions with Node tests. Firebase Auth is vendored and loaded only through a small adapter (`js/auth.js`) with a dynamic `import()`, so guests and offline starts never need it. The welcome page and profile page are screen modules wired into the existing hash router in `js/main.js`.

**Tech Stack:** Native ES modules, no build; Firebase JS SDK (modular, `firebase-app.js` + `firebase-auth.js`) vendored in `vendor/firebase/`; tests `node --test tests/*.test.js` (Node 24, no DOM).

**Spec:** docs/superpowers/specs/2026-12-17-google-sign-in-design.md

## Global Constraints

- Static site, no bundler, no CDN at runtime. Firebase files live in `vendor/firebase/` with their LICENSE; their internal `import` URLs are rewritten to relative paths (`./firebase-app.js`).
- Firebase is loaded only by `js/auth.js` via dynamic `import()`. A guest, and any start while offline, never loads it; the app must open and work if it fails to load.
- Google is the only sign-in method: `GoogleAuthProvider` with `signInWithPopup`.
- WeekWise data (`weekwise-data-v2`) is never read for writing, moved or changed by anything in this plan. Signing in, out or choosing guest leaves it as it was.
- New preference key `weekwise-account-v1`, holding JSON: `{"mode":"guest"}` or `{"mode":"google","name":…,"email":…,"photoURL":…}`. Any other content counts as no preference.
- Welcome shows on first visit (no account preference and no WeekWise data) and after signing out. A device with WeekWise data and no preference opens straight into the app as a guest.
- Welcome animation ≈2 s; any click or key jumps to the end state; `prefers-reduced-motion: reduce` shows the end state with no motion.
- Welcome copy, exactly: title "WeekWise"; tagline "Plan your week, classes and study."; button "Sign in with Google" with note "Sign in to keep your account; sync between devices is coming."; button "Continue as guest" with note "Everything stays on this device."
- Profile guest line, exactly: "Guest — your data stays on this device".
- All Google-provided text (name, email) goes in through `textContent`; a photo is used only if its URL starts with `https://`, otherwise the name's initial is shown.
- Neo-brutalist look in all five themes (Mint, Lemon, Shu, Sumi, Yoru), at desktop width and ~375px.

## Review Focus

- Popup closed or blocked (`auth/popup-closed-by-user`, `auth/cancelled-popup-request`, `auth/popup-blocked`): stay on the welcome/profile page with a short message; guest still works. (Task 3, `signInErrorMessage` tests.)
- Offline or Firebase fails to load while the preference says `google`: the app opens normally and the header shows the cached name/picture from the preference. (Task 3 browser check; Task 2 tests that the cached profile parses.)
- Firebase config not filled in yet: the Google button says sign-in is not set up; guest works. (Task 3, `signInErrorMessage("not-configured")` test.)
- Signing out in one tab: other open tabs follow to the welcome page via the `storage` event on `weekwise-account-v1`. (Task 5 browser check; Task 2 test that a removed key parses as null.)
- Odd data in stats: empty data gives zeros and no next exam; an exam today counts as next with 0 days; past exams and unparseable dates are ignored. (Task 1 tests.)

---

### Task 1: Profile stats selector

**Files:**
- Modify: `js/selectors.js`
- Test: `tests/selectors.test.js`

**Interfaces:**
- Consumes: existing `focusMinutes(data, { now })`, `dayDiff`/`parseLocalDate` already used in `selectors.js`, `localDateString` from `js/ui.js`.
- Produces: `profileStats(data, now: Date) -> { courses: number, classesPerWeek: number, todosDone: number, todosOpen: number, notes: number, focusWeekMinutes: number, focusTotalMinutes: number, nextExam: { name: string, date: string, daysAway: number } | null }`

- [ ] **Step 1: Write the failing tests** (add `profileStats` to the import line)

```js
test("profileStats: empty data is all zeros and no exam", () => {
  assert.deepEqual(profileStats({ courses: [], classes: [], exams: [], todos: [], notes: [], focusSessions: [] }, new Date(2026, 11, 17, 12)), {
    courses: 0, classesPerWeek: 0, todosDone: 0, todosOpen: 0, notes: 0, focusWeekMinutes: 0, focusTotalMinutes: 0, nextExam: null
  });
});

test("profileStats: counts, focus this week vs total, soonest upcoming exam", () => {
  const data = {
    courses: [{ id: "c1" }, { id: "c2" }],
    classes: [{ id: "k1" }, { id: "k2" }, { id: "k3" }],
    todos: [{ id: "t1", done: true }, { id: "t2", done: false }, { id: "t3", done: false }],
    notes: [{ id: "n1" }],
    focusSessions: [
      { minutes: 25, endedAt: new Date(2026, 11, 16, 10).toISOString() },
      { minutes: 50, endedAt: new Date(2026, 11, 1, 10).toISOString() }
    ],
    exams: [
      { name: "Old", date: "2026-12-01" },
      { name: "Bad", date: "not a date" },
      { name: "Later", date: "2027-01-12" },
      { name: "Today", date: "2026-12-17" }
    ]
  };
  const s = profileStats(data, new Date(2026, 11, 17, 12));
  assert.equal(s.courses, 2);
  assert.equal(s.classesPerWeek, 3);
  assert.equal(s.todosDone, 1);
  assert.equal(s.todosOpen, 2);
  assert.equal(s.notes, 1);
  assert.equal(s.focusWeekMinutes, 25);
  assert.equal(s.focusTotalMinutes, 75);
  assert.deepEqual(s.nextExam, { name: "Today", date: "2026-12-17", daysAway: 0 });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `node --test --test-name-pattern=profileStats tests/selectors.test.js`
Expected: FAIL, `profileStats` is not exported.

- [ ] **Step 3: Implement `profileStats(data, now)` in `js/selectors.js`**

Missing arrays count as empty. Week focus reuses `focusMinutes(data, { now })`; total sums every session's `minutes`. Next exam: smallest `dayDiff(today, exam.date) >= 0` among exams with a parseable date (`today = localDateString(now)`), ties by name like `examsSoon`.

- [ ] **Step 4: Run all tests**

Run: `npm test`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add js/selectors.js tests/selectors.test.js
git commit -m "Add profile stats selector"
```

---

### Task 2: Account preference and start-screen rules

**Files:**
- Create: `js/account.js`
- Test: `tests/account.test.js`

**Interfaces:**
- Produces:
  - `ACCOUNT_KEY = "weekwise-account-v1"`
  - `parseAccount(raw: string | null) -> { mode: "guest" } | { mode: "google", name: string, email: string, photoURL: string } | null`
  - `guestAccount() -> string` (JSON for `{ mode: "guest" }`)
  - `googleAccount({ displayName, email, photoURL }) -> string` (JSON; missing values become `""`)
  - `startScreen({ account, hasData: boolean }) -> "welcome" | "app"`
  - `hasAnyData(data) -> boolean` (true if any of courses, classes, exams, todos, notes, focusSessions is non-empty)
  - `avatarFor(account) -> { photo: string | null, initial: string }` (`photo` only if it starts with `https://`; `initial` is the first character of name, else email, uppercased, else `"?"`)

- [ ] **Step 1: Write the failing tests**

```js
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
```

- [ ] **Step 2: Run to verify they fail**

Run: `node --test tests/account.test.js`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `js/account.js`** with the signatures above. Pure: no DOM, no storage access.

- [ ] **Step 4: Run all tests**

Run: `npm test`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add js/account.js tests/account.test.js
git commit -m "Add account preference and start-screen rules"
```

---

### Task 3: Vendored Firebase and auth adapter

**Files:**
- Create: `vendor/firebase/firebase-app.js`, `vendor/firebase/firebase-auth.js`, `vendor/firebase/LICENSE`, `vendor/firebase/VERSION`
- Create: `js/firebase-config.js`
- Create: `js/auth.js`
- Create: `js/autherrors.js`
- Test: `tests/autherrors.test.js`

**Interfaces:**
- Produces:
  - `js/firebase-config.js`: `export const firebaseConfig = null;` until the person fills in their project's web config object (`apiKey`, `authDomain`, `projectId`, `appId`).
  - `js/autherrors.js`: `signInErrorMessage(code: string) -> string`
  - `js/auth.js` (browser only, not unit-tested):
    - `isConfigured() -> boolean`
    - `signInWithGoogle() -> Promise<{ displayName, email, photoURL }>`; rejects with an error whose `.code` is a Firebase code, `"not-configured"`, or `"load-failed"`
    - `signOutGoogle() -> Promise<void>` (resolves even if Firebase can't load)
    - `watchUser(callback: (user | null) => void) -> Promise<void>` (loads Firebase only when called; on load failure does nothing)

- [ ] **Step 1: Write the failing tests** for the exact messages

```js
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
```

- [ ] **Step 2: Run to verify it fails**

Run: `node --test tests/autherrors.test.js`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `js/autherrors.js`**, then run `npm test`. Expected: all pass.

- [ ] **Step 4: Vendor Firebase.** Ask the person before downloading. Use the latest 12.x release from the official CDN: `https://www.gstatic.com/firebasejs/<version>/firebase-app.js` and `.../firebase-auth.js`, plus the Apache-2.0 LICENSE from the `firebase/firebase-js-sdk` repository. Replace each absolute `https://www.gstatic.com/firebasejs/<version>/firebase-app.js` import inside `firebase-auth.js` with `./firebase-app.js`, and write the version number into `vendor/firebase/VERSION`.

Check: `grep -n "gstatic" vendor/firebase/*.js` prints nothing.

- [ ] **Step 5: Implement `js/firebase-config.js` and `js/auth.js`**

`auth.js` caches one `import("../vendor/firebase/firebase-auth.js")` promise (and app). `isConfigured()` is `firebaseConfig !== null`. `signInWithGoogle` rejects `{ code: "not-configured" }` first, `{ code: "load-failed" }` if the import fails, otherwise `signInWithPopup(auth, new GoogleAuthProvider())` and returns the user's three fields.

- [ ] **Step 6: Browser check** (preview server `weekwise`, page `http://localhost:5173`)

In the console, with `firebaseConfig = null`: `(await import("./js/auth.js")).signInWithGoogle().catch(e => e.code)` → `"not-configured"`. The network panel shows no request to `vendor/firebase/` on a normal page load.

- [ ] **Step 7: Commit**

```bash
git add vendor/firebase js/firebase-config.js js/auth.js js/autherrors.js tests/autherrors.test.js
git commit -m "Vendor Firebase Auth and add Google sign-in adapter"
```

---

### Task 4: Header account button and profile page

**Files:**
- Create: `js/profile.js`
- Modify: `index.html` (header button; `#profile-page` section inside `<main>`, `hidden`, not a tab)
- Modify: `js/main.js` (route `#profile`)
- Modify: `styles.css`

**Interfaces:**
- Consumes: `profileStats` (Task 1); `ACCOUNT_KEY`, `parseAccount`, `googleAccount`, `avatarFor` (Task 2); `signInWithGoogle`, `signOutGoogle` (Task 3); `signInErrorMessage` (Task 3); context `{ store, showToast, readPreference, savePreference, navigate }`.
- Produces:
  - `init(context, { onSignedOut: () => void })` from `js/profile.js`
  - `showProfile()` (renders from the store and preference)
  - `renderAccountButton()` (header button: guest → "Sign in" text; google → picture or initial)
  - In `main.js`: `pages.profile = ["profile-page", null, "#profile"]`, `pagesByHash["#profile"] = "profile"`; `showPage` skips the tab update when the tab id is null and calls `showProfile()` for `profile`.

- [ ] **Step 1: Markup and route.** Header button `#account-button` beside the theme picker, `aria-label` "Your profile"; it navigates to `#profile`. Profile page boxes laid out like the course page: **Account** (avatar, name, email, "Signed in with Google"; guest: "Guest — your data stays on this device" and a "Sign in with Google" button) and **Your WeekWise** (the eight stats from `profileStats`; focus shown as hours and minutes; next exam as "<name> — today / in N days" or "No exams coming up"); a **Sign out** button for signed-in people.

- [ ] **Step 2: Behaviour.** Guest "Sign in with Google": on success save `googleAccount(user)` and re-render header and page; on failure `showToast(signInErrorMessage(err.code))`. Sign out: `confirm("Sign out of WeekWise? Your data stays on this device.")`, then `signOutGoogle()`, `localStorage.removeItem(ACCOUNT_KEY)` via a preference helper, then `onSignedOut()`. The profile re-renders on store changes while visible.

- [ ] **Step 3: Browser check.** With a guest preference: header shows "Sign in"; `#profile` shows the guest line and correct stats for some sample data (add a course, a class, an exam in 3 days → "in 3 days"). Set `localStorage.setItem("weekwise-account-v1", JSON.stringify({mode:"google",name:"<img src=x onerror=alert(1)>",email:"e@x.com",photoURL:"javascript:1"}))`, reload: header shows initial "<", the name shows as literal text, no image. Check all five themes and ~375px.

- [ ] **Step 4: Run all tests and commit**

Run: `npm test` → all pass.

```bash
git add js/profile.js js/main.js index.html styles.css
git commit -m "Add profile page and header account button"
```

---

### Task 5: Animated welcome page and start-up flow

**Files:**
- Create: `js/welcome.js`
- Modify: `index.html` (`#welcome` full-screen overlay, `hidden` by default)
- Modify: `js/main.js`
- Modify: `styles.css`

**Interfaces:**
- Consumes: `ACCOUNT_KEY`, `parseAccount`, `guestAccount`, `googleAccount`, `startScreen`, `hasAnyData` (Task 2); `signInWithGoogle`, `watchUser` (Task 3); `signInErrorMessage`; `renderAccountButton` (Task 4).
- Produces: `showWelcome({ onDone: () => void })` and `hideWelcome()` from `js/welcome.js`.

- [ ] **Step 1: Welcome markup and animation.** Copy exactly as in Global Constraints. CSS keyframes: title draws in (0–0.6 s), five-column mini week grid whose class cards drop in staggered (0.4–1.6 s), buttons and notes fade in (1.6–2.0 s). A `skip` class on the overlay sets every animated element to its end state; any `pointerdown` or `keydown` adds it. `@media (prefers-reduced-motion: reduce)` = end state, no animation. Focus moves to "Sign in with Google" once the buttons are shown (immediately when skipped or reduced).

- [ ] **Step 2: Buttons.** "Continue as guest": save `guestAccount()`, hide, `onDone()`. "Sign in with Google": disable both buttons while waiting; success → save `googleAccount(user)`, hide, `onDone()`; failure → show `signInErrorMessage(code)` in a `role="alert"` line under the buttons and re-enable them.

- [ ] **Step 3: Start-up in `main.js`.** After the store is created: `account = parseAccount(readPreference(ACCOUNT_KEY))`. If `startScreen({ account, hasData: hasAnyData(store.get()) }) === "welcome"`, `showWelcome` over the app; else if `account === null` (existing user), save `guestAccount()` silently. If `account?.mode === "google"`, call `watchUser`: a user → refresh the cached profile with `googleAccount(user)` and `renderAccountButton()`; `null` (session ended elsewhere) → remove the preference and `showWelcome`. Profile's `onSignedOut` → `showWelcome`. A `storage` event on `ACCOUNT_KEY` whose new value parses to null → `showWelcome`; otherwise `renderAccountButton()`.

- [ ] **Step 4: Browser checks.**
  1. Clear site data, load: animation plays ≈2 s; a click mid-way jumps to the end; Tab reaches both buttons.
  2. Continue as guest → app; reload → no welcome.
  3. Clear site data, add a class, delete `weekwise-account-v1`, reload → no welcome, header "Sign in".
  4. With reduced motion emulated (DevTools rendering) → no motion.
  5. `firebaseConfig = null`: Sign in with Google → "Google sign-in isn't set up yet. You can continue as a guest."
  6. Two tabs, guest in both; in one run `localStorage.removeItem("weekwise-account-v1")` → the other shows the welcome page.
  7. All five themes, desktop and ~375px.

- [ ] **Step 5: Run all tests and commit**

Run: `npm test` → all pass.

```bash
git add js/welcome.js js/main.js index.html styles.css
git commit -m "Add animated welcome page and sign-in start-up flow"
```

---

### Task 6: Firebase setup with the person, live sign-in check, docs

**Files:**
- Modify: `js/firebase-config.js`
- Modify: `README.md`, `CLAUDE.md`

- [ ] **Step 1: Walk the person through setup** (they do it in their Google account): create a Firebase project; Authentication → Sign-in method → enable Google, set support email; Authentication → Settings → Authorised domains include `localhost` and `tzenyuan.github.io`; Project settings → add a Web app and copy its config. Paste the config into `js/firebase-config.js`.

- [ ] **Step 2: Live check** at `http://localhost:5173` with the person signing in themselves: welcome → Sign in with Google → popup → app; header shows their picture; profile shows name, email and stats; reload keeps them signed in; Sign out → confirm → welcome; existing data unchanged (compare `localStorage.getItem("weekwise-data-v2")` before and after). Close the popup → "Sign-in was cancelled." Go offline (DevTools) and reload while signed in → app opens, header shows the cached picture or initial.

- [ ] **Step 3: Docs.** README: features (welcome page, optional Google sign-in or guest, profile page; sync is not yet available), module table (`account.js`, `auth.js`, `autherrors.js`, `firebase-config.js`, `welcome.js`, `profile.js`), the `weekwise-account-v1` key, Firebase as the one network dependency (only when signing in), setup steps from Step 1, and the testing-guide steps from Tasks 4–5. CLAUDE.md: Firebase vendored in `vendor/firebase/` and loaded only through `js/auth.js`.

- [ ] **Step 4: Run all tests and commit**

Run: `npm test` → all pass.

```bash
git add js/firebase-config.js README.md CLAUDE.md
git commit -m "Connect Firebase project and document sign-in"
```
