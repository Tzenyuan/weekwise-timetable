# Today and planning Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Today tab (day at a glance plus a "This week" planner board) and work days on to-dos.

**Architecture:** Data rules live in `js/store.js` as pure functions over the data object; read logic lives in `js/selectors.js` as pure functions; `js/today.js` renders both parts of the Today tab and handles drag, tap and keyboard planning. Everything is tested with `node --test`, then checked in the browser.

**Tech Stack:** Static native ES modules, no build step; Node 24 `node:test`; HTML5 drag and drop plus click/keyboard placement.

**Spec:** `docs/superpowers/specs/2026-12-16-today-and-planning-design.md`

## Global Constraints

- No install step, build tool, server or network; data never leaves the browser.
- All saved data goes through `js/store.js` under key `weekwise-data-v2`; `DATA_VERSION` becomes `3`.
- Dates are local `YYYY-MM-DD` strings (`localDateString`, `parseLocalDate` in `js/ui.js`); weeks run Monday to Sunday.
- Settings keys stay as they are: weekends `weekwise-weekends-v1` (`"true"` = on), semester `weekwise-semester-v1` (`{ start, weeks }`).
- Works at 375px wide, in all five themes (Mint, Lemon, Shu, Sumi, Yoru), by mouse, touch and keyboard, and respects `prefers-reduced-motion`.
- Existing neo-brutalist tokens (`--bw`, `--sh`, `--pop`, `--pop-surface`, course colour tiles) and the motion block are reused, not reinvented.
- Fixed values from the spec: "Due soon" = due within 2 days (or overdue); "Exams soon" = next 14 days; a day is "busy" at 4 or more unfinished planned to-dos.
- Tests: `npm test` (`node --test tests/*.test.js`) passes after every task.

## Rulings made while planning

- **Deadline moved earlier:** no screen edits a to-do's deadline today, so that rule has no trigger. It is not built in this layer; `canPlanOn` still refuses days after a future deadline.
- **Semester dates:** Today and the board show weekly classes only on dates inside the saved semester (`start` up to `start + weeks*7` days, end exclusive). With no saved semester setting, classes always show.
- **No-deadline to-dos:** the board's quick add makes the date optional. Study hub's list currently drops to-dos without a valid deadline; Task 6 makes it show them last, labelled "No deadline".

## Review Focus

1. **Page left open past midnight:** the minute refresh must recompute "today", so classes, carry-over and the highlighted column move to the new day. (Test: Task 4 step on `todayKey()` being read on every render.)
2. **Week across a month or year boundary** (Mon 28 Dec 2026 – Sun 3 Jan 2027): dates and labels must be right. (Test in Task 3.)
3. **To-do or class whose course was deleted** (`courseId: null`): it must still show, in a neutral colour, never crash. (Tests in Tasks 2 and 3.)
4. **Read-only store** (data from a newer version): a drop or tick must not look like it worked; `store.update` returns `false`, so show the existing "Save failed"-style toast and redraw from the store. (Step in Task 5.)
5. **A to-do planned in another tab:** the board and Today redraw on `source: "other-tab"` updates. (Step in Task 4.)

---

### Task 1: Work days and done dates in the store

**Files:**
- Modify: `js/store.js`, `js/study.js` (checkbox only)
- Test: `tests/store.test.js`

**Interfaces:**
- Produces (all in `js/store.js`, all mutate `data` in place and return `{ ok: true }` or `{ ok: false, error }`):
  - `DATA_VERSION = 3`
  - to-do shape: `{ id, title, deadline, done, courseId, workDays: string[], doneOn: string|null }`
  - `canPlanOn(todo, date, today) -> boolean`
  - `addWorkDay(data, todoId, date, today)` — errors `"not-found" | "done" | "invalid-date" | "past" | "after-deadline" | "already-planned"`
  - `removeWorkDay(data, todoId, date)` — errors `"not-found" | "not-planned"`; past dates allowed
  - `moveWorkDay(data, todoId, fromDate, toDate, today)` — errors as `addWorkDay` plus `"not-planned"`; on success `fromDate` is gone and `toDate` present
  - `unplanPast(data, todoId, today)` — removes every work day before `today`
  - `setTodoDone(data, todoId, done, today)` — sets `done`, sets `doneOn` to `today` when finishing, `null` when unfinishing; leaves `workDays` untouched

