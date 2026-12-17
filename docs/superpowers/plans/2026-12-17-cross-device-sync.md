# Cross-device Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Signed-in students get their WeekWise data on every device, live, offline-safe and never lost; guests stay device-only.

**Architecture:** The store gains data version 4 (per-item `updatedAt`, tombstones, semester in data, a pending-upload list) and can switch between the guest key and a per-account key without being recreated. A pure `js/sync.js` holds every merge rule; `js/cloud.js` is the only Firestore caller; `js/syncengine.js` connects store and cloud (debounced uploads, live listener) with the cloud injected so Node can test it. `main.js` and `profile.js` only wire the UI.

**Tech Stack:** Native ES modules, Firebase JS SDK 13.5.1 (Auth + Firestore, vendored), Node's built-in test runner.

**Spec:** `docs/superpowers/specs/2026-12-17-cross-device-sync-design.md`

## Global Constraints

- No build step, no npm dependencies. Firebase files live in `vendor/firebase/` with imports rewritten to `./firebase-app.js`, loaded only with dynamic `import()` from `js/auth.js` / `js/cloud.js`. Guests never load Firebase and never send anything over the network.
- `DATA_VERSION` becomes **4**; the guest key stays `weekwise-data-v2`; each account's copy is `weekwise-data-v2-user-<uid>`. Only `store.js` writes these keys.
- Synced item types: `courses`, `classes`, `exams`, `todos`, `notes`, `focusSessions`, plus `semester`. Not synced: `openNoteId`, `lastFocusCourseId`, theme, weekend toggle, Pomodoro chime.
- Cloud paths: `users/{uid}` → `{ dataVersion: 4, createdAt, deletedAt? }`; `users/{uid}/items/{type}_{id}` and `users/{uid}/items/settings_semester`. Every item doc has `editedAt` (device ISO time) and `updatedAt` (`serverTimestamp()`), tombstones add `deletedAt`.
- Upload debounce ≈ 2000 ms; Firestore batches split at 450 writes; tombstones older than 90 days are dropped.
- Header status copy, exact: `Synced` · `Syncing…` · `Offline — changes will sync`. Guests keep `Auto-saved`.
- First-sign-in choice copy, exact: `Merge both` (recommended) · `Use account data` · `Use this device's data`; replacing asks a second confirm containing `This can't be undone`.
- Delete-account confirm copy, exact: "Your WeekWise data in the cloud and your Google sign-in for WeekWise. This device's copy stays unless you also tick 'Remove it from this device'."
- Merge-kept duplicate note title suffix, exact: ` (from this device)`.
- User text reaches the DOM only through `textContent`.

## Review Focus

1. **A local edit made while an older remote copy arrives** — the pending local copy must stay on screen and win until its upload is confirmed (test in Task 5 `pending local edit beats incoming remote`).
2. **A delete on one device while another device is offline with an older edit** — the item must stay deleted after the offline device reconnects (Task 4 `tombstone beats older edit`; Task 5 replays it end to end).
3. **Signing out, then a different Google account signing in on the same device** — the second account must never see the first account's copy or be offered the guest data again (Task 2 `switchTo isolates keys`, Task 4 `firstSignInCase` claimed rows).
4. **Upload confirmed for an item edited again in the meantime** — confirming the old upload must not drop the newer pending edit (Task 2 `confirmSynced keeps a newer edit pending`).
5. **Firebase fails to load or the device is offline at start** — the app opens from the account copy with status `Offline — changes will sync`, and no exception escapes (Task 5 `cloud load failure reports offline`).

---

### Task 1: Data version 4 (timestamps, tombstones, semester)

**Files:**
- Modify: `js/store.js`
- Test: `tests/store.test.js`

