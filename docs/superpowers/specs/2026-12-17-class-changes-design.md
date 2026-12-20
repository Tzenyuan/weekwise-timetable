# One-week class changes and break weeks: design

## Intent

The timetable assumes every week is a normal week. Real semesters aren't: a lecture is cancelled, a tutorial moves to another room or time for one week, and there is a mid-semester break. Today WeekWise shows the usual classes anyway, so for several weeks a term it is wrong, and that is when a student stops trusting it.

This feature lets the student:

1. **Cancel one class for one date** (one occurrence), without touching the weekly pattern.
2. **Change one class for one date**: another day of the same week, another time, another venue.
3. **Mark break weeks** in the semester.

Every place that shows classes, and the calendar export, must agree.

## Goals

- A cancelled occurrence or a changed one shows correctly on the week grid, Today, the This week board, "next class" (Courses tab and course pages), and in the `.ics` export.
- Break weeks show no classes anywhere and are left out of the export.
- The week grid and the export also respect the semester dates, as Today and the board already do. Outside the semester there are no classes.
- Changes and break weeks sync across devices like everything else, and work offline.
- Undo is always one tap: a cancelled or changed occurrence can be restored to the usual class.

## Non-goals

- One-off extra classes that aren't part of any weekly pattern, such as a makeup lecture (possible later).
- Classes that repeat every other week, or only in some weeks.
- Changing a class "from this week on" (that is just editing the class).
- Holidays on single days. To cancel one day, cancel that day's classes.

## Anti-goals (a failure even if it works)

- Existing classes, semester dates or other data are lost or change meaning.
- Screens disagree: a class is cancelled on the grid but still shows on Today, in "next class" or in the export.
- A cancelled class disappears with no way to see or undo it on the week grid.
- Two devices editing different dates of the same class lose one of the changes.

## Constraints

- Static, no-build ES modules. Rules are pure and tested in `tests/` (`store.js`, `selectors.js`, `sync.js`); screens only render and take input.
- All data goes through `js/store.js`. Changing the shape means bumping `DATA_VERSION` (4 → **5**) with a migration and tests.
- User text reaches the DOM via `textContent` only.
- Works at 375px and in all five themes, with mouse, touch and keyboard.
- `firestore.rules` already accepts any `items/{type}_{id}`, so no console change is needed.

## Break weeks: how they count (decided)

Break weeks **count toward the semester length**. A 14-week semester with a break in week 9 has 13 teaching weeks; week 10 is still called week 10. The progress label reads e.g. `Week 9 of 14 · Break · 56% done` (progress stays plain calendar time). The semester panel shows the teaching-week count, for example `13 teaching weeks`.