- [ ] **Step 1: Write the failing tests** in `tests/store.test.js`:

```js
test("version 2 to-dos gain empty workDays and doneOn on load", () => {
  const data = normalizeData({ version: 2, todos: [{ id: "t1", title: "Essay", deadline: "2026-12-18", done: true, courseId: null }] });
  assert.equal(data.version, 3);
  assert.deepEqual(data.todos[0].workDays, []);
  assert.equal(data.todos[0].doneOn, null);
});
test("workDays keep only real dates, unique and sorted", () => {
  const data = normalizeData({ todos: [{ id: "t1", title: "E", deadline: "", done: false, workDays: ["2026-12-17", "2026-02-30", "x", "2026-12-15", "2026-12-17"], doneOn: "nope" }] });
  assert.deepEqual(data.todos[0].workDays, ["2026-12-15", "2026-12-17"]);
  assert.equal(data.todos[0].doneOn, null);
});
test("canPlanOn: today up to the deadline; any day from today when overdue or no deadline", () => {
  const t = (deadline) => ({ deadline, done: false, workDays: [] });
  assert.equal(canPlanOn(t("2026-12-18"), "2026-12-16", "2026-12-16"), true);
  assert.equal(canPlanOn(t("2026-12-18"), "2026-12-19", "2026-12-16"), false);
  assert.equal(canPlanOn(t("2026-12-18"), "2026-12-15", "2026-12-16"), false);
  assert.equal(canPlanOn(t("2026-12-10"), "2026-12-30", "2026-12-16"), true);
  assert.equal(canPlanOn(t(""), "2027-03-01", "2026-12-16"), true);
});
test("addWorkDay refuses past, after-deadline, duplicate and done", () => { /* one assert.deepEqual per error code, then a success that sorts the list */ });
test("moveWorkDay moves one day and keeps the others", () => {
  const data = emptyData();
  data.todos.push({ id: "t1", title: "E", deadline: "2026-12-18", done: false, courseId: null, workDays: ["2026-12-16", "2026-12-17"], doneOn: null });
  assert.deepEqual(moveWorkDay(data, "t1", "2026-12-16", "2026-12-18", "2026-12-16"), { ok: true });
  assert.deepEqual(data.todos[0].workDays, ["2026-12-17", "2026-12-18"]);
});
test("removeWorkDay accepts a past day; unplanPast keeps today and later", () => { /* workDays ["2026-12-14","2026-12-15","2026-12-17"], today "2026-12-16" -> remove "2026-12-14" ok; unplanPast -> ["2026-12-17"] */ });
test("setTodoDone records and clears doneOn, keeps workDays", () => { /* finish -> doneOn "2026-12-16"; unfinish -> null; workDays unchanged both times */ });
test("a version 2 store loads, saves as version 3, and a version 2 reader would be read-only", () => {
  /* createStore over fakeStorage holding version 2 JSON; update(() => {}); saved JSON has version 3 */
});
```

- [ ] **Step 2: Run** `npm test` — Expected: the new tests FAIL (functions not exported / version 2).
- [ ] **Step 3: Implement** in `js/store.js`: bump `DATA_VERSION` to `3`; in `normalizeData` add `workDays` (filter with `parseLocalDate` and an exact round-trip check through `localDateString`, de-duplicate, sort) and `doneOn` (valid date or `null`); add the six exported functions with the signatures above. `canPlanOn(todo, date, today)` is true when `date` is a valid date, `date >= today`, and either the deadline is empty/invalid, the deadline is before `today` (overdue), or `date <= deadline`.
- [ ] **Step 4: Use `setTodoDone`** in `js/study.js` where the checkbox sets `entry.done` (line ~120), passing `localDateString(new Date())`.
- [ ] **Step 5: Run** `npm test` — Expected: all pass.
- [ ] **Step 6: Commit** — `git add js/store.js js/study.js tests/store.test.js && git commit -m "Store work days and done dates on to-dos (data version 3)"`

### Task 2: Selectors for the day at a glance

**Files:**
- Modify: `js/selectors.js`
- Test: `tests/selectors.test.js`

