# Course hub: design

Date: 2026-12-16
Status: approved in conversation; reviewed by a builder check (see "Builder check" at the end)

## Intent

WeekWise is growing from a timetable maker into an all-in-one study tool for students. This is the first of five layers:

1. **Course hub** (this document)
2. Today and planning
3. Progress (focus history, streaks, grades)
4. Revision (flashcards, search everywhere)
5. Everywhere (install as an app, offline, reminders, backup files)

Today the app's parts are separate: a class in the timetable, an exam, a to-do and the single note know nothing about each other. The course is the one thing every part shares. This layer makes courses real and connects everything to them, so each feature makes the others more useful, and the later layers have a foundation to build on.

## Goals

- Courses exist as their own records with a name, colour and optional details, and each course has its own page.
- Classes, exams, to-dos, notes and focus time can belong to a course.
- Notes holds any number of notes instead of one.
- Existing users lose nothing: their data converts automatically on first load.
- The code is split into modules so the next four layers plug in without a rewrite.

## Non-goals (this layer)

- Grades, GPA, files or links on a course (credits are stored now for later grades).
- Note folders, pinning, links between notes, flashcards.
- A Today screen, streaks or weekly reviews.
- Backup files, installing as an app, reminders.
- Accounts, sync or sharing. WeekWise stays local-first (decided).

## Anti-goals (would make this a failure even if it works)

- Any existing timetable, exam, to-do, note or setting is lost or changed in meaning by the conversion.
- The app needs an install step, a build tool, a server or an internet connection to run (beyond the web fonts it already loads).
- The neo-brutalist design, the five themes, the code blocks or the PDF and calendar exports regress.
- Data leaves the student's browser.

## Constraints

- Static site on GitHub Pages; no build step; no third-party JavaScript.
- Data lives in the browser's `localStorage`. It is not synced between devices.
- Must keep working at phone width (375px) and in all five themes (Mint, Lemon, Peach, Dusk, Pine).
- The app must be served over HTTP to save data (already true; the README says so).

## Approaches considered

