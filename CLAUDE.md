# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Weekwise: a browser-only weekly timetable and study planner for students. Static site — no build step, no bundler, no npm dependencies, no accounts. Deployed to GitHub Pages straight from the repo (https://tzenyuan.github.io/weekwise-timetable/).

## Commands

- Run locally: `python -m http.server 5173`, open http://localhost:5173 (the `weekwise` entry in `.claude/launch.json` does this for preview_start). Must be served over HTTP: ES modules and a stable `localStorage` origin don't work from `file://`.
- All tests: `npm test` (Node's built-in runner: `node --test tests/*.test.js`).
- One file: `node --test tests/store.test.js`
- One test by name: `node --test --test-name-pattern="plaintext is only escaped" tests/highlight.test.js`
- After changing any file in `js/`, `vendor/` or `styles.css`: `npm run version-files`. It writes content versions (`?v=…`) and the import map into `index.html` and `privacy.html`; `tests/version.test.js` fails while they are out of date. Write imports without versions, and never edit the versions by hand.
- No linter or formatter is configured.

## Architecture

Native ES modules, entry `js/main.js` (loaded by `index.html`). `main.js` creates the store, does hash routing (`#timetable`, `#today`, `#calendar`, `#courses`, `#courses/<id>`, `#grades`, `#grades/past`, `#grades/settings`, `#study-hub`, `#notes`), the theme picker and the old-version notice.

The code is deliberately split into **pure logic** (unit-tested in Node, no DOM) and **screen modules** (DOM rendering only):

- Pure: `store.js` (data shape, validation, migrations, every data operation, `createStore`), `selectors.js` (all derived reads: `classesOn`, semester weeks, week bounds, next class, focus totals, Today lists, planner board contents, calendar months and `dayItems`), `ui.js` (dates, time formatting, colours, ids), `gradecalc.js` (all grade arithmetic and its wording; imports nothing from the app), `highlight.js` (code highlighter), `ical.js` (the `.ics` file's text), `mathtext.js` (when `$…$` is math, Markdown splitting, symbol templates).
- Screens: `timetable.js`, `calendar.js` (month, day list, event form), `today.js`, `board.js` (This week planner), `study.js` (exams, to-dos, Pomodoro), `courses.js`, `marks.js` (Marks card on the course page), `grades.js` (Grades tab, with `gradesettings.js`, `pastgrades.js` and `finishsemester.js`), `notes.js`, plus `dom.js` (helpers for the grade screens) and editor parts `editor.js` (HTML sanitiser, Markdown conversion, toolbar), `codeblocks.js`, `mathblocks.js`.

New rules go in `store.js`/`selectors.js` with tests in `tests/`; screen modules should stay rendering-and-input only. Tests cover store, selectors, gradecalc, ical, sync, ui, highlight and mathtext — screens are checked by hand (see "Testing guide" in README.md: desktop and ~375px width, all five themes).

### Data

- Guest data is one `localStorage` key, `weekwise-data-v2`; each signed-in account has its own copy, `weekwise-data-v2-user-<uid>`. Both are owned only by `store.js` (`createStore`, `switchTo`, `forget`). Every change goes through the store, which validates, stamps changed items' `updatedAt`, records tombstones in `deleted`, adds them to `pendingSync` when tracking, saves, then notifies screens to redraw (`meta.source`: local / cloud / other-tab / switch). Don't write those keys anywhere else.
- `DATA_VERSION` in `store.js` is currently **7** (the key name stays `-v2`). Version 4 added per-item `updatedAt`, `deleted`, `pendingSync`, `semester` and `migratedAt`. Version 5 added `classChanges` (one-week changes, id fixed as `x-<classId>-<date>`) and `semester.breaks` (week numbers). Version 6 added `assessments`, `courseGrades` (id fixed as `g-<courseId>`), `pastSemesters`, `pastCourses`, and the settings `gradeScale` and `gpaPlan`; `SETTINGS` lists the single synced objects. Version 7 added `events` (the student's own; weekly when `repeatUntil` is set). Changing the shape means bumping `DATA_VERSION` and adding a migration plus tests. Data with a higher version is shown read-only and never saved; unreadable data is copied to `weekwise-data-v2-corrupt-<time>` before starting empty.
- Old v1 keys (`weekwise-courses-v1`, etc.) are read once for conversion and never written or deleted.
- Settings use their own small keys and stay per device: `weekwise-theme-v1`, `weekwise-weekends-v1`, `weekwise-calendar-hidden-v1`, `weekwise-pomodoro-chime-v1`. Semester dates are in the data (synced); `weekwise-semester-v1` is only read once by the v4 migration. `weekwise-guest-claimed-v1` holds the uid that took this device's guest data.
- `classesOn(data, date)` in `selectors.js` is the only place that decides which classes happen on a date (one-week changes, breaks, semester dates). Don't loop over `data.classes` by weekday elsewhere.
- Grades appear only in the Grades tab and on course pages. No GPA or letter is shown while `gradeScale` is null. Past courses keep their own letter and points. Forms refuse weights over 100%, but synced data can exceed it, so readers must cope.
- Courses are matched by name ignoring case and surrounding spaces. Deleting a course deletes its classes, marks and grade but keeps its exams, events, to-dos, notes and focus sessions as unassigned.
- Other tabs pick up changes via the `storage` event.

### Notes content

Notes are stored as sanitised HTML. Code blocks and math are stored as source, not rendered output: math is `<span data-math>` (inline) / `<div data-math-display>` holding LaTeX, rendered at view time by the vendored KaTeX in `vendor/katex/` (a plain `<script>`, global `katex`, kept offline). Markdown export turns these back into fenced blocks and `$…$` / `$$…$$`.

### Sign-in

Optional Google sign-in via Firebase Auth and sync via Cloud Firestore, vendored in `vendor/firebase/` and loaded **only** through `js/auth.js` / `js/cloud.js` with dynamic `import()`, so guests and offline starts never need it. The `weekwise-account-v1` preference (rules in `js/account.js`) records guest/Google and the uid per device.

Sync (spec `docs/superpowers/specs/2026-12-17-cross-device-sync-design.md`): merge rules are pure in `js/sync.js` (tested), `js/syncengine.js` takes the cloud as a parameter (tested with a fake), `js/cloud.js` is the only Firestore caller, and `js/session.js` glues them to the store and UI. Cloud layout `users/{uid}/items/{type}_{id}` with `editedAt` + server `updatedAt`; `firestore.rules` is pasted into the Firebase console by hand.

### Security

User text goes into the DOM through `textContent`; note HTML passes through the sanitiser in `editor.js`. Keep it that way (README's testing guide checks course/note names like `<img src=x onerror=alert(1)>`).

## Workflow in this repo

Larger features get a design spec in `docs/superpowers/specs/` and a build plan in `docs/superpowers/plans/` (dated `YYYY-MM-DD-<topic>`) before code, then land as small commits. Keep README.md's feature list, module table and data section in step with changes.
