# Calendar tab and events — design

Date: 2026-12-22. Status: approved in conversation.

## Why

Weekwise knows about classes, exams, deadlines and planned work, but only shows classes a week at a
time and has nowhere for anything else (a club meeting, a shift, a makeup lecture). The student wants
the whole calendar in one place, "like Google Calendar", so busy weeks and clashes stand out.

## Goals

- A **Calendar** tab after Timetable: a Monday-first month with previous, next and Today.
- It shows classes (one-week changes, cancellations and break weeks included), exams, to-do deadlines,
  planned work days and the student's own events.
- Choosing a day lists everything on it. From there: open an item, or add an event, exam or to-do.
- Events: title, date, optional start and end time, place and course; optionally weekly until a date.
- Classes, exams, to-dos and events can each be shown or hidden (remembered per device).
- Events sync like every other item. On phones, days show dots and the day's list sits below.

## Non-goals

Dragging items, a week or day view (Timetable has the week), connecting to Google Calendar, events in
the `.ics` export, events past midnight or over several days, and skipping one date of a weekly event.
Anti-goal: a second opinion about which classes happen. `classesOn` stays the only place that decides.

## Approaches

1. **A new `events` item type and a month built from selectors.** *(Picked.)* Fits the per-item sync
   and keeps the rules testable. Costs a data version.
2. **Store events as odd classes or exams.** No new version, but they would leak into the timetable,
   exam countdowns and grades.
3. **A vendored calendar library.** Dragging and views for free, but a large dependency that would
   fight the five themes.

## Data (version 7)

`events: [{ id, title, date, start, end, place, courseId, repeatUntil, updatedAt }]`

- `title` is trimmed, 1–120 characters. `date` is a real date.
- `start` null means all day, and then `end` is null. `end` may be null; otherwise it is after `start`.
  Any time of day is allowed (events are not on the 08:00–20:00 timetable).
- `repeatUntil` null means once; otherwise a real date on or after `date`: same weekday, weekly,
  inclusive. Breaks and semester dates don't affect events.
- Deleting a course keeps its events as unassigned. Folding same-name courses moves them.
- An older version ignores events; an older open tab goes read-only on version 7 data, as designed.

## Behaviour (my calls)

- Order in a day: exams, to-dos due, all-day events, timed classes and events, planned work.
- A to-do due and planned on the same day shows once, as due. Finished to-dos show struck through on
  their deadline and not on planned days.
- A cell shows 3 items, then "+N more". Cells with exactly 4 show all 4.
- Opening: a class goes to Timetable at that week with its one-week options; exams and to-dos go to
  Study hub; an event opens its form in the panel. To-dos can be ticked off in the panel.
- Choosing a day outside the month moves to that month. Arrow keys move between days.
- Redraws never touch the open form, so sync can't wipe typing.
- Today lists today's events, so it never says "Nothing on today" when there is one.