**Semester weeks run Monday to Sunday** (builder's call, made after review). Week 1 is the Monday–Sunday week that contains the start date, and week N ends on the Sunday of the Nth such week. Days of week 1 before the start date are still outside the semester. This lines semester weeks up with the week grid, the board and the "same week" rule for moves, so a break always covers one whole grid week. For the usual Monday start, nothing changes. For a mid-week start, the semester now ends on a Sunday instead of the day before the start weekday. `inSemester` and the progress label change to match.

## Approaches

1. **Changes stored inside each class** (`class.changes = {date: …}`). Simple, but sync merges a whole class at a time, so two devices editing different dates of the same class would lose one. Rejected (anti-goal).
2. **Each one-week change as its own synced item, break weeks inside the semester setting.** Picked. One item per class and date fits the existing "later edit wins per item" sync, and break weeks belong with the semester dates they're numbered against.
3. **Changes and breaks as a device-only setting.** No sync, so a phone and a laptop would disagree. Rejected.

Whichever store is used, the core of the work is the same: **one pure selector answers "which classes happen on this date, and how"**, and all five readers use it instead of their own day-of-week loops.

## Design

### Data (version 5)

**New synced type `classChanges`** (added to `SYNC_TYPES`, cloud docs `items/classChanges_<id>`):

```json
{
  "id": "x-<classId>-<YYYY-MM-DD>",
  "classId": "k…",
  "date": "2027-03-09",
  "kind": "cancel",
  "newDate": "2027-03-11",
  "start": "14:00",
  "end": "15:00",
  "venue": "Room B2",
  "updatedAt": "…"
}
```

- `date` is the **usual** date of the occurrence being changed (it must fall on the class's `day`).
- `kind` is `"cancel"` or `"change"`. For `"change"`, `newDate`, `start`, `end` and `venue` hold the one-week values. `newDate` must be in the same Monday–Sunday week as `date`, and the time must pass the same 08:00–20:00 check as classes. For `"cancel"` those fields are left out.
- The **id is fixed by class and date**, so two devices editing the same occurrence offline end up with one item, and the later edit wins. There is at most one change per occurrence.
- `normalizeData` drops a change whose class doesn't exist, whose `date` isn't on the class's day, or whose fields are invalid.

**Semester gains `breaks`:** `{ start, weeks, breaks: [9], updatedAt }`. Breaks are 1-based week numbers, sorted and unique, each within `1..weeks`, and not every week can be a break. Week numbers follow the start date: moving the start keeps "week 9" as the break. Shrinking `weeks` drops breaks past the end. The semester sync document carries `breaks` too (`docFor`, `applyDoc`, `cleanSemester`).

**Migration 4 → 5:** add `classChanges: []` and `semester.breaks: []`. No stamps change, because nothing new was edited.

### Store operations (`store.js`)

- `cancelOccurrence(data, classId, date)` and `changeOccurrence(data, classId, date, { newDate, start, end, venue })` create or replace the item.
- `restoreOccurrence(data, classId, date)` deletes it, leaving a tombstone.
- `setSemester` accepts `breaks`.
- Deleting a class, or a course (which deletes its classes), deletes that class's changes.
- Editing a class's **day** deletes its changes, because they no longer line up. The class form warns first: "This also removes N one-week changes." Editing a class's time, venue, type or format keeps them.

### The shared rule (`selectors.js`)

`classesOn(data, date)` returns the classes happening on that date, by start time. Each entry holds `{ cls, course, start, end, venue, status }`, where `status` is one of:

- `"usual"`: the normal class.
- `"changed"`: it happens here with the one-week values. This includes a class moved **onto** this date from another day of the week.
- `"cancelled"`: still returned, so screens can show it faded. Screens that list only real classes skip these.

Rules, in order:

1. Outside the semester (when one is set), or in a break week: no usual classes.
2. Otherwise: usual classes for the weekday, with their change for that date applied. Classes changed onto this date are added, as described below.

A change counts only when its usual `date` is a teaching day. So if a week is marked as a break after one of its classes was changed, the break wins and nothing shows; un-marking it brings the change back. A class moved to a day of week 1 before the semester start still shows there.

Readers move onto it:

- `todayClasses` and `currentOrNextClass` skip cancelled classes for "now/next", but Today's class list shows a cancelled one faded with "Cancelled".
- `boardWeek` shows real classes only.
- `nextClass` steps through dates (bounded, at most 53 weeks ahead) using `classesOn`, so it skips cancelled occurrences, breaks and dates outside the semester, and uses changed times.
- The week grid builds its columns from `classesOn` for each shown date.
- The export uses the helpers below.

Two more helpers: `semesterWeek(date, semester)` returns `{ number, isBreak }` or null, and `teachingWeeks(semester)`.

### Week grid (`timetable.js`)

- Each card is drawn from `classesOn` for the dates on screen.
  - A **cancelled** card stays in place, faded and struck through, marked "Cancelled".
  - A **changed** card shows at its one-week time with a "This week only" badge. Its usual slot is left empty.
- Tapping a card opens the class form as today, plus a **This week (Tue 9 Mar)** section:
  - **Cancel this week only**
  - **Change this week only**, which opens day (limited to that week), start, end and venue fields filled from the occurrence, with Save
  - **Restore usual class**, shown when the occurrence is already cancelled or changed

  The rest of the form still edits the whole class, as now.
- A break week shows a "Break week" banner across the grid and no classes. Weeks outside the semester show "Outside semester".
- The "classes" and "hours" counts stay the usual weekly totals.

### Break weeks (semester panel)

Next to Starts / Weeks there is a **Break weeks** control: a row of week chips `1 … N`, each with its date range as a tooltip or label. Tapping a chip toggles it as a break. Break chips are styled differently, and the panel shows `13 teaching weeks`.

### Calendar export (`.ics`)

Per class:

- `DTSTART` is the first occurrence on or after today and on or after the semester start.
- `UNTIL` is the earlier of the chosen end date and the semester's last day (when a semester is set).
- An `EXDATE` is written for every cancelled occurrence and every break-week occurrence.
- Each changed occurrence is written as a second `VEVENT` with the same `UID`, a `RECURRENCE-ID` at the usual date and time, and the new `DTSTART`/`DTEND`/`LOCATION`.
- `EXDATE` and `RECURRENCE-ID` use the same floating local-time format as `DTSTART`.

### Sync (`sync.js`)

- `classChanges` gets an `ID_PREFIX` entry. Change items are new in version 5, so they never carry the conversion stamp and are never copied under "keep both". They merge per item, and the later edit wins. If keep-both copies a **class** under a new id, its one-week changes stay with the original class id and are not duplicated onto the copy, which avoids two "Cancelled" cards in one slot.
- **Stray changes are deleted, not just hidden.** A change whose class simply hasn't arrived yet is left alone, because large uploads arrive in parts. Otherwise, after a merge or download, any change whose class was deleted (has a tombstone), or whose `date` no longer falls on the class's day (the day was edited on another device), gets a tombstone and is queued for upload, the same way course folding queues its changes. This keeps the cloud copy from returning on every download, and stops old cancellations coming back if the day is later set back.
- Course folding already rewrites `courseId` on classes. Changes point to classes, not courses, so they need nothing extra.
- An older WeekWise (version 4) on another device ignores the unknown `classChanges` docs. If it edits the semester dates, the breaks are lost and must be picked again. This only lasts until that device reloads WeekWise and gets the new version.

## Left to the builder

- The exact visuals: the faded or struck-through style, the badge, the banner and the chips in all five themes. Follow the neo-brutalist style already used.
- Keyboard and focus order in the "This week" section, and the toast wording.
- Whether old changes (dates long past) are pruned. Keeping them is fine; they are tiny.
- Commit breakdown, following the usual spec → plan → small commits flow. Update README's feature list, module table and saved-data section.

## Testing

- **store:** validation and normalising of `classChanges` and `breaks`, the v4→v5 migration, the cascades on class, course and day-change edits, and the fixed ids.
- **selectors:** `classesOn` for usual, cancelled, changed-in-place, moved to another day, break week, outside semester and no semester; `nextClass` skipping; `semesterWeek` and `teachingWeeks`.
- **sync:** `docFor`/`applyDoc` for `breaks` and `classChanges`, two devices changing different dates of one class, keep-both leaving changes on the original class, and stray changes getting tombstoned and queued.
- **semester weeks:** Monday-aligned numbering for Monday and mid-week start dates.
- **export:** move the `.ics` line building into a pure function and test `EXDATE`, `RECURRENCE-ID` and `UNTIL`.
- **By hand (README testing guide):** desktop and 375px, all five themes, keyboard only, and a venue named `<img src=x onerror=alert(1)>`.
