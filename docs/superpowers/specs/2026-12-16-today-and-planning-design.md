# Today and planning: design

Layer 2 of 5 in the WeekWise roadmap (1 Course hub, done · **2 Today and planning** · 3 Progress · 4 Revision · 5 Everywhere).

## Intent

Two things a student wants from WeekWise during the semester, not only at setup time:

1. **See my day at a glance.** Opening the app should answer "what does today ask of me?" in a few seconds: what class is next and where, what is due or late, which exams are close.
2. **Spread work across the week.** A to-do today has only a deadline. The student wants to pick the days they will work on it, see the whole week at once so work does not pile up before deadlines, and have those plans show up on the day.

## Goals

- A new **Today** tab, first in the tab bar and the page the app opens on.
- An at-a-glance section: next or current class, today's classes, due and overdue to-dos, exams soon, focus today.
- A **This week** planner board on the Today tab: a tray of to-dos to plan and one column per day; to-dos are dragged or tapped onto days.
- A to-do can have several **work days**. On a work day it shows on Today under "Planned for today".
- Unfinished work never disappears: a passed work day carries the to-do forward until it is done or replanned.

## Non-goals (this layer)

- Times or durations on work days ("2 hours after lunch"), or a separate done tick per work day. (Layer 3 may move work days into their own entries; see Approaches.)
- Reordering to-dos within a day.
- Reminders or notifications (layer 5).
- Streaks, history or weekly review reports (layer 3).
- Recurring to-dos.

## Anti-goals (a failure even if it works)

- Any existing class, exam, to-do, note, focus session or setting is lost or changes meaning.
- Planning only works with a mouse: it must work by touch and by keyboard.
- A to-do silently vanishes from view because its work day passed.
- An install step, build tool, server or network connection becomes necessary; data leaves the browser.
- The neo-brutalist design, the five themes (Mint, Lemon, Shu, Sumi, Yoru), motion, or existing tabs regress.

## Constraints

- Static, no-build ES modules in `js/`, as today. Tests with `node --test tests/*.test.js`.
- All saved data goes through `js/store.js` (`weekwise-data-v2` key). Settings keep their own keys (`weekwise-weekends-v1` decides whether Saturday and Sunday show).
- Works at 375px width and in all five themes, and respects `prefers-reduced-motion`.
- Dates are local calendar dates (`YYYY-MM-DD`, using `localDateString` / `parseLocalDate` from `js/ui.js`); weeks run Monday to Sunday as in `weekBounds`.

## Approaches considered (storage of work days)

1. **Work days saved on each to-do** as a list of dates. *(Chosen by the user.)* Smallest change, no conversion of meaning, one done checkbox per to-do as agreed. Cost: a work day cannot carry its own details.
2. **Separate plan entries** linked to a to-do. Allows per-session time, length or done later; costs more code now and cleanup of plans whose to-do is gone.
3. **Each day keeps an ordered list of to-do ids.** Allows ordering within a day; most fragile, since one to-do lives in several lists.

Chosen: **1**, because it does everything agreed with the least that can go wrong. If layer 3 needs per-session detail, it converts `workDays` into entries in one step.

Planning surface (also chosen by the user): a **weekly planner board**, not a day picker inside each to-do, so the whole week is visible while planning. A small day picker in the to-do menu covers quick edits.

## Data