**Interfaces:**
- Consumes: to-do shape from Task 1.
- Produces (pure; `today` is `YYYY-MM-DD`, `now` is a `Date`, `semester` is `{ start, weeks } | null`):
  - `inSemester(date, semester) -> boolean` (true when `semester` is null)
  - `todayClasses(data, now, semester) -> Array<{ cls, course, state: "done" | "now" | "later" }>` sorted by start time; `course` is the course object or `null`
  - `currentOrNextClass(data, now, semester) -> { kind: "now", cls, course, minutesLeft } | { kind: "next", cls, course, minutesUntil } | { kind: "done" } | { kind: "none" }`
  - `todayLists(data, today) -> { planned: Todo[], carried: Array<{ todo, from }>, dueSoon: Todo[] }` — each unfinished to-do appears in at most one list, in that priority order
  - `examsSoon(data, today, days = 14) -> Array<{ exam, daysAway }>` nearest first, `0 <= daysAway <= days`
  - `focusToday(data, now) -> number` (minutes of sessions that ended on `now`'s local date)
  - `deadlineLabel(deadline, today) -> string` — `""` (no deadline), `"due today"`, `"due tomorrow"`, `"due Fri"` (2–6 days away, short weekday), `"due 3 Jan"` (7+ days), `"1 day late"`, `"N days late"`
  - `plannedDaysLabel(todo, today) -> string` — `"planned Tue, Thu"` from work days `>= today` (short weekdays, max 3 then `"+N"`), `""` if none

- [ ] **Step 1: Write the failing tests**, including these exact cases:
  - `todayClasses` on Wed 16 Dec 2026 13:10 with classes Wed 09:00–10:30, Wed 13:00–14:30, Wed 15:00–15:45, Thu 10:00: three results, states `done`, `now`, `later`; with `semester = { start: "2027-01-04", weeks: 12 }` → `[]`.
  - `currentOrNextClass` at 12:35 → `{ kind: "next", minutesUntil: 25 }`; at 13:10 → `{ kind: "now", minutesLeft: 80 }`; at 16:00 → `{ kind: "done" }`; on a day with no classes → `{ kind: "none" }`.
  - `todayLists` with today `"2026-12-16"`: a to-do with workDays `["2026-12-16"]` is in `planned` only even if due today; workDays `["2026-12-15"]` → `carried` with `from: "2026-12-15"`; workDays `["2026-12-15","2026-12-18"]` → in none of the three unless due within 2 days; due `"2026-12-18"` unplanned → `dueSoon`; due `"2026-12-19"` → nowhere; done to-dos → nowhere; a to-do with `courseId: null` is listed normally.
  - `examsSoon` includes day 0 and day 14, excludes day 15 and the past.
  - `focusToday` counts a session ended 00:05 today and not one ended 23:55 yesterday.
  - `deadlineLabel` for each label above; `plannedDaysLabel` for `["2026-12-15","2026-12-17","2026-12-18"]`, today `"2026-12-16"` → `"planned Thu, Fri"`.
- [ ] **Step 2: Run** `npm test` — Expected: new tests FAIL.
- [ ] **Step 3: Implement** the functions in `js/selectors.js`. Classes are weekly (`cls.day` 0 = Monday); a class is "now" when `start <= now < end`.
- [ ] **Step 4: Run** `npm test` — Expected: all pass.
- [ ] **Step 5: Commit** — `git commit -m "Add Today selectors: classes, due lists, exams, focus, labels"` (with the two files added).

### Task 3: Selector for the planner board

**Files:**
- Modify: `js/selectors.js`
- Test: `tests/selectors.test.js`

**Interfaces:**
- Consumes: Task 1 to-do shape; `inSemester` from Task 2.
- Produces:
  - `boardStartWeek(today, weekends) -> "YYYY-MM-DD"` — Monday of `today`'s week; when `weekends` is false and `today` is Saturday or Sunday, the next Monday.
  - `boardWeek(data, weekStart, { weekends, today, semester }) -> { days, tray }` where
    - `days`: one entry per shown date: `{ date, isToday, isPast, classes: Array<{ cls, course }>, todos: Array<{ todo, done }>, due: Todo[], exams: Exam[], busy }`
    - Monday–Friday always; Saturday and Sunday when `weekends` is true **or** that weekend day has any planned to-do, unfinished to-do due, or exam.
    - `todos` on a day: to-dos with that date in `workDays` that are unfinished, or finished with `doneOn === today`.
    - `due`: unfinished to-dos whose deadline is that date. `busy`: 4 or more unfinished planned to-dos.
    - `tray`: unfinished to-dos with no work day `>= today`, as `{ todo, carriedFrom }` (`carriedFrom` = latest past work day or `null`), sorted by deadline ascending, no-deadline last, then title.

- [ ] **Step 1: Write the failing tests**:
  - `boardStartWeek("2026-12-19", false)` → `"2026-12-21"`; `boardStartWeek("2026-12-19", true)` → `"2026-12-14"`; `boardStartWeek("2026-12-16", false)` → `"2026-12-14"`.
  - Week of `"2026-12-28"` returns dates `"2026-12-28"` … `"2027-01-01"` (weekends off).
  - Weekends off but a to-do planned on `"2026-12-19"` → the week has 6 days, including Saturday only.
  - Busy: 4 unfinished planned to-dos on one day → `busy: true`; 3 → false; a finished one does not count.
  - A to-do finished today stays in its day's `todos` with `done: true`; finished yesterday is gone.
  - Tray order: due 17th, due 20th, no deadline; a to-do with only past work days has `carriedFrom` set.
  - A class with `courseId` pointing to no course yields `course: null` without throwing.
- [ ] **Step 2: Run** `npm test` — Expected: new tests FAIL.
- [ ] **Step 3: Implement** `boardStartWeek` and `boardWeek` in `js/selectors.js`.
- [ ] **Step 4: Run** `npm test` — Expected: all pass.
- [ ] **Step 5: Commit** — `git commit -m "Add planner board selector"`.

### Task 4: Today tab and the day at a glance

**Files:**
- Create: `js/today.js`
- Modify: `index.html`, `js/main.js`, `styles.css`

**Interfaces:**
- Consumes: Task 2 selectors; `setTodoDone` from Task 1; `context` from `main.js` (`store`, `showToast`, `readPreference`, `navigate`).
- Produces: `export function init(context)` and `export function showToday()` in `js/today.js`; the board container `#today-board` (empty until Task 5) for Task 5 to fill.

- [ ] **Step 1: Markup** in `index.html`: a new first tab `<button class="app-tab" id="today-tab" role="tab" aria-controls="today-page">Today</button>` and a `<section class="app-page" id="today-page" role="tabpanel" aria-labelledby="today-tab" hidden>` with: a heading showing the long date; `#today-next` (next card); `#today-classes`; `#today-lists` (groups "Planned for today", "Carried over", "Due soon"); `#today-exams`; `#today-focus`; and `#today-board`.
- [ ] **Step 2: Routing** in `js/main.js`: add `today: ["today-page", "today-tab", "#today"]` to `pages` and `"#today": "today"` to `pagesByHash`; `parseHash` and `showPage` fall back to `"today"` instead of `"planner"`; wire the tab click to `navigate("#today")`; call `initToday(context)`.
- [ ] **Step 3: Render** in `js/today.js`: a `todayKey()` that returns `localDateString(new Date())` and is called on every render (never cached); the semester read from `weekwise-semester-v1` (null if unset or invalid); the copy from the spec ("in 25 min", "now · 40 min left", "Classes are done for today", "No classes today", "from Tue", "in N days" / "today" / "tomorrow"); course-coloured rows using `course?.color` with a neutral fallback for `null`; class and to-do rows open `#courses/<id>` through `navigate` when they have a course; checkboxes call `store.update(d => setTodoDone(d, id, checked, todayKey()))`. Hide empty groups; show the single invitation line when everything is empty.
- [ ] **Step 4: Live updates:** subscribe to the store (redraw on every change, including `source: "other-tab"`); while the page is visible, redraw every 60 s with `setInterval`, cleared on `visibilitychange` to hidden and restarted (with an immediate redraw) on visible.
- [ ] **Step 5: Styles** in `styles.css` using existing tokens: next card on `--pop-surface`, two-column grid collapsing to one column under 760px, done classes at reduced opacity, current class marked. Add `.today-*` selectors to the motion button list where they are buttons.
- [ ] **Step 6: Check** `npm test` passes, then in the browser: the app opens on Today with an empty hash; `#timetable`, `#courses`, `#study-hub`, `#notes` still open their tabs; Today renders with seeded data in Mint and Sumi and at 375px; no console errors.
- [ ] **Step 7: Commit** — `git commit -m "Add Today tab with day at a glance"`.

### Task 5: This week planner board

**Files:**
- Modify: `js/today.js`, `index.html`, `styles.css`

**Interfaces:**
- Consumes: `boardStartWeek`, `boardWeek` (Task 3); `canPlanOn`, `addWorkDay`, `removeWorkDay`, `moveWorkDay`, `unplanPast`, `setTodoDone` (Task 1).

- [ ] **Step 1: Board render** into `#today-board`: header "This week · 14–18 Dec" with ‹, "This week", ›; the tray "To plan" (deadline label, "from Tue" when carried) with quick add (title required, max 100 chars; optional date; optional course select built like the existing course selects); day columns with class blocks (course colour, name, start time), to-do cards (faded when done), ◆ due markers, exam markers, "busy" tag, today highlighted, past days visually muted. The shown week resets to `boardStartWeek` when the date changes.
- [ ] **Step 2: Weekends:** read `weekwise-weekends-v1` on each render; redraw on its `storage` event.
- [ ] **Step 3: Drag (mouse):** to-do cards are `draggable`; dataTransfer carries `{ todoId, fromDate|null }`. Dropping on a day calls `addWorkDay` (from tray) or `moveWorkDay` (from a day); dropping on the tray calls `removeWorkDay` for `fromDate` only. During drag, highlight days where `canPlanOn` is true; a refused drop shows a toast with the reason: past → "That day has passed.", after-deadline → "That's after the deadline.", already-planned → "Already planned that day."
- [ ] **Step 4: Tap and keyboard:** every card is a `<button>`; activating it marks it picked (`aria-pressed="true"`), adds the valid-day highlight, and makes each day column header a button "Plan on Thu 17"; activating a day places it (same store calls as Step 3); the tray header becomes "Move to tray" when a planned card is picked; Escape or activating the picked card cancels. Announce results through the existing toast.
- [ ] **Step 5: Card menu** (reuse the `.note-menu` details/summary pattern): "Plan another day" (a list of the valid days of the shown week), "Remove from this day" (any day, past included), "Unplan" (tray cards with `carriedFrom` → `unplanPast`), "Done", "Open course" (when it has one).
- [ ] **Step 6: Failed saves:** if `store.update` returns `false`, show "Could not save that change." and redraw from `store.get()`, so nothing looks planned that is not.
- [ ] **Step 7: Styles:** columns scroll horizontally under 760px with the tray above them; drag-over and picked states visible in all five themes; reduced motion respected.
- [ ] **Step 8: Check** `npm test`, then in the browser with seeded data: drag from tray to a day, between days, and back; tap-to-place; keyboard-only placement (Tab, Enter, Escape); refusal toasts; next/previous week, including the 28 Dec – 3 Jan week; weekends toggle in another tab; 375px; Shu and Yoru themes; no console errors.
- [ ] **Step 9: Commit** — `git commit -m "Add This week planner board with drag, tap and keyboard planning"`.

### Task 6: Planned days elsewhere and docs

**Files:**
- Modify: `js/study.js`, `js/courses.js`, `README.md`

**Interfaces:**
- Consumes: `plannedDaysLabel`, `deadlineLabel` (Task 2).

- [ ] **Step 1: Study hub to-dos** show a small `plannedDaysLabel` line when it is not empty, and list to-dos without a valid deadline last with "No deadline" instead of dropping them.
- [ ] **Step 2: Course page "Coming up"** to-do rows show the same `plannedDaysLabel` line.
- [ ] **Step 3: README:** describe the Today tab and the planner board in the features list, in the README's existing plain style.
- [ ] **Step 4: Check** `npm test`, then in the browser: a planned to-do shows "planned Thu" in Study hub and on its course page.
- [ ] **Step 5: Commit** — `git commit -m "Show planned days in Study hub and course pages; document Today"`.
