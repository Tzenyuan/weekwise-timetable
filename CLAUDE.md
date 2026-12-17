# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Weekwise: a browser-only weekly timetable and study planner for students. Static site — no build step, no bundler, no npm dependencies, no accounts. Deployed to GitHub Pages straight from the repo (https://tzenyuan.github.io/weekwise-timetable/).

## Commands

- Run locally: `python -m http.server 5173`, open http://localhost:5173 (the `weekwise` entry in `.claude/launch.json` does this for preview_start). Must be served over HTTP: ES modules and a stable `localStorage` origin don't work from `file://`.
- All tests: `npm test` (Node's built-in runner: `node --test tests/*.test.js`).
- One file: `node --test tests/store.test.js`
- One test by name: `node --test --test-name-pattern="plaintext is only escaped" tests/highlight.test.js`
- No linter or formatter is configured.

## Architecture

Native ES modules, entry `js/main.js` (loaded by `index.html`). `main.js` creates the store, does hash routing (`#timetable`, `#today`, `#courses`, `#courses/<id>`, `#study-hub`, `#notes`), the theme picker and the old-version notice.

The code is deliberately split into **pure logic** (unit-tested in Node, no DOM) and **screen modules** (DOM rendering only):

- Pure: `store.js` (data shape, validation, migrations, every data operation, `createStore`), `selectors.js` (all derived reads: week bounds, next class, focus totals, Today lists, planner board contents), `ui.js` (dates, time formatting, colours, ids), `highlight.js` (code highlighter), `mathtext.js` (when `$…$` is math, Markdown splitting, symbol templates).
- Screens: `timetable.js`, `today.js`, `board.js` (This week planner), `study.js` (exams, to-dos, Pomodoro), `courses.js`, `notes.js`, plus editor parts `editor.js` (HTML sanitiser, Markdown conversion, toolbar), `codeblocks.js`, `mathblocks.js`.

New rules go in `store.js`/`selectors.js` with tests in `tests/`; screen modules should stay rendering-and-input only. Tests cover store, selectors, ui, highlight and mathtext — screens are checked by hand (see "Testing guide" in README.md: desktop and ~375px width, all five themes).

### Data

- All app data is one `localStorage` key, `weekwise-data-v2`, owned only by `store.js`. Every change goes through the store, which validates, saves, then notifies screens to redraw. Don't write that key anywhere else.
- `DATA_VERSION` in `store.js` is currently **3** (the key name stays `-v2`). Changing the shape means bumping `DATA_VERSION` and adding a migration plus tests. Data with a higher version is shown read-only and never saved; unreadable data is copied to `weekwise-data-v2-corrupt-<time>` before starting empty.
- Old v1 keys (`weekwise-courses-v1`, etc.) are read once for conversion and never written or deleted.
- Settings use their own small keys: `weekwise-theme-v1`, `weekwise-weekends-v1`, `weekwise-semester-v1`, `weekwise-pomodoro-chime-v1`.
- Courses are matched by name ignoring case and surrounding spaces. Deleting a course deletes its classes but keeps its exams, to-dos, notes and focus sessions as unassigned.
- Other tabs pick up changes via the `storage` event.

### Notes content

Notes are stored as sanitised HTML. Code blocks and math are stored as source, not rendered output: math is `<span data-math>` (inline) / `<div data-math-display>` holding LaTeX, rendered at view time by the vendored KaTeX in `vendor/katex/` (a plain `<script>`, global `katex`, kept offline). Markdown export turns these back into fenced blocks and `$…$` / `$$…$$`.

### Sign-in

Optional Google sign-in via Firebase Auth, vendored in `vendor/firebase/` and loaded **only** through `js/auth.js` with dynamic `import()`, so guests and offline starts never need it. `js/firebase-config.js` is `null` until a project is set up. The `weekwise-account-v1` preference (rules in `js/account.js`) records guest/Google per device; signing in does not touch WeekWise data. Sync is a later phase (see `docs/superpowers/specs/2026-12-17-google-sign-in-design.md`).

### Security

User text goes into the DOM through `textContent`; note HTML passes through the sanitiser in `editor.js`. Keep it that way (README's testing guide checks course/note names like `<img src=x onerror=alert(1)>`).

## Workflow in this repo

Larger features get a design spec in `docs/superpowers/specs/` and a build plan in `docs/superpowers/plans/` (dated `YYYY-MM-DD-<topic>`) before code, then land as small commits. Keep README.md's feature list, module table and data section in step with changes (the module table and saved-data example currently lag behind: they're missing `today.js`, `board.js`, `mathtext.js`, `mathblocks.js` and show version 2).