**Interfaces:**
- Produces:
  - `DATA_VERSION = 4`; `emptyData()` adds `semester: null`, `deleted: {}`, `pendingSync: []`.
  - Every item in the six lists keeps a string `updatedAt` through `normalizeData`.
  - `deleted`: `{ "<type>/<id>": "<ISO deletedAt>" }`; `normalizeData` drops tombstones older than 90 days (relative to `opts.now`, default `new Date()`) and drops any item whose tombstone is at or after its `updatedAt`.
  - `semester`: `{ start: "YYYY-MM-DD", weeks: 1..52, updatedAt }` or `null` (invalid → `null`).
  - `pendingSync`: sorted unique array of `"<type>/<id>"` or `"settings/semester"` strings.
  - `normalizeData(raw, { now } = {})`.
  - `migrateToV4(data, { now, legacySemester })` — fills every missing `updatedAt` with `now().toISOString()`, sets `semester` from `legacySemester` (the parsed `weekwise-semester-v1` value) with that same stamp, sets `version: 4`.
  - `setSemester(data, { start, weeks })` → `{ ok: true } | { ok: false, error: "invalid-semester" }`.
  - `MIGRATION_STAMP_KEY`: the data field `migratedAt` (ISO string, the v4 migration time), kept by `normalizeData`, so sync can tell a migration-only stamp from a real edit.

- [ ] **Step 1: Write failing tests** in `tests/store.test.js`:
  - `normalizeData keeps updatedAt on every item type`
  - `normalizeData drops an item whose tombstone is newer` (note `updatedAt` `2026-12-01T00:00:00.000Z`, `deleted["notes/n1"] = "2026-12-02T00:00:00.000Z"` → no note)
  - `normalizeData keeps an item edited after its tombstone` (reverse times → note kept)
  - `normalizeData drops tombstones older than 90 days` (now `2026-12-17`, tombstone `2026-09-01` gone, `2026-10-01` kept)
  - `migrateToV4 stamps items and copies the legacy semester` (`legacySemester {start:"2026-09-07",weeks:14}` → `semester {start:"2026-09-07",weeks:14,updatedAt:<now>}`, `migratedAt` = now, every item `updatedAt` = now except a note that already had one)
  - `setSemester rejects weeks 0 and 53 and a non-date start`
  - `store loading version 3 data migrates once and saves version 4` (fake storage holds v3 JSON and `weekwise-semester-v1`; after `createStore`, saved JSON has `version: 4`; `weekwise-semester-v1` still present)

- [ ] **Step 2:** `node --test tests/store.test.js` → Expected: the new tests FAIL (missing exports / fields).

- [ ] **Step 3: Implement** in `js/store.js`. `createStore` gets an option `legacySemester = () => null` (main.js passes a reader for `weekwise-semester-v1`) and calls `migrateToV4` when loaded data has `version < 4`. Existing operations stay as they are; stamping is done in Task 2's `update`.

- [ ] **Step 4:** `npm test` → Expected: all pass (fix any existing test that asserted `version: 3` or exact `emptyData()` shape).

- [ ] **Step 5: Commit** `git commit -am "Store data version 4: item timestamps, tombstones, semester in data"`

---

### Task 2: Store change tracking and key switching

**Files:**
- Modify: `js/store.js`
- Test: `tests/store.test.js`

**Interfaces:**
- Consumes: Task 1 fields.
- Produces (on the object `createStore` returns):
  - `createStore({ ..., key = DATA_KEY, trackPending = false })`.
  - `update(mutator)` now, after the mutator runs: compares each synced item with its previous version ignoring `updatedAt`; changed or new → `updatedAt = now().toISOString()`; removed → `deleted["<type>/<id>"] = now ISO`; changed `semester` → its `updatedAt` stamped. When `trackPending` is on, every such key is added to `pendingSync`.
  - `applyRemote(mutator)` — runs the mutator, normalises, saves, notifies `{ source: "cloud" }`; no stamping, no pending changes. Refused (returns false) when read-only.
  - `confirmSynced(entries)` — `entries: Array<{ key, updatedAt }>`; removes `key` from `pendingSync` only if the current item's (or tombstone's) time still equals `updatedAt`; saves without notifying screens.
  - `switchTo(key, { trackPending })` — loads that key (migrating as usual, empty if missing), notifies `{ source: "switch" }`.
  - `currentKey()`, `hasSaved(key)` (true when storage holds that key).
  - `handleStorageEvent` reacts to the current key, not the fixed `DATA_KEY`.