1. **Keep adding to the single `app.js`.** Quickest to start, but the file is about 1,500 lines and would pass 2,500; each later layer gets riskier to change.
2. **Split into native ES modules, still no build step.** *(Chosen.)* The browser loads focused files directly with `<script type="module">`. One data module owns everything saved, so the versioned format, conversion, and later the backup file and a move to IndexedDB live in one place. Cost: `index.html` no longer works when double-clicked (it already can't save data that way).
3. **Move to a framework with a build tool** (Vite with React or Svelte). Powerful at scale, but adds installs and a build step and needs a full rewrite of finished work for little gain at this size.

Chosen: **2**, by the user, because four more layers will plug into shared course data.

## What the student sees

### Courses tab (new)

A new top tab between **Timetable** and **Study hub**: Timetable · Courses · Study hub · Notes. Its URL hash is `#courses`, and a course page is `#courses/<courseId>`.

- Lists every course as a bordered block in the course colour, showing name, code (if set), next class (day and time) and number of open to-dos.
- **Add course** opens a form: name (required, up to 120 characters, unique ignoring case), colour (the existing 18-colour palette), and optional code, instructor and credits (0–30, decimals allowed).
- An empty state invites the student to add their first course or add a class in the timetable.

### Course page (layout A: dashboard)

```
[Calculus II            MATH 202 · Dr. Lee · 4 credits]   [Next class in 2h · Lecture Theatre A]
+------------------------------+  +------------------------------+
| Classes                      |  | Coming up                    |
| Lecture   Mon 10:00–11:30    |  | To-do  Problem set 4   Fri   |
| Tutorial  Thu 14:00–15:00    |  | Exam   Midterm      27 days  |
|                              |  | + Add exam or to-do          |
+------------------------------+  +------------------------------+
| Notes                        |  | Focus this week              |
| Integration by parts   Tue   |  | 3h 20m                       |
| Series & convergence  Dec 2  |  | [######----] 66% of 5h goal  |
| + New note                   |  |                              |
+------------------------------+  +------------------------------+
```

- **Header:** name with the course colour strip, optional details, and a yellow tag for the next class ("Next class in 2h · Lecture Theatre A", or "Next class Thu 14:00"). Buttons: **Edit course**, **Delete course**, and a back link to the Courses list.
- **Classes:** the course's weekly classes. Clicking one opens it in the timetable form for editing (switching to the Timetable tab). An **Add class** button opens the timetable form with this course selected.
- **Coming up:** this course's unfinished to-dos and upcoming exams, merged in date order. Completed to-dos and past exams are hidden here. **+ Add exam or to-do** offers both, pre-filled with this course, and saves into the Study hub lists.
- **Notes:** this course's notes, most recently edited first, showing title and edit date. Clicking opens the note in the Notes tab. **+ New note** creates a note tagged with this course and opens it.
- **Focus this week:** total completed focus minutes for this course from Monday 00:00 to Sunday 23:59 local time, plus an optional weekly goal in hours set from **Edit course**. Without a goal, only the total shows.
- At phone width the four boxes stack in one column.

### Notes tab (layout A: list beside the editor)

- **Left list:** search box (matches titles and text, including code blocks, case-insensitive), **+ New note**, then notes grouped by course in course colour, most recently edited first within each group, with a "No course" group last.
- **Right:** the open note: editable title, a course tag (click to move to another course or to none), and the existing editor (formatting, lists, code blocks, autosave).
- **Note menu:** download as plain text or Markdown (as today, for the open note) and **Delete** (asks first).
- New notes are titled "Untitled note" with the title selected.
- At phone width the list shows first; opening a note shows it full screen with a back button.
- With no notes at all, the editor area shows an invitation to create one.

### Changes to existing tabs

- **Timetable form:** "Course name" becomes a course field with suggestions from existing courses. Typing a new name and saving creates the course (with the chosen colour). Picking an existing course uses that course's colour; the colour palette in the form then edits the course's colour for all its classes, as it effectively does today.
  - **Editing an existing class:** the course field chooses which course the class belongs to. Changing it moves only this class to another course (existing, or new if the name is new). It never renames a course; renaming happens only through **Edit course**. A course left with no classes stays, since it may still hold exams, to-dos, notes and focus history. *(Builder's call, settled during review.)*
- **Course tiles in the timetable** keep their look, and get their name and colour from the course.
- **Study hub:** the exam and to-do forms get an optional course picker. List items show a small course colour chip and name when assigned.
- **Pomodoro:** gains a "Studying:" picker (any course, or none). Each completed focus session is recorded with that course. The picker remembers the last choice.

## Rules and behaviour

- **Course identity:** courses have a stable id. Renaming a course updates its name everywhere, because everything references the id, not the name.
- **Deleting a course** asks first, naming what happens: its classes are deleted; its exams, to-dos, notes and focus history are kept and become unassigned. (Focus history stays in overall totals.)
- **Deleting the last class of a course** does not delete the course.
- **Focus sessions:** only a focus countdown that reaches zero is recorded, with its full planned length. Resetting or changing settings mid-session records nothing. Breaks are never recorded.
- **Weeks** run Monday to Sunday in local time, matching the timetable.
- **Cross-tab:** if WeekWise is open in two tabs, a change in one shows in the other (as today), including courses and notes.

## Data and storage

One module owns all saved data. Proposed stored shape, under a single key `weekwise-data-v2`:

```json
{
  "version": 2,
  "courses":  [{ "id": "c_…", "name": "Calculus II", "color": "#E36B2C", "code": "MATH 202", "instructor": "Dr. Lee", "credits": 4, "focusGoalHours": 5, "createdAt": "…" }],
  "classes":  [{ "id": "…", "courseId": "c_…", "type": "lecture", "format": "physical", "venue": "…", "day": 0, "start": "10:00", "end": "11:30" }],
  "exams":    [{ "id": "…", "name": "Midterm", "date": "2027-01-12", "courseId": "c_…" }],
  "todos":    [{ "id": "…", "title": "Problem set 4", "deadline": "2026-12-18", "done": false, "courseId": null }],
  "notes":    [{ "id": "…", "title": "Integration by parts", "content": "<p>…</p><pre data-language=\"python\">…</pre>", "courseId": "c_…", "createdAt": "…", "updatedAt": "…" }],
  "focusSessions": [{ "id": "…", "courseId": "c_…", "minutes": 25, "endedAt": "…" }],
  "openNoteId": "…",
  "lastFocusCourseId": null
}
```

- Optional fields are `null` or absent when unset. Note `content` is the sanitised HTML the editor saves today.
- Settings (theme, weekend toggle, semester dates, chime, Pomodoro lengths) keep their current keys in this layer; they are small, independent and already work.
- Every write goes through the data module, which validates and saves. A failed save shows the existing "Save failed" status.

### Conversion from version 1 (first load)

Runs once, when `weekwise-data-v2` is absent:

1. Read the current keys: `weekwise-courses-v1` (classes), `weekwise-exams-v1`, `weekwise-todos-v1`, `weekwise-notes-v1`.
2. Group classes by name, trimmed and ignoring case. Each group becomes one course, named after the first class in the group, using that class's colour (the colour rule the app already applies). Each class gets that course's id.
3. Exams and to-dos copy across with `courseId: null`.
4. The single note becomes the first note: its title and content kept, `courseId: null`. A Markdown-format note is converted to HTML with the existing converter. If the note is empty and untitled, no note is created.
5. Write `weekwise-data-v2`. Keep the old keys untouched as a safety net; nothing reads them after conversion. (Removing them is left to layer 5's backup work.)
6. If any old key is unreadable, convert what can be read and log the rest; never block the app.

### Old-version tabs after an update

A tab opened before the update (or a cached copy) keeps running the old code and saving to the version 1 keys, which the new version no longer reads. To keep such edits from vanishing silently *(settled during review)*:

- After conversion, the new version watches for changes to any version 1 key (through the browser's storage event) and shows a persistent notice: "WeekWise is open in another tab running an older version. Changes made there won't appear here. Close or reload that tab." It does not try to merge.
- The release notes and README describe the rollback path: rolling back brings back the version 1 data as it was at conversion time, plus any edits made in old tabs; anything created only in version 2 is not visible to the old version.

## Module layout

Native ES modules in a `js/` folder, loaded from `index.html` with `<script type="module" src="js/main.js">`. Proposed split:

| Module | Owns |
|---|---|
| `js/main.js` | Starts the app, tab routing (hash), wires modules together |
| `js/store.js` | Loading, validating, saving, conversion, cross-tab updates, change notifications |
| `js/courses.js` | Courses tab, course page, course form |
| `js/timetable.js` | Week grid, class form, PDF print, calendar export |
| `js/study.js` | Exams, to-dos, Pomodoro and focus recording |
| `js/notes.js` | Notes list, search, open note, downloads |
| `js/editor.js` | The rich-text editor and sanitiser |
| `js/codeblocks.js` | Code block editing and the built-in highlighter |
| `js/ui.js` | Shared helpers: toast, dates, colours, escaping |

Other modules read data from the store and subscribe to its changes; they never touch `localStorage` directly. The exact split may be adjusted by the builder as long as the store stays the single owner of saved data.

## Left to the builder

- Exact markup, spacing and wording of the new screens, following the existing neo-brutalist design and the mockups agreed (course page layout A, notes layout A).
- How search is matched and highlighted, beyond the rules above.
- Id format.
- Whether the course form is a panel, dialog or inline section.
- Any further split or merge of modules.

## Testing

No automated test runner exists. The plan should cover, in a browser served over HTTP:

- Conversion from realistic version 1 data (several classes sharing a name with different capitalisation, exams, to-dos, a rich note, a Markdown note, an empty note) with nothing lost.
- Creating, renaming, recolouring and deleting a course, and checking everything that references it.
- Focus sessions counted only when completed, in the right course and week.
- Notes: create, search (including code), move between courses, delete, download.
- Phone width and all five themes; PDF and calendar export unchanged.
- An old-version tab writing version 1 keys after conversion triggers the notice in the new version.

## Builder check

A fresh reviewer read this document as a builder with no access to the conversation. Three questions came back; all were settled without changing what gets built:

1. **This section was missing** although the status line referred to it. Added.
2. **Editing a class's course name** in the timetable form: moves that class to another course, never renames the course (see "Changes to existing tabs").
3. **Edits made in an old-version tab after conversion** would be silently ignored: the new version now shows a notice when it detects them, and the rollback path is documented (see "Old-version tabs after an update").

The reviewer also listed things it could decide itself: write races between two tabs on the single key, when "Next class in 2h" switches to a day and time, and treating an empty note titled "My study notes" (the old default) as empty during conversion.
