# Course Hub Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make courses real in WeekWise: a Courses tab and course page, notes with many notes, and exams, to-dos, classes, notes and focus time linked to courses, with existing data converted automatically.

**Architecture:** Split the single `app.js` into native ES modules under `js/`, loaded with `<script type="module">`, with no build step. One store module owns all saved data (a versioned object under one `localStorage` key) and exposes pure data operations. UI modules read from the store and subscribe to its changes. Pure logic (store, conversion, selectors, highlighter) is unit-tested with Node's built-in test runner. UI is verified in the browser.

**Tech Stack:** Plain HTML, CSS and JavaScript (ES modules), `localStorage`, Node 24 `node:test` for unit tests. No dependencies.

**Spec:** `docs/superpowers/specs/2026-12-16-course-hub-design.md`. Read it before starting. It defines every screen, rule and the data shape.

## Global Constraints

- No build step, no third-party JavaScript, no npm dependencies. `package.json` exists only to run `node --test`.
- Static site served over HTTP (GitHub Pages; locally `python -m http.server 5173`, configured in `.claude/launch.json` as `weekwise`).
- All saved data lives in `localStorage` under `weekwise-data-v2`, owned only by `js/store.js`. Settings keep their current keys: `weekwise-theme-v1`, `weekwise-weekends-v1`, `weekwise-semester-v1`, `weekwise-pomodoro-chime-v1`.
- Version 1 keys, read only during conversion and never written or deleted: `weekwise-courses-v1` (classes), `weekwise-exams-v1`, `weekwise-todos-v1`, `weekwise-notes-v1`.
- Course name: trimmed, 1–120 characters, unique ignoring case. Credits: optional, 0–30, decimals allowed. Weekly focus goal: optional hours, greater than 0 and at most 168.
- New note title: `Untitled note`. Weeks run Monday 00:00 to Sunday 23:59:59.999 local time.
- Must work at 375px width and in all five themes (Mint, Lemon, Peach, Dusk, Pine), with the existing neo-brutalist styling.
- All user-entered text (course names, note titles, exam and to-do titles, venues) is rendered with `textContent`, never `innerHTML`. The only HTML inserted is sanitised note content and highlighter output.
- Unchanged behaviour: PDF export (print styles), `.ics` calendar export, code blocks, the five themes, cross-tab updates.
- Work on a branch `course-hub` created from `neo-brutalist-redesign`.

## Review Focus

