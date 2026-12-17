# Cross-device sync: design

Phase 2 of Google sign-in (layer 5, "Everywhere"). Builds on phase 1 (`docs/superpowers/specs/2026-12-17-google-sign-in-design.md`, branch `google-sign-in`): welcome page, optional Google sign-in via Firebase Auth, profile page. This branch (`cross-device-sync`) starts from that one.

## Intent

A signed-in student plans on their laptop and checks their day on their phone's browser (and later the Play Store app). Their courses, classes, exams, to-dos, notes, focus time and semester dates must be the same everywhere, feel instant, and never be lost. Guests keep everything on one device, exactly as now.

## Goals

- Signed in, every WeekWise change is saved on the device at once, uploaded within about 2 seconds, and appears **live** on the person's other open devices.
- Works offline: edits made offline upload when the device is back online; the app always opens from the device copy.
- First sign-in on a device that has guest data asks once what to do with it.
- A sync status in the header; "Last synced", **Sync now** and **Delete account** on the profile page.
- Each account can read and write only its own data.
- A privacy page and README text saying what is stored and how to delete it.

## Non-goals

- Sharing or collaboration between people.
- Merging two edits to the *same* item (e.g. the same note edited on two offline devices): the later one wins whole.
- Version history or undo of another device's changes.
- Syncing device preferences: theme, weekend toggle, Pomodoro chime stay per device.
- The Play Store app itself (it will reuse this sync later).
- A backup/restore file feature.

## Anti-goals (a failure even if it works)

- Any data is lost or silently overwritten: on first sign-in, sign-out, a merge, a crash mid-upload, or an update.
- An item deleted on one device comes back from another device's older copy.
- One account's data is visible to another account, on the same device or anywhere.
- A guest's data is ever sent over the network.
- The app fails to open, or blocks the person, because the network or Firebase is unavailable.
- A device with a wrong clock keeps overwriting newer edits.

## Constraints

- Static site on GitHub Pages, no server of our own, no build step, native ES modules.
- Firebase is vendored in `vendor/firebase/` (13.5.1, imports rewritten to `./firebase-app.js`) and loaded only through adapter modules with dynamic `import()`; guests never load it. Add `firebase-firestore.js` the same way.
- All WeekWise data goes through `js/store.js` (`createStore`: `get`, `update`, `subscribe`, `handleStorageEvent`); screens only render. Sync attaches to the store, not to screens.
- Current data version 3 in key `weekwise-data-v2`. Only notes have `updatedAt`; deletes remove items outright; `normalizeData` drops a second course with the same name (case and surrounding spaces ignored), so merging must fold same-name courses before normalising.
- Merge and sync decisions are pure functions with Node tests; Firebase calls sit behind a thin adapter.
- Firestore documents cap at 1 MiB.

## Approaches

1. **Firestore, one document per item, live listener (`onSnapshot`).** *Chosen.* Same Firebase project as sign-in; per-item documents mean two devices editing different items never collide; the listener gives live updates and Firestore queues writes offline. Security rules per user are simple.
2. **Firestore, one document holding the whole data.** Simplest, but the 1 MiB cap (notes with code and math) and every edit overwriting the other device's edits rule it out.
3. **Polling instead of a live listener** (the earlier plan). Rejected now: the listener is simpler to build and gives instant updates; Firestore's free tier covers a student-sized user base.

## Design

### What the person sees

- **Header status** (signed in only), replacing "Auto-saved": *Synced* · *Syncing…* · *Offline — changes will sync*. Guests keep "Auto-saved".
- **Profile page, Account box** (signed in): "Last synced <time>" ("just now", "5 min ago"), **Sync now**, **Sign out**, **Delete account**.
- Changes from another device appear on screen by themselves (the screens redraw as they do today after a change from another tab).

### First sign-in on a device

| Device has guest data? | Account has cloud data? | What happens |
|---|---|---|
| no | no | Start empty, signed in. |
| no | yes | Download the cloud data. |
| yes | no | Upload the guest data to the account. |
| yes | yes | Ask once: **Merge both** (recommended) · **Use account data** · **Use this device's data**. Choosing one side replaces the other only after a second "This can't be undone" confirm. |