- [ ] **Step 1: Write failing tests:**
  - `update stamps only the changed item` (two notes, edit one; the other's `updatedAt` unchanged)
  - `update leaves a tombstone for a deleted item` and `deleteCourse stamps the unassigned todo`
  - `update tracks pending keys only when trackPending is on`
  - `applyRemote neither stamps nor marks pending`
  - `confirmSynced keeps a newer edit pending` (confirm with an old `updatedAt` after a second edit → key stays)
  - `switchTo isolates keys` (write in guest key, switch to `weekwise-data-v2-user-u1` → empty; switch back → guest data; a storage event for the guest key is ignored while on the user key)

- [ ] **Step 2:** `node --test tests/store.test.js` → Expected: new tests FAIL.
- [ ] **Step 3: Implement.** Compare items with `JSON.stringify` of the item minus `updatedAt`; items keyed `type/id`.
- [ ] **Step 4:** `npm test` → Expected: all pass.
- [ ] **Step 5: Commit** `"Store tracks changed items and switches between guest and account copies"`

---

### Task 3: Semester through the store

**Files:**
- Modify: `js/timetable.js`, `js/today.js`, `js/main.js`
- Test: none new (selectors already take `semester`); checked in the browser in Task 8.

**Interfaces:**
- Consumes: `setSemester`, `data.semester`, `createStore({ legacySemester })`.

- [ ] **Step 1:** `timetable.js`: `loadSemesterSettings()` reads `data.semester` (same defaults when null: this week's Monday, 16 weeks); `saveSemesterSettings()` calls `store.update(d => setSemester(d, settings))` instead of writing `weekwise-semester-v1`. The semester inputs refresh from the store in its subscriber.
- [ ] **Step 2:** `today.js`: `readSemester()` returns `data.semester`; remove `SEMESTER_KEY`.
- [ ] **Step 3:** `main.js`: pass `legacySemester: () => { try { return JSON.parse(localStorage.getItem("weekwise-semester-v1")); } catch { return null; } }` to `createStore`.
- [ ] **Step 4:** `npm test` → all pass; `grep -n "weekwise-semester-v1" js/*.js` → only the `main.js` legacy reader.
- [ ] **Step 5: Commit** `"Read and save semester dates through the store"`

---

### Task 4: Pure sync rules (`js/sync.js`)

**Files:**
- Create: `js/sync.js`
- Test: `tests/sync.test.js`

**Interfaces:**
- Consumes: v4 data shape.
- Produces:
  - `SYNC_TYPES = ["courses","classes","exams","todos","notes","focusSessions"]`
  - `docId(key)`: `"notes/n1"` → `"notes_n1"`, `"settings/semester"` → `"settings_semester"`; `keyOf(docId)` the reverse (split at the first `_`).
  - `docFor(data, key)` → `{ id: docId, doc }` where `doc` is the item fields + `editedAt` (its `updatedAt`), or `{ deletedAt, editedAt: deletedAt }` for a tombstone. (`updatedAt` server stamp is added by `cloud.js`.)
  - `effectiveTime(doc)` → ms: `min(Date.parse(doc.editedAt), doc.updatedAtMs)` where `updatedAtMs` is the server time in ms (absent for local pending writes → just `editedAt`).
  - `mergeRemote(data, remoteDocs)` → new data. `remoteDocs: Array<{ id, doc }>` (doc has `updatedAtMs`). Per key: skip if the key is in `data.pendingSync`; otherwise the remote copy (item or tombstone) replaces the local one when its effective time is later than the local `updatedAt`/tombstone time, or when the local side has nothing. Then `foldCourses`.
  - `foldCourses(data, nowIso)` → `{ data, changedKeys }`: same-name courses (trim, lower case) keep the earliest `createdAt` (tie → lowest `id`); the loser gets a tombstone; classes/exams/todos/notes/focusSessions pointing at it are re-pointed and stamped `nowIso`; all touched keys returned.
  - `firstSignInCase({ guestHasData, cloudHasData, guestClaimed })` → `"empty" | "download" | "upload" | "ask"`; when `guestClaimed` the guest side counts as empty.
  - `firstSignIn(device, cloud, choice, { newId, nowIso, migratedAt })` → `{ data, pendingKeys }` where `cloud` is v4 data built from the cloud docs and `choice` is `"merge" | "use-account" | "use-device"`:
    - merge: identical items (ignoring `updatedAt`) → one; different with both `updatedAt !== migratedAt` (device) / real edit times → later wins; otherwise keep both — device copy gets `newId(prefix)` and, for notes, title + ` (from this device)`. Then `foldCourses`. `pendingKeys` = every key whose result differs from the cloud side.
    - use-account: cloud data; every device-only key not in the cloud gets no tombstone (it was never uploaded) — result is cloud data, `pendingKeys` empty.
    - use-device: device data; every cloud key missing from it gets a tombstone at `nowIso`; `pendingKeys` = every device key + those tombstones.
  - `cloudToData(remoteDocs)` → v4 data (via `normalizeData`).

- [ ] **Step 1: Write failing tests** in `tests/sync.test.js` (one per bullet below, exact values):
  - `docId and keyOf round-trip` incl. an id containing `_`
  - `effectiveTime clamps a future editedAt to the server time` (`editedAt 2030-01-01`, `updatedAtMs` of `2026-12-17` → the 2026 ms)
  - `newer remote edit replaces the local item`, `older remote edit is ignored`
  - `tombstone beats older edit` (local note `updatedAt` Dec 10, remote tombstone `deletedAt` Dec 11 → note gone, tombstone kept); and `edit after tombstone brings the item back`
  - `pending local edit beats incoming remote` (key in `pendingSync`, remote newer → local kept)
  - `foldCourses keeps the earliest course and re-points its todo` (courses `Maths` c2 created Dec 1, `maths ` c1 created Dec 5 → c2 kept, todo of c1 now `courseId c2`, keys `courses/c1`, `todos/t1` returned)
  - `foldCourses breaks createdAt ties by lowest id`
  - `firstSignInCase` table: (F,F,F)→empty, (F,T,F)→download, (T,F,F)→upload, (T,T,F)→ask, (T,T,T)→download, (T,F,T)→empty
  - `merge keeps one copy of identical items`
  - `merge keeps both copies when times are migration-only` (same note id, different content, both stamped `migratedAt` → two notes, device one titled `"Lab 2 (from this device)"`, new id)
  - `merge picks the later real edit`
  - `use-device tombstones cloud-only items`
  - `use-account takes the cloud data unchanged`

- [ ] **Step 2:** `node --test tests/sync.test.js` → Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `js/sync.js` (pure: no DOM, no storage, no Firebase).
- [ ] **Step 4:** `npm test` → all pass.
- [ ] **Step 5: Commit** `"Add pure sync merge rules"`

---

### Task 5: Firestore adapter and sync engine

**Files:**
- Create: `vendor/firebase/firebase-firestore.js` (13.5.1 from `https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js`, its `firebase-app.js` import rewritten to `./firebase-app.js`), `js/cloud.js`, `js/syncengine.js`, `firestore.rules`
- Modify: `js/auth.js` (export the cached app/auth loader for cloud.js; `profileOf` adds `uid`), `vendor/firebase/VERSION`
- Test: `tests/syncengine.test.js`, `tests/auth.test.js`

**Interfaces:**
- Consumes: Task 2 store API, Task 4 `sync.js`.
- Produces:
  - `auth.js`: `loadFirebase()` → `Promise<{ app, auth, api }>` (the existing cached `loadAuth`, exported); `profileOf` returns `{ uid, displayName, email, photoURL }`; `deleteCurrentUser()` (re-auth with the Google popup on `auth/requires-recent-login`, then retry once).
  - `cloud.js` (all async, the only Firestore caller; rejects with code `"load-failed"` like auth.js):
    - `listenItems(uid, onDocs, onError)` → unsubscribe; `onDocs(Array<{ id, doc }>, { fromCache })`, `doc.updatedAtMs` from the server timestamp (`null` while pending).
    - `listenUser(uid, onUser)` → unsubscribe; `onUser({ deletedAt } | null)`.
    - `writeDocs(uid, Array<{ id, doc }>)` — batches of ≤450, sets `updatedAt: serverTimestamp()`, creates `users/{uid}` `{ dataVersion: 4, createdAt }` with merge.
    - `readAll(uid)` → `Array<{ id, doc }>` (first sign-in).
    - `deleteAll(uid)` — sets `deletedAt` on `users/{uid}` first, then deletes every item doc and the user doc.
  - `syncengine.js`: `startSync({ store, uid, cloud, onStatus, onAccountDeleted, setTimer = setTimeout, clearTimer = clearTimeout, debounceMs = 2000 })` → `{ syncNow(): Promise<void>, stop(), lastSyncedAt(): number|null }`.
    - On start and on every store notify with `source: "local"`: (re)arm the debounce; when it fires, upload `docFor` of every `pendingSync` key via `cloud.writeDocs`, then `store.confirmSynced` with the uploaded times, then `onStatus("synced")`. While a write is in flight or pending: `onStatus("syncing")`. A rejected write → `onStatus("offline")`, keys stay pending, retried on the next change or `syncNow`.
    - `listenItems` docs → `store.applyRemote(d => Object.assign(d, mergeRemote(d, docs)))`; fold-created keys go into `pendingSync` via a normal `update`.
    - `listenUser` with `deletedAt` → `stop()`, clear `pendingSync`, call `onAccountDeleted()`.
    - Cloud load failure → `onStatus("offline")`, no throw.
  - `firestore.rules`:
    ```
    rules_version = '2';
    service cloud.firestore {
      match /databases/{db}/documents {
        match /users/{uid} {
          allow read, write: if request.auth != null && request.auth.uid == uid;
          match /items/{item} {
            allow read, delete: if request.auth != null && request.auth.uid == uid;
            allow create, update: if request.auth != null && request.auth.uid == uid
              && request.resource.data.updatedAt == request.time
              && request.resource.data.editedAt is string
              && request.resource.size() < 900000;
          }
        }
      }
    }
    ```
    (If `request.resource.size()` is rejected by the console, drop that line and ledger it.)

- [ ] **Step 1: Write failing tests** in `tests/syncengine.test.js` with a fake cloud (in-memory map, controllable listener, `writeDocs` that can be made to reject) and manual timers:
  - `local edit uploads after the debounce and clears pending`
  - `failed upload reports offline and keeps the key pending; syncNow retries`
  - `remote doc from the listener appears in the store with source cloud`
  - `pending local edit beats incoming remote` (end to end through the engine)
  - `account deleted elsewhere stops sync and calls onAccountDeleted`
  - `cloud load failure reports offline` (`listenItems` rejects → status `offline`, no unhandled rejection)
  - In `tests/auth.test.js`: `profileOf includes uid` (export `profileOf` for the test).
- [ ] **Step 2:** `node --test tests/syncengine.test.js` → Expected: FAIL.
- [ ] **Step 3:** Download and rewrite the Firestore bundle (`curl -o vendor/firebase/firebase-firestore.js …`, then `sed` the `https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js` import to `./firebase-app.js`; `grep -n "gstatic" vendor/firebase/firebase-firestore.js` → no output). Implement `cloud.js`, `syncengine.js`, `firestore.rules`, the auth.js changes.
- [ ] **Step 4:** `npm test` → all pass.
- [ ] **Step 5: Commit** `"Add Firestore adapter, sync engine and security rules"`

---

### Task 6: Accounts know their uid; status and time labels

**Files:**
- Modify: `js/account.js`
- Test: `tests/account.test.js`

**Interfaces:**
- Produces:
  - `parseAccount` / `googleAccount` carry `uid` (string; a google preference without `uid` parses with `uid: ""`, meaning "phase-1 device, not yet linked").
  - `accountDataKey(uid)` → `` `weekwise-data-v2-user-${uid}` ``.
  - `GUEST_CLAIM_KEY = "weekwise-guest-claimed-v1"` (value: the uid that took the guest data).
  - `syncStatusLabel(state)`: `"synced"` → `Synced`, `"syncing"` → `Syncing…`, `"offline"` → `Offline — changes will sync`.
  - `lastSyncedLabel(ms, nowMs)`: null → `Not synced yet`; < 60 s → `Last synced just now`; < 60 min → `Last synced 5 min ago`; same day → `Last synced at 14:05` (use `ui.js` time formatting); else `Last synced on 3 Dec`.
- [ ] **Step 1:** Failing tests for each bullet (exact strings above). **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** `npm test` → pass. **Step 5: Commit** `"Accounts carry the Google uid; sync status labels"`

---

### Task 7: Wire sync into the app

**Files:**
- Modify: `js/main.js`, `js/profile.js`, `index.html`, `styles.css`

**Interfaces:**
- Consumes: everything above.

- [ ] **Step 1: Start-up.** Create the store on the guest key; if the preference is google with a `uid` and `store.hasSaved(accountDataKey(uid))`, `switchTo(that key, { trackPending: true })` before the first render, then `startSync`. A google preference without a uid, or without an account copy, runs the first-sign-in flow once `watchUser` reports the user.
- [ ] **Step 2: First sign-in flow** (`beginAccount(user)` in main.js, also called after a successful sign-in on the welcome or profile page — this fixes the phase-1 minor "signing in from the profile page starts no watcher"): `readAll(uid)` (offline → keep the person on guest data with toast "Couldn't reach your account. Try again when you're online." and stay signed out of sync); compute `firstSignInCase` with `guestHasData = hasAnyData(guest data)`, `guestClaimed = readPreference(GUEST_CLAIM_KEY) !== null`; on `"ask"` show the `#sync-choice` dialog (new `<dialog>` in index.html with the three buttons, exact copy) and for the two replace options a `confirm()` that includes `This can't be undone`; build the account copy with `firstSignIn`, `switchTo(accountDataKey(uid), { trackPending: true })`, `applyRemote` the result, add `pendingKeys` via `update`, write `GUEST_CLAIM_KEY` when guest data was taken in (upload or merge or use-device), then `startSync`.
- [ ] **Step 3: Sign out / other tab:** sign-out stops the engine and `switchTo(DATA_KEY, { trackPending: false })`; the `ACCOUNT_KEY` storage listener does the same switch for the new mode. `onAccountDeleted` = sign out + toast "This account was deleted on another device."
- [ ] **Step 4: Header status:** signed in, the engine's `onStatus` sets the existing `#auto-save-status` via `setSaveStatus(state, syncStatusLabel(state))`; the store subscriber shows `Auto-saved` only for guests.
- [ ] **Step 5: Profile:** in the Account box add `#profile-last-synced` (text from `lastSyncedLabel`, refreshed each minute while visible), `#profile-sync-now` (calls `syncNow`), `#profile-delete-account` (confirm dialog with the exact copy and a "Remove it from this device" checkbox → `cloud.deleteAll`, `deleteCurrentUser`, remove the account copy only if ticked, then the normal signed-out path). All hidden for guests (respect the existing `[hidden]` rule).
- [ ] **Step 6:** `npm test` → pass. **Commit** `"Sync signed-in data across devices: start-up, first sign-in choice, status, profile controls"`

---

### Task 8: Privacy page, docs, and browser check

**Files:**
- Create: `privacy.html` (same stylesheet; sections: what is stored, where, why, how to delete, guests send nothing; link back to `./`)
- Modify: `README.md` (guest vs signed-in wording, privacy link, Firestore setup steps from the spec, module table rows for `sync.js`, `cloud.js`, `syncengine.js`, saved-data example at version 4), `CLAUDE.md` (Data section: version 4, per-account keys, `GUEST_CLAIM_KEY`; Sign-in section: sync is live), profile page link to `privacy.html`.

- [ ] **Step 1:** Write the docs and page. **Step 2:** `npm test` → pass.
- [ ] **Step 3: Browser check** (preview `weekwise`; the person creates the Firestore database and publishes the rules first):
  - Guest: no Firestore request in the network list; semester edit survives reload; header says `Auto-saved`.
  - Guest with data → sign in → `Merge both` dialog appears (account empty: upload with no dialog).
  - Two tabs signed in as the same account but with one tab's sync pointed at the same uid: an edit in one appears in the other within a few seconds, header `Synced`.
  - DevTools offline: edit → `Offline — changes will sync`; back online → `Synced`, the other tab gets it.
  - Sign out → guest data shown, account copy not shown; sign in again → instant, no dialog.
  - Desktop and 375 px, all five themes, XSS course name renders as text.
- [ ] **Step 4: Commit** `"Add privacy page and document sync"`

---

## Execution notes

- The person must do the Firebase console steps (create Firestore, paste `firestore.rules`) before Task 8's browser check; everything up to then is testable in Node.
- Delete account is checked in the browser only with a throwaway Google account the person chooses, never their main one, and only with their go-ahead at that moment.