1. **Course names that differ only by case or spacing** ("calculus ii " vs "Calculus II") should match the existing course, never create a duplicate. Pinned in Task 3 (`ensureCourse`, `addCourse`) and Task 4 (conversion grouping).
2. **Corrupt or partial saved data** (v2 JSON unreadable, `exams` not an array, a class missing fields, a v1 key holding garbage) should load whatever is valid and never crash. Pinned in Task 3 (`normalizeData`) and Task 4 (`migrateV1`).
3. **HTML in user text** (a course or note named `<img src=x onerror=alert(1)>`) should show as literal text everywhere. Pinned in Task 6 and Task 7 browser checks.
4. **Storage full** (`setItem` throws `QuotaExceededError`) should leave the in-memory state usable, return `false` from `update`, and show "Save failed". Pinned in Task 3 (store test) and Task 5 (status wiring).
5. **Deleting a course that something points at** (the open course page, the Pomodoro "Studying:" choice, the open note's course) should reset those to the list, "No course" and "No course", with no errors. Pinned in Task 3 (`deleteCourse` test) and Task 6 browser check.

---

## File Structure

| File | Responsibility |
|---|---|
| `package.json` | `{"private": true, "type": "module", "scripts": {"test": "node --test tests/"}}` |
| `js/main.js` | Entry point: creates the store, starts modules, hash routing (`#timetable`, `#courses`, `#courses/<id>`, `#study-hub`, `#notes`), theme picker |
| `js/ui.js` | Shared DOM-free helpers: dates, time formatting, colour palette, ids, `escapeHtml` |
| `js/highlight.js` | Language table and `highlightCode` (pure, moved from `app.js`) |
| `js/store.js` | Data shape, `normalizeData`, `migrateV1`, data operations, `createStore` |
| `js/selectors.js` | Pure read helpers: week bounds, focus totals, next class, coming up, note grouping and search |
| `js/editor.js` | Sanitiser, Markdown in/out, rich-text toolbar (DOM) |
| `js/codeblocks.js` | Code block editing (DOM, moved from `app.js`) |
| `js/timetable.js` | Week grid, class form with course field, PDF, `.ics` export |
| `js/study.js` | Exams, to-dos, Pomodoro with "Studying:" picker and focus recording |
| `js/courses.js` | Courses tab, course form, course page |
| `js/notes.js` | Notes list, search, open note, course tag, downloads, delete |
| `tests/*.test.js` | Unit tests for `ui`, `highlight`, `store`, `selectors` |
| `app.js` | Deleted at the end of Task 2 |

---

### Task 1: Test setup and pure helpers out of `app.js`

**Files:**
- Create: `package.json`, `js/ui.js`, `js/highlight.js`, `tests/ui.test.js`, `tests/highlight.test.js`
- Modify: none yet (`app.js` stays as is until Task 2)

**Interfaces:**
- Produces, `js/ui.js`:
  - `PALETTE: string[]` (the 18 colours from `app.js` lines 3–7)
  - `DAYS: string[]` (Monday…Sunday)
  - `newId(prefix: string): string`, returning `prefix + "_" + random`, unique per call
  - `localDateString(date: Date): string` (`YYYY-MM-DD`)
  - `parseLocalDate(value: string): Date | null`
  - `minutes(hhmm: string): number`
  - `formatTime(hhmm: string): string`, the same output as today's `formatTime`
  - `validTime(v): boolean`, `validColor(v): boolean`
  - `colorForName(name: string): string`, same as today
  - `escapeHtml(text: string): string`
- Produces, `js/highlight.js`:
  - `codeLanguages`, `codeLanguageAliases`
  - `highlightCode(code: string, languageId: string): string`
  - All moved unchanged from `app.js`.

- [ ] **Step 1: Write failing tests.**
  - `tests/ui.test.js`:
    - `minutes("09:30") === 570`
    - `localDateString(new Date(2026, 11, 7)) === "2026-12-07"`
    - `parseLocalDate("2026-02-30") === null`
    - `validColor("#E36B2C") === true`
    - `escapeHtml("<a&b>") === "&lt;a&amp;b&gt;"`
    - two `newId("c")` calls differ and start with `"c_"`
  - `tests/highlight.test.js`:
    - `highlightCode("def f(): pass", "python")` contains `<span class="tok-keyword">def</span>` and `<span class="tok-function">f</span>`
    - `highlightCode("<b>", "plaintext") === "&lt;b&gt;"`
    - for every language id, `highlightCode` on its sample from the code-block test leaves the text intact once tags are stripped and entities decoded
- [ ] **Step 2: Run `npm test`.** Expected: FAIL (modules missing).
- [ ] **Step 3: Create `package.json` and move the helpers.** Move them verbatim into `js/ui.js` and `js/highlight.js` as named exports, with no DOM access in either file.
- [ ] **Step 4: Run `npm test`.** Expected: all pass.
- [ ] **Step 5: Commit** `package.json js/ui.js js/highlight.js tests/` with the message `Add node test setup and extract pure helpers`.

### Task 2: Split the rest of `app.js` into modules with no change in behaviour

**Files:**
- Create: `js/main.js`, `js/editor.js`, `js/codeblocks.js`, `js/timetable.js`, `js/study.js`, `js/notes.js`
- Modify: `index.html` (replace `<script src="app.js" defer>` with `<script type="module" src="js/main.js">`)
- Delete: `app.js`

**Interfaces:**
- Consumes: Task 1 exports. Every module imports helpers instead of redefining them.
- Produces: each UI module exports `init(context)`, where `context = { showToast(message: string): void }` for now. Task 5 adds `store`.
  - `js/editor.js` exports `sanitizeNoteHtml(html)`, `markdownToSafeHtml(md)` and `htmlToMarkdown(html)`. The last is today's `noteAsMarkdown` logic, taking HTML as input.
  - `js/codeblocks.js` exports `hydrateCodeBlocks(root)`, `serializeEditorHtml(root)` (today's `serializeNoteHtml`, taking the editor element) and `attachCodeBlockEditing(root, { onChange })`.

- [ ] **Step 1: Move the code by area** into the files above, keeping the current `localStorage` keys and behaviour. Module-level state replaces the IIFE closure.
- [ ] **Step 2: Run `npm test` and `node --check` on each file in `js/`.** Expected: tests pass, no syntax errors.
- [ ] **Step 3: Browser regression check.** Start the `weekwise` preview, reload hard and confirm all of the following:
  - adding, editing and removing a class
  - Clear all
  - the weekend toggle
  - semester progress
  - adding, ticking and deleting exams and to-dos
  - Pomodoro start and reset
  - typing a note with a Python code block, then reload: it's still there and coloured
  - the Markdown download contains ` ```python `
  - theme switching, including Dusk
  - no console errors
- [ ] **Step 4: Commit** `index.html js/ app.js` with the message `Split app.js into ES modules`.

### Task 3: Store: data shape, validation and operations

**Files:**
- Create: `js/store.js`, `tests/store.test.js`

**Interfaces:**
- Produces:
  - `DATA_KEY = "weekwise-data-v2"`
  - `V1_KEYS = { classes: "weekwise-courses-v1", exams: "weekwise-exams-v1", todos: "weekwise-todos-v1", notes: "weekwise-notes-v1" }`
  - `emptyData(): Data`. `Data` is exactly the spec's JSON shape with `version: 2`: `courses`, `classes`, `exams`, `todos`, `notes` and `focusSessions` arrays, plus `openNoteId` and `lastFocusCourseId`, both `string | null`.
  - `normalizeData(raw: unknown): Data`. Keeps valid items and drops invalid ones:
    - a class needs a known `courseId`, a valid day and times inside 08:00–20:00 with end after start
    - `courseId` values pointing at missing courses become `null`
  - `addCourse(data, fields): { ok: true, course } | { ok: false, error: "name-required" | "name-too-long" | "name-taken" }`
  - `updateCourse(data, id, fields)`: same result shape, with `{ ok: false, error: "not-found" }` for an unknown id
  - `ensureCourse(data, name, color): courseId`. Matches an existing course on the trimmed name, ignoring case, or creates one.
  - `deleteCourse(data, id): { removedClasses: number }`. Removes the course's classes. Sets `courseId` to `null` on its exams, to-dos, notes and focus sessions, and on `lastFocusCourseId` if it matches.
  - `addFocusSession(data, { courseId, minutes, endedAt })`
  - `createStore({ storage, now, newId, markdownToHtml, onOldVersion })`, returning:
    - `get(): Data`, a read-only snapshot (`structuredClone` per call is fine)
    - `update(mutator: (draft: Data) => void): boolean`. Mutates a clone, validates, writes `DATA_KEY` and notifies subscribers. On a write error it keeps the new state in memory, notifies with `meta.saveFailed = true` and returns `false`.
    - `subscribe(listener: (data: Data, meta: { source: "local" | "other-tab", saveFailed?: boolean }) => void): () => void`
    - `handleStorageEvent({ key, newValue })`. When `key === DATA_KEY`, it reloads and notifies with `source: "other-tab"`. When `key` is a value in `V1_KEYS`, it calls `onOldVersion()`.
  - All operations mutate the `data` argument in place and are meant to be called inside `store.update`.

- [ ] **Step 1: Write failing tests in `tests/store.test.js`**, using a fake storage made from a `Map` with `getItem`, `setItem` and `removeItem`:
  - `addCourse` rejects `"   "` with `name-required`, rejects a 121-character name with `name-too-long`, and rejects `"calculus ii"` when `"Calculus II"` exists with `name-taken`.
  - `ensureCourse(data, " Calculus II ", "#000000")` returns the existing id and doesn't add a course.
  - `deleteCourse` on a course with 2 classes, 1 exam, 1 note, 1 focus session and `lastFocusCourseId` set: returns `{ removedClasses: 2 }`, and the exam, note and session have `courseId === null` and `lastFocusCourseId === null`.
  - `normalizeData({ version: 2, exams: "x", classes: [{ courseId: "missing" }] })` returns empty `exams` and empty `classes` and doesn't throw. `normalizeData(null)` deep-equals `emptyData()`.
  - Storage full: after a successful first `update`, a storage whose `setItem` throws makes the next `update` return `false`. `get()` reflects the change and the subscriber receives `saveFailed: true`.
  - `handleStorageEvent({ key: "weekwise-exams-v1" })` calls `onOldVersion` once. `handleStorageEvent({ key: DATA_KEY, newValue: JSON of data with one course })` notifies with `source: "other-tab"`, and `get().courses.length === 1`.
- [ ] **Step 2: Run `npm test`.** Expected: the store tests fail.
- [ ] **Step 3: Implement `js/store.js`** to the interfaces above, with no DOM and no global `localStorage` access.
- [ ] **Step 4: Run `npm test`.** Expected: all pass.
- [ ] **Step 5: Commit** with the message `Add versioned data store with course operations`.

### Task 4: Conversion from version 1

**Files:**
- Modify: `js/store.js`, `tests/store.test.js`

**Interfaces:**
- Produces: `migrateV1(readKey: (key: string) => string | null, { newId, now, markdownToHtml }): Data`. `createStore` calls it on first load when `DATA_KEY` is absent, writes the result and never touches the v1 keys.

- [ ] **Step 1: Write failing tests.**
  - Fixture: v1 classes `"Calculus II"`/`#E36B2C` (Mon), `"calculus ii "`/`#E36B2C` (Thu tutorial) and `"Data & Society"`/`#1683B5`; one exam; two to-dos; note `{ title: "Week 1", content: "<p>hi</p>", format: "rich-html" }`. Expect:
    - 2 courses, the first named `"Calculus II"` with colour `#E36B2C`
    - 3 classes, both Calculus classes sharing one `courseId`
    - class ids preserved, and classes with no `name` or `color` fields
    - exams and to-dos copied with `courseId: null`
    - 1 note titled `"Week 1"` with content `<p>hi</p>`, `courseId: null`, and `openNoteId` equal to its id
  - A Markdown-format note calls the injected `markdownToHtml` and stores its result.
  - A note with empty content and title `""` or `"My study notes"` produces no note and `openNoteId: null`.
  - `readKey` returning `"{not json"` for exams still converts the classes and gives `exams: []`.
  - `createStore` with a storage already holding `DATA_KEY` doesn't call `migrateV1`. Spy through the `readKey` calls on the v1 keys.
- [ ] **Step 2: Run `npm test`.** Expected: fail.
- [ ] **Step 3: Implement `migrateV1`.** Follow the spec's "Conversion from version 1" steps 1–6. Hook it into `createStore`.
- [ ] **Step 4: Run `npm test`.** Expected: all pass.
- [ ] **Step 5: Commit** with the message `Convert version 1 data on first load`.

### Task 5: Wire the timetable and Study hub to the store; focus recording

**Files:**
- Create: `js/selectors.js`, `tests/selectors.test.js`
- Modify: `js/main.js`, `js/timetable.js`, `js/study.js`, `index.html`, `styles.css`

**Interfaces:**
- Consumes: `createStore`, `ensureCourse`, `addFocusSession` (Tasks 3–4). `markdownToSafeHtml` is passed as `markdownToHtml`.
- Produces, `js/selectors.js`:
  - `weekBounds(now: Date): { start: Date, end: Date }`, from Monday 00:00 to the next Monday 00:00 (end exclusive)
  - `focusMinutes(data, { courseId, now }): number`. `courseId: undefined` means all sessions. Counts sessions whose `endedAt` falls in the week.
- Produces: `context.store` is passed to every `init`. `main.js` forwards `window` `storage` events to `store.handleStorageEvent`, and shows "Save failed" on `meta.saveFailed`.

- [ ] **Step 1: Write failing selector tests.**
  - `weekBounds(new Date(2026, 11, 20, 23, 59))` (a Sunday) has a start of Mon 14 Dec 00:00.
  - `weekBounds(new Date(2026, 11, 21, 0, 0))` has a start of Mon 21 Dec.
  - `focusMinutes` with sessions on Sun 20 Dec 23:30 (25 min, course A) and Mon 21 Dec 09:00 (25 min, course A), with `now` on Wed 23 Dec, returns 25 for course A and 25 for all.
- [ ] **Step 2: Run `npm test`.** Expected: fail. Then implement `js/selectors.js`. Run again. Expected: pass.
- [ ] **Step 3: Timetable form.**
  - Replace the course name input with a text input plus `<datalist id="course-options">` of course names.
  - On save, inside `store.update`, call `ensureCourse(draft, name, selectedColor)`. When editing, only this class's `courseId` changes. The selected colour updates that course's `color`.
  - Tiles read their name and colour from the course.
  - Clear all asks "Remove all classes from your timetable? Your courses, exams, to-dos and notes stay." and removes classes only.
  - Removing one class asks `Remove this <type> of "<course name>" from your timetable?`.
  - `.ics` export reads course names through `courseId`.
- [ ] **Step 4: Study hub.**
  - The exam and to-do forms get `<select>` "Course" (first option "No course").
  - List items show a colour chip and course name when assigned.
  - Pomodoro gets a "Studying:" `<select>` that saves `lastFocusCourseId` on change.
  - When a focus countdown reaches zero (the `tickPomodoro` focus→break transition), call `addFocusSession` with the planned focus minutes and `endedAt` set to now. Reset or settings changes record nothing.
- [ ] **Step 5: Browser check.**
  - On a fresh profile with v1 data, seed it with the Task 4 fixture through DevTools before the first load. Confirm:
    - the timetable looks identical to before
    - both Calculus classes share a colour
    - recolouring one recolours both
    - adding a class named "calculus ii" joins the existing course
  - Set focus to 1 minute, pick a course, and let it finish: `focusSessions` gains one 1-minute entry.
  - Fill storage to the limit. In DevTools run `localStorage.setItem("pad", "x".repeat(5e6))`, repeating until it throws. Then edit a to-do: "Save failed" shows and the app keeps working. Remove `pad` afterwards.
  - Open a second tab and add an exam: it appears in the first tab.
- [ ] **Step 6: Commit** with the message `Link classes, exams, to-dos and focus time to courses`.

### Task 6: Courses tab and course page

**Files:**
- Create: `js/courses.js`
- Modify: `index.html` (new tab between Timetable and Study hub, `#courses` panel), `js/main.js` (routes), `js/selectors.js`, `tests/selectors.test.js`, `styles.css`

**Interfaces:**
- Consumes: `addCourse`, `updateCourse`, `deleteCourse`, `focusMinutes`. `timetable.openClassForm({ classId? , courseId? })` is exported from `js/timetable.js` in this task. `notes.openNote(noteId)` and `notes.createNote({ courseId })` come from Task 7. Until Task 7 lands, they switch to the Notes tab.
- Produces, `js/selectors.js`:
  - `nextClass(data, courseId, now): { cls, startsAt: Date } | null`. The soonest weekly occurrence, starting at or after `now`.
  - `nextClassLabel(next, now): string`. If it starts today and within 60 minutes: `Next class in <m>m`. If today: `Next class in <h>h` (hours rounded down). Otherwise: `Next class <Day3> HH:MM`, for example `Next class Thu 14:00`. The venue is appended as ` · <venue>` when set.
  - `comingUp(data, courseId, today: string): Array<{ kind: "todo" | "exam", id, title, date }>`. Unfinished to-dos and exams on or after `today`, sorted by date, then by kind.

- [ ] **Step 1: Write failing selector tests.**
  - `nextClass` on Wed 10:30 for classes Mon 10:00 and Thu 14:00 returns Thu.
  - On Mon 09:00 it returns Mon 10:00 the same day.
  - `nextClassLabel` gives `"Next class in 45m"`, `"Next class in 2h"` and `"Next class Thu 14:00"` for the matching inputs.
  - `comingUp` excludes a done to-do and a past exam, and orders the rest by date.
- [ ] **Step 2: Run `npm test`.** Expected: fail. Then implement. Run again. Expected: pass.
- [ ] **Step 3: Build the Courses tab and course page.**
  - **Courses list:** coloured blocks showing name, code, next class and open to-do count, plus an empty state.
  - **Add course and Edit course form:** name, colour palette, code, instructor, credits and weekly focus goal, showing `addCourse` errors as text: "Enter a course name.", "Course names can be up to 120 characters." and "You already have a course with that name.".
  - **Course page (layout A):**
    - header with the next-class tag
    - Classes box with Add class, and each class opening `openClassForm`
    - Coming up box with Add exam or to-do, pre-filled with the course
    - Notes box with New note
    - Focus this week box, with a goal bar when a goal is set
    - one column under 760px
  - **Delete course** asks `Delete "<name>"? Its <n> classes will be removed. Its exams, to-dos, notes and focus history will be kept without a course.` and then routes to `#courses`.
  - **Unknown course id** in the URL routes to `#courses`.
- [ ] **Step 4: Browser check.**
  - Create, rename and recolour a course: the timetable tiles, Study hub chips and Pomodoro picker all update.
  - Name a course `<img src=x onerror=alert(1)>`: it shows as text everywhere and no alert fires.
  - Delete the course while its page is open and it's the "Studying:" choice: you land on the list, the picker shows "No course", and there are no console errors.
  - Check at 375px, and in Mint and Dusk.
- [ ] **Step 5: Commit** with the message `Add Courses tab and course page`.

### Task 7: Notes with many notes

**Files:**
- Modify: `js/notes.js`, `js/selectors.js`, `tests/selectors.test.js`, `index.html` (notes layout), `styles.css`, `js/courses.js` (hook up `openNote` and `createNote`)

**Interfaces:**
- Consumes: store notes and `openNoteId`; `serializeEditorHtml` and `hydrateCodeBlocks` (Task 2); `htmlToMarkdown`.
- Produces:
  - `js/selectors.js`:
    - `noteText(html: string): string` strips tags and decodes `&amp; &lt; &gt; &quot; &#39; &nbsp;`.
    - `groupNotes(data): Array<{ course: Course | null, notes: Note[] }>` groups notes by course, ordering course groups by name and putting "No course" last. Within each group, notes are newest `updatedAt` first.
    - `searchNotes(notes, query): Note[]` matches, ignoring case, on the title or `noteText(content)`. An empty query returns everything.
  - `js/notes.js`:
    - `openNote(noteId)`
    - `createNote({ courseId })`, which returns the new id, sets the title to `Untitled note`, selects the title and sets `openNoteId`.

- [ ] **Step 1: Write failing selector tests.**
  - `noteText("<p>a &amp; b</p><pre>x &lt; y</pre>")` contains `a & b` and `x < y`.
  - `groupNotes` puts "No course" last, orders the groups alphabetically and sorts each group newest first.
  - `searchNotes` finds a note whose only match is inside a `<pre data-language="python">` block, ignoring case.
- [ ] **Step 2: Run `npm test`.** Expected: fail. Then implement. Run again. Expected: pass.
- [ ] **Step 3: Build Notes layout A.**
  - **Side list:** search, + New note, then course-coloured groups.
  - **Open note:** an editable title saved through `update`, and a course tag `<select>`.
  - **Editor:** autosaves through `update`, setting `updatedAt` to now, with the existing 250ms debounce.
  - **Note menu:** Plain text, Markdown and Delete. Delete asks `Delete "<title>"? This can't be undone.`, then opens the next note or shows the empty state.
  - **Phone width (under 760px):** shows the list first. Opening a note hides the list and shows a back button.
  - The word count and downloads work on the open note.
- [ ] **Step 4: Browser check.**
  - Converted data shows the old note under "No course".
  - New note from a course page opens tagged with that course.
  - Search for a word that only appears in a code block: the note is found.
  - Move the note to another course: it changes group.
  - A note titled `<b>x</b>` shows as literal text in the list.
  - Delete the note.
  - Run the Markdown download.
  - Check at 375px, and in Pine.
- [ ] **Step 5: Commit** with the message `Turn Notes into many notes linked to courses`.

### Task 8: Old-version notice, README and full regression

**Files:**
- Modify: `js/main.js`, `index.html`, `styles.css`, `README.md`

**Interfaces:**
- Consumes: the `onOldVersion` callback of `createStore`.

- [ ] **Step 1: Wire `onOldVersion`.** It shows a persistent banner under the top bar, with role `alert`, reading exactly: `WeekWise is open in another tab running an older version. Changes made there won't appear here. Close or reload that tab.` A Dismiss button hides it until the next detection.
- [ ] **Step 2: Browser check.** With the app open, run `localStorage.setItem("weekwise-exams-v1", "[]")` from a second tab on the same origin: the banner appears in the first tab.
- [ ] **Step 3: Update `README.md`.**
  - Features: courses, the course page, many notes and focus per course.
  - Architecture: the module table, the store and the `weekwise-data-v2` shape.
  - Run locally: `npm test` for unit tests, and serve over HTTP.
  - Testing guide: the Task 5–7 browser checks.
  - Known limitations: the rollback note from the spec's "Old-version tabs after an update".
- [ ] **Step 4: Full regression.**
  - Run `npm test`.
  - Repeat the Task 2 Step 3 checklist.
  - Check PDF export print preview and `.ics` content.
  - Check every tab in all five themes at desktop width and at 375px.
  - Confirm there are no console errors.
- [ ] **Step 5: Commit** with the message `Add old-version notice and document the course hub`.