- Each to-do gains `workDays`: an array of unique `YYYY-MM-DD` strings, sorted ascending. Default `[]`.
- Each to-do also gains `doneOn`: the local date (`YYYY-MM-DD`) it was finished, or `null`. Set when it is ticked done, cleared when unticked. *(Builder's-check call: needed so a to-do finished today can stay faded on the board until tomorrow.)* To-dos already done at conversion get `null`, so they leave the board straight away.
- **Data version goes from 2 to 3.** Version 2 data converts on load by adding `workDays: []` and `doneOn: null` to every to-do; nothing else changes. The key stays `weekwise-data-v2`. Reason: a tab or cached copy still running version 2 code would rebuild to-dos without `workDays` and save, wiping plans; with version 3, the existing newer-version guard makes that old code read-only instead.
- Normalising keeps only valid dates (real calendar dates in `YYYY-MM-DD`), removes duplicates and sorts. Invalid entries are dropped, not the to-do.
- Rules when changing work days:
  - A work day may not be after the to-do's deadline (when it has one). Moving a deadline earlier drops work days after it, and the to-do shows in the tray again if none are left.
  - **Overdue to-dos are the exception:** once the deadline is before today, the deadline limit no longer applies and the to-do can be planned on any day from today on, so late work can still be scheduled. *(Builder's-check call.)*
  - A new work day may not be before today. Past work days stay in the list (they drive carry-over) until the to-do is done, or until the student removes them: "Remove from this day" also works on past days, and "Unplan" on a carried-over to-do removes all its past work days and returns it to the tray as unplanned. *(Builder's-check call.)*
  - Finishing a to-do keeps its `workDays` untouched; unfinishing it brings it back with them.
- Store functions (in `js/store.js`, pure, tested): `addWorkDay(data, todoId, date)`, `removeWorkDay(data, todoId, date)`, `moveWorkDay(data, todoId, fromDate, toDate)`, `clearWorkDays(data, todoId)`. Each returns whether it changed anything and enforces the rules above.

## What the student sees

### Today tab

- New first tab: **Today · Timetable · Courses · Study hub · Notes**. Hash `#today`. The app opens on Today when the hash is empty or unknown (today it falls back to the Timetable). Existing hashes keep working.
- Heading shows the date, e.g. "Wednesday 16 December".

### At a glance

```
┌ Wednesday 16 December ─────────────────────────┐
│ NEXT  Japanese Language & Culture              │
│       in 25 min · 13:00–14:30 · Language Ctr   │
├ Today's classes ──────┬ Planned & due ─────────┤
│ ✓ 09:00 Foundations   │ Planned for today      │
│ ▶ 13:00 Japanese      │ ☐ Essay       due Fri  │
│   15:00 Seminar       │ ☐ Lab report  from Tue │
│                       │ Due soon               │
│                       │ ☐ Read ch. 4  due Fri  │
├ Exams soon ───────────┴ Focus today ───────────┤
│ Calculus midterm  in 27 days   │ 45m           │
└────────────────────────────────────────────────┘
```

- **Next card:** the class happening now ("now · 40 min left") or the next one today ("in 25 min"), with time range and venue (or "Online"). It refreshes every minute while the page is visible. After the last class: "Classes are done for today". With no classes today: "No classes today".
- **Today's classes:** in time order; finished ones are greyed and ticked, the current one is marked. Each opens its course page.
- **Planned & due:** three groups, each hidden when empty:
  - *Planned for today:* unfinished to-dos with today in `workDays`.
  - *Carried over:* unfinished to-dos whose latest work day is before today and that have no work day today or later; labelled "from Tue" (the latest passed work day).
  - *Due soon:* unfinished to-dos due today, overdue, or due in the next 2 days, not already listed above.
  Each row has a checkbox that finishes the to-do, the course colour, and the deadline label ("due today", "due Fri", "2 days late").
- **Exams soon:** exams from today to 14 days ahead, nearest first, with "today", "tomorrow" or "in N days".
- **Focus today:** total Pomodoro minutes ended today (`focusSessions`).
- An empty day (no classes, nothing planned or due, no exams soon) shows one short invitation to plan the week below.

### This week board

```
This week · 14–18 Dec                      ‹   This week   ›
┌ To plan ─────┬ Mon 14 ─┬ Tue 15 ─┬ Wed 16 ─┬ Thu 17 ─┬ Fri 18 ─┐
│ Essay        │ ▪Design │ ▪Data   │ ▪Japan. │ ▪Semin. │ ▪Calc   │
│  due Fri     │         │ Essay   │ Read ch4│ Essay   │ ◆ Essay │
│ Lab report   │         │         │  TODAY  │         │   due   │
│  2 days late │         │         │         │         │         │
│ + Add to-do  │         │         │         │         │         │
└──────────────┴─────────┴─────────┴─────────┴─────────┴─────────┘
```

- **Columns:** Monday to Friday, or Monday to Sunday when weekends are on in the Timetable. *(Builder's-check calls on weekends:)* the toggle hides columns only, never data. If the shown week has a planned to-do, a due date or an exam on Saturday or Sunday, those weekend columns show anyway. When today is a hidden Saturday or Sunday, the board opens on next week. Today's at-a-glance part ignores the toggle entirely: weekend classes, plans and due dates always show on their day. The board reads the toggle's saved value when it draws and redraws when it changes in another tab. Each shows that day's classes as small course-coloured blocks (name and start time), then planned to-dos, then markers: ◆ for a to-do due that day and an exam marker for exams. Today's column is highlighted.
- **Tray ("To plan"):** unfinished to-dos with no work day today or later (never planned, or carried over), soonest deadline first, no-deadline last. A quick "+ Add to-do" (title, optional date, optional course) adds to the tray.
- **Busy days:** a column with 4 or more planned to-dos shows a "busy" tag.
- **Weeks:** ‹ and › step a week; "This week" returns. Past days show but do not accept drops; their to-dos still show (faded if done).
- **Planning by drag (mouse):** drag a to-do from the tray to a day to add that work day; drag a to-do between days to move that one work day; drag to the tray to remove that one work day only; other work days of the same to-do stay. Valid drop targets highlight while dragging; invalid ones (past days, after the deadline) refuse with a short reason.
- **Planning by tap and keyboard:** selecting a to-do (tap, click or Enter) marks it as picked and highlights the valid days; choosing a day places it; Escape or choosing the picked to-do again cancels. All board items are focusable buttons with clear labels.
- **To-do menu** on board items: "Plan another day" (day picker limited to valid days), "Remove from this day", "Done", "Open course". Carried-over items in the tray also get "Unplan".
- **Done** anywhere (board, Today, course page, Study hub) finishes the to-do everywhere. A to-do finished today stays on the board faded until tomorrow, then leaves the board and Today.
- Changes save straight away through the store and sync to other tabs as today.

### Elsewhere

- Course page "Coming up" and Study hub to-dos show a small "planned Tue, Thu" line when a to-do has upcoming work days. No other changes there.

## Code layout (builder's guide)

- `js/today.js` — Today tab: at a glance plus the board UI, drag and tap handling.
- `js/selectors.js` — new pure, tested functions: `todayClasses(data, now)`, `currentOrNextClass(data, now)`, `todayLists(data, today)` (planned / carried over / due soon), `examsSoon(data, today, days)`, `focusToday(data, now)`, `boardWeek(data, weekStart, { weekends, today })` (columns, tray, busy flags).
- `js/store.js` — version 3 conversion, `workDays` normalising, the four work-day functions.
- `index.html`, `styles.css`, `js/main.js` — new tab and page, default route `#today`.
- Tests in `tests/` for every selector and store function, including: conversion from version 2, invalid dates dropped, carry-over, deadline-moved-earlier, past-day refusal, weekend toggle, week boundaries, a to-do with no deadline.

## Left to the builder

- Exact styling within the existing neo-brutalist tokens and the motion system.
- Copy for empty states and refusal messages, in the app's existing plain voice.
- How the minute refresh pauses when the page is hidden.