- "Guest data" means the guest copy has any WeekWise items (`hasAnyData`).
- **Merge both, same item on both sides (my call, lossless):** if the two copies are identical, keep one. If they differ and both have real edit times, the later edit wins. If they differ and either time is only the version-4 migration stamp (so nobody knows which is newer), **keep both**: the device's copy gets a new id, and a note's title gets " (from this device)". Nothing is dropped on a first merge.
- **Use account data / Use this device's data:** the losing side's items are removed with **tombstones** through the normal sync path (never hard deletes), so other open devices drop them too and an older copy can't bring them back.
- **Guest data is offered to one account per device only.** After any account takes it in, a flag records that, and a later account signing in on the same device starts from its own cloud data with no prompt, so one person's data never ends up in two accounts.
- The guest copy is left untouched after being taken in (a safety net; it's what "Continue as guest" shows later). Guest mode keeps working normally on it, but the flag is per device and permanent (my call): later guest edits are never offered to any account again. An account that has signed in on this device before (its account copy exists) never sees the first-sign-in table again.
- Existing phase-1 signed-in devices (Google preference but no account copy yet) are treated as a first sign-in when this version first runs.

### Storage on the device

- Guest data stays in `weekwise-data-v2`.
- Each account has its own copy in `weekwise-data-v2-user-<uid>`. The store is created against whichever key the current mode uses; switching mode (sign in, sign out, another tab signing in or out) recreates it and redraws screens.
- **Sign out** keeps that account's device copy (signing back in is instant and works offline) but never shows it unless the same account signs in again. Another Google account gets its own key.
- Uploads not yet confirmed are kept in the account copy (a pending list), so closing the tab or crashing mid-upload loses nothing.

### Data changes (data version 4)

- Every item in courses, classes, exams, todos, notes, focusSessions gets `updatedAt` (ISO time), set by the store on every change to that item. Migration from 3 fills missing ones with the migration time.
- Deletes leave a **tombstone**: `deleted: { "<type>/<id>": "<deletedAt>" }`. Deleting a course still unassigns its exams, to-dos, notes and focus sessions; each of those becomes an edited item.
- **Semester dates move into the data** as `semester: { start, weeks, updatedAt } | null`, so they sync. Migration copies `weekwise-semester-v1` in; the timetable and Today screens read and write it through the store. The old key is left in place, not deleted.
- `openNoteId` and `lastFocusCourseId` stay per device and don't sync.
- Version 3 code meeting version 4 data already shows it read-only (existing behaviour).

### Cloud layout and rules

```
users/{uid}                     -> { dataVersion: 4, createdAt }
users/{uid}/items/{type}_{id}   -> item fields + editedAt (device) + updatedAt (server time) (+ deletedAt for tombstones)
users/{uid}/items/settings_semester -> { start, weeks, updatedAt }
```

`firestore.rules` (committed; the person pastes it into the console): a signed-in user may read and write only `users/{their uid}/**`; everything else is denied. Writes must set `updatedAt` to the server time and include `editedAt`; documents over ~900 KB are refused.

### Syncing

- **Up:** after each local save, items changed since the last confirmed upload are written, debounced ~2 s, as a batch. Firestore's offline queue holds them while offline; the pending list in the account copy clears only when a write is confirmed.
- **Down:** a live `onSnapshot` listener on `users/{uid}/items` while signed in. Incoming changes merge into the account copy through the store (new notify source `"cloud"`), so screens redraw.
- **Order (my call):** "later wins" means the edit the person **made** later, not the one that uploaded later: an edit made offline on Monday and uploaded Wednesday loses to an online edit from Tuesday, and so does a Tuesday delete. Each cloud document stores `editedAt` (device time of the edit) and `updatedAt` (`serverTimestamp()`, required by the rules). For ordering, `editedAt` is clamped so it can never be later than its own `updatedAt`, so a device with a clock set in the future can't keep winning. A local edit that is still pending is kept (and shown) over an incoming copy until its own write is confirmed.
- **Tombstones:** a tombstone beats any copy of that item written before it. Tombstones older than 90 days are dropped.
- **Courses with the same name** (case and surrounding spaces ignored) are folded on every merge, not only the first: the course with the earliest `createdAt` survives (ties → lowest `id`), the other gets a tombstone, and everything pointing at it is re-pointed (each becoming an edited item). Every device folds the same way.
- **Sync now** re-sends anything pending and re-reads the listener's latest state.
- If Firebase can't load or the network is down, the app opens from the account copy and the status shows *Offline*.

### Delete account

Profile → **Delete account** → a confirm naming what goes: "Your WeekWise data in the cloud and your Google sign-in for WeekWise. This device's copy stays unless you also tick 'Remove it from this device'." Deletes every document under `users/{uid}`, then the Firebase Auth user (re-signing in with Google if Firebase requires a recent sign-in), then returns to the welcome page. Before deleting, it sets `deletedAt` on `users/{uid}` (my call); any other device still signed in sees that through its listener, stops uploading, discards its pending list and signs out, so it can't upload the data again. Its device copy stays, like a normal sign-out. Reachable from a link (`#profile`) so it also works as the web deletion page Google Play will want later.

### Privacy

- `privacy.html`: what is stored (Google account id, name, email, picture; the person's WeekWise data), where (Google Firebase), why (sign-in and sync only; no analytics, no ads), how to delete it (Delete account), and that guests send nothing.
- README: replace the "data stays in your browser" wording with guest vs signed-in, link the privacy page, add the Firestore setup steps.

## Decided by the person

- Sync everything listed above across laptop, phone browser and other devices; guests stay device-only.
- Live updates via Firestore's listener (instead of polling).
- The phase-1 sync rules: per-account device copies; Merge / Use account / Use device on first sign-in; later edit wins per item; tombstones; duplicate courses folded; Delete account in this phase.
- Semester dates sync; theme, weekend toggle and Pomodoro chime stay per device.
- Built on top of the sign-in branch.

## Left to the builder

- Exact module split (e.g. a pure `js/sync.js` for merge rules plus a `js/cloud.js` Firestore adapter).
- Whether the pending list is per item or a single "changed since" marker, as long as nothing unconfirmed is ever dropped.
- Debounce length, tombstone retention window, exact status wording and styling within the existing themes.
- Batch size limits (Firestore batches cap at 500 writes; split larger uploads).

## Needs the person (setup outside the code)

- Firebase console → Build → **Firestore Database** → Create database (production mode, a nearby region).
- Paste `firestore.rules` into Firestore → Rules and publish.
- Add `tzenyuan.github.io` to Authentication → Settings → Authorised domains before deploying (from phase 1).
