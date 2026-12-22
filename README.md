# Weekwise

Weekwise is a lightweight weekly timetable and study planner that runs directly in a modern browser. It helps students organize recurring classes, track a semester, and keep study tasks in one place.

## Screenshots

![Weekwise weekly timetable](screenshots/timetable.png)

![Weekwise study hub](screenshots/study-hub.png)

![Weekwise rich-text notes](screenshots/notes.png)

## Features

- Create and edit recurring classes with a course, day, start and end time, venue, and in-person or online format.
- Label each class as a lecture or tutorial.
- View a weekly timetable, with an option to include Saturday and Sunday.
- Schedule classes to the minute on an aligned hourly grid with quarter-hour guides.
- Change one class for one week only: tap it on the timetable, then **Cancel this week only** or **Change this week only** (another day of that week, time or venue). A cancelled class stays on the timetable, struck through, and **Restore usual class** brings it back. A class moved to a Saturday or Sunday shows there that week even when weekends are hidden. Today, the This week board and "next class" follow along.
- Mark **break weeks** in the semester panel. They count toward the semester's length (14 weeks with one break is 13 teaching weeks) and show no classes. Weeks outside the semester dates show no classes either.
- Choose from 18 distinct course colors in a grid palette. A course has one color, shared by all of its classes.
- Open a **Today** tab that shows your day at a glance: classes (with a NOW marker), to-dos due soon or planned for today, and exams in the next 14 days.
- Plan the week on the **This week** board on the Today tab: drag a to-do onto a day, or tap it and tap a day, or use the keyboard, to pick the days you will work on it. A to-do can have no deadline and can be planned on several days; days with 4 or more unfinished to-dos are marked busy. Planned days also show in the Study Hub and on course pages.
- See the whole month in the **Calendar** tab: classes (with one-week changes and break weeks), exams, to-do deadlines, planned work and your own events. Pick a day to list everything on it, open an item, tick off a to-do, or add an event, exam or to-do. Show or hide each kind. On a phone, days show dots.
- Add your **own events**, such as a club, a shift or a makeup lecture: a date, optional times, place and course, once or every week until a date. Events today also show on the Today tab.
- Keep a **Courses** tab with every course (name, optional code, instructor and credits), its next class and its open to-dos. Matching course names, ignoring capital letters and surrounding spaces, always reach the same course.
- Open a **course page** that gathers the course's classes, upcoming exams and unfinished to-dos, notes, and focus time this week, with an optional weekly focus goal in hours.
- Keep your **marks** on each course page: quizzes, assignments and exams with a weight and a score, the total and letter so far, and what you need on the rest to reach a target grade.
- Open a **Grades** tab for this semester's GPA, your CGPA and a projected CGPA, on **your own grading scale** (maximum GPA, letters, minimum marks and points). It shows which courses are left out and why, and the GPA you need this semester to reach a target CGPA. Marks are never rounded up to reach a grade.
- Add **past semesters** course by course, or just your CGPA and credits so far, and see your progress as a chart. **Finish semester** saves this semester's results permanently, then lets you remove the courses; Undo is there for 15 seconds. Grades show only in the Grades tab and on course pages.
- Write **many notes**, each with a title, an optional course tag, search across titles and text (including code blocks), and notes grouped by course. Delete asks first.
- Link exams, to-dos, classes, notes and Pomodoro focus time to courses. Deleting a course keeps its exams, events, to-dos, notes and focus history, which become unassigned; its classes are deleted.
- Automatically save courses, classes, exams, events, to-dos, notes, focus time and theme settings in the browser. Data from the earlier single-note version is converted automatically on first load.
- Sign in with Google to sync courses, classes, exams, events, to-dos, notes, focus time, marks, grades and semester dates across your devices, live and offline-safe. Guests keep everything on one device. The header shows *Synced*, *Syncing…* or *Offline — changes will sync*. The first sign-in on a device that already has guest data asks once: **Merge both**, **Use account data** or **Use this device's data**. See [privacy](privacy.html) for what is stored.
- Set a semester start date and length to see semester progress.
- Export the timetable as a printable PDF or a recurring iCalendar (`.ics`) file. The calendar file stops at the end of the semester or on an earlier date you choose, leaves out cancelled classes and break weeks, and includes one-week changes.
- Use the Study Hub for exam countdowns, a Pomodoro timer with a "Studying:" course picker, and deadline-based tasks.
- Format notes with bold, italic, underline, and lists. Notes autosave and can be downloaded as `.txt` or `.md`.
- Add Notion-style code blocks to notes for Python, Java, JavaScript, TypeScript, C, C++, C#, HTML, CSS, SQL, or plain text. Code is coloured as you type, keeps its indentation, and has a copy button. It is never run. Markdown downloads keep each block's language.
- Write math in notes: type `$x^2 + y^2 = r^2$` in a line and it turns into a rendered equation (click it to edit), or press **∑ Math** for an equation box with a live preview and buttons for fractions, powers, roots, sums, integrals, limits, common signs and Greek letters. Math is drawn by a bundled copy of KaTeX, so it works offline, and Markdown downloads keep it as `$…$` and `$$…$$`.
- Hear an optional, more prominent Pomodoro ringtone; preview it before starting a session.
- Choose from five neo-brutalist themes: three light (Mint, Lemon, and Shu, a Japanese stationery theme in indigo and vermilion) and two ink-wash dark themes (Sumi, warm graphite, and Yoru, night blue).
- Get a notice if another tab is still running an older version of Weekwise.
- Meet an animated **welcome page** on first visit: **Sign in with Google** or **Continue as guest**. Guests use everything as before, with data only on this device; existing users go straight in as guests and can sign in from the header later.
- Open your **profile** from the header to see your Google name, email and picture (or that you're a guest) and a summary: courses, classes per week, to-dos done and open, notes, focus time this week and in total, and the next exam. Signed in, it also shows when the data last synced, with **Sync now**, **Sign out** and **Delete account** (deletes the cloud data and the Google sign-in for WeekWise; other signed-in devices sign out).

## Architecture

Weekwise is a static app with no build step. A guest's data stays in their browser; a signed-in person's data is also kept in Cloud Firestore and synced. The only third-party code is vendored: KaTeX for math and the Firebase Auth and Firestore SDKs, loaded only when someone signs in. The code is split into native ES modules loaded with `<script type="module" src="js/main.js">`.

Browsers keep GitHub Pages files for 10 minutes, so right after an update a new page could run old code. To prevent that, every script and stylesheet address carries a version made from the file's contents (`js/store.js?v=…`), and an import map in `index.html` gives the modules theirs. After changing any script or stylesheet, run `npm run version-files` before committing. `npm test` fails if you forget.

- `index.html` contains the page structure and form controls.
- `styles.css` provides the neo-brutalist design, responsive layouts, themes, and print styles.

| Module | Responsibility |
|---|---|
| `js/main.js` | Entry point: creates the store, hash routing (`#today`, `#timetable`, `#calendar`, `#courses`, `#courses/<id>`, `#grades`, `#grades/past`, `#grades/settings`, `#study-hub`, `#notes`, `#profile`), theme picker, old-version notice, start-up account flow |
| `js/ui.js` | Shared DOM-free helpers: dates, time formatting, colour palette, ids |
| `js/highlight.js` | Language table and `highlightCode` (pure) |
| `js/store.js` | Data shape, validation, conversion from older versions, data operations, one-week class changes, change tracking, `createStore` (guest or account copy) |
| `js/sync.js` | Sync merge rules (pure): later edit wins, tombstones, course folding, first sign-in choices |
| `js/syncengine.js` | Uploads changed items after each edit and merges live changes from other devices (cloud passed in) |
| `js/cloud.js` | The only module that talks to Firestore |
| `js/session.js` | Signed-in session: which copy is used, first sign-in choice, sync engine, Delete account |
| `js/today.js` | Today page |
| `js/board.js` | This week planner |
| `js/mathtext.js` | When `$…$` is math, Markdown splitting, symbol templates (pure) |
| `js/mathblocks.js` | Math editing in notes |
| `js/selectors.js` | Pure read helpers: which classes happen on a date (`classesOn`), semester weeks and breaks, week bounds, focus totals, next class, coming up, note grouping and search, calendar months and what is on each day (`dayItems`) |
| `js/editor.js` | HTML sanitiser, Markdown conversion, rich-text toolbar |
| `js/codeblocks.js` | Code block editing |
| `js/timetable.js` | Week grid, class form with course field, one-week changes, break week picker, PDF and `.ics` export |
| `js/calendar.js` | Calendar tab: month, the chosen day, and the form for events, exams and to-dos |
| `js/ical.js` | The text of the `.ics` calendar file (pure) |
| `js/study.js` | Exams, to-dos, Pomodoro with the "Studying:" picker and focus recording |
| `js/courses.js` | Courses tab, course form, course page |
| `js/gradecalc.js` | Every grade calculation (pure): scale rules, course totals, GPA, targets, chart positions and their wording |
| `js/marks.js` | Marks card on the course page |
| `js/grades.js` | Grades tab and its Overview |
| `js/gradesettings.js` | Grades → Settings: the grading scale |
| `js/pastgrades.js` | Grades → Past semesters: starting CGPA, past courses, chart |
| `js/finishsemester.js` | Finish semester review and Undo |
| `js/dom.js` | Small DOM helpers shared by the grade screens |
| `js/notes.js` | Notes list, search, open note, course tag, downloads, delete |
| `js/account.js` | Account preference rules (pure): guest or Google, which screen opens first, avatar |
| `js/auth.js` | Loads Firebase on demand; Google sign-in, sign-out and deleting the sign-in |
| `js/autherrors.js` | Plain-language sign-in error messages (pure) |
| `js/firebase-config.js` | Firebase web config; `null` until a project is set up (sign-in then says it isn't set up) |
| `js/welcome.js` | Animated welcome page |
| `js/profile.js` | Profile page and the header account button (`#profile`) |

### Saved data

A guest's data lives in one `localStorage` key, `weekwise-data-v2`; each signed-in account has its own copy in `weekwise-data-v2-user-<uid>` (kept after sign-out, shown only to that account). Both are owned only by `js/store.js`. Every change goes through the store, which validates it, stamps the changed items, saves it, and tells the screens to redraw. Its shape (version 7):

```json
{
  "version": 7,
  "courses": [{ "id": "", "name": "", "color": "", "code": "", "instructor": "", "credits": 4, "focusGoalHours": 5, "createdAt": "", "updatedAt": "" }],
  "classes": [{ "id": "", "courseId": "", "type": "lecture", "format": "physical", "venue": "", "day": 0, "start": "10:00", "end": "11:30", "updatedAt": "" }],
  "classChanges": [{ "id": "x-<classId>-2026-12-15", "classId": "", "date": "2026-12-15", "kind": "change", "newDate": "2026-12-17", "start": "14:00", "end": "15:00", "venue": "", "updatedAt": "" }],
  "exams": [{ "id": "", "name": "", "date": "2027-01-12", "courseId": null, "updatedAt": "" }],
  "events": [{ "id": "", "title": "", "date": "2026-12-16", "start": "18:00", "end": "19:00", "place": "", "courseId": null, "repeatUntil": "2027-01-20", "updatedAt": "" }],
  "todos": [{ "id": "", "title": "", "deadline": "2026-12-18", "done": false, "courseId": null, "workDays": [], "doneOn": null, "updatedAt": "" }],
  "notes": [{ "id": "", "title": "", "content": "<p></p>", "courseId": null, "createdAt": "", "updatedAt": "" }],
  "focusSessions": [{ "id": "", "courseId": null, "minutes": 25, "endedAt": "", "updatedAt": "" }],
  "assessments": [{ "id": "", "courseId": "", "name": "Midterm", "weight": 30, "score": 68, "outOf": 100, "examId": null, "createdAt": "", "updatedAt": "" }],
  "courseGrades": [{ "id": "g-<courseId>", "courseId": "", "final": { "kind": "letter", "letter": "A" }, "target": "A", "updatedAt": "" }],
  "pastSemesters": [{ "id": "", "name": "Year 1 Sem 1", "position": 1, "updatedAt": "" }],
  "pastCourses": [{ "id": "", "semesterId": "", "name": "", "code": "", "credits": 4, "kind": "letter", "letter": "A", "points": 4, "excluded": false, "createdAt": "", "updatedAt": "" }],
  "gradeScale": { "maxGpa": 4, "rows": [{ "letter": "A", "min": 80, "points": 4 }], "updatedAt": "" },
  "gpaPlan": { "startGpa": 3.42, "startCredits": 45, "targetCgpa": 3.5, "updatedAt": "" },
  "semester": { "start": "2026-09-07", "weeks": 14, "breaks": [9], "updatedAt": "" },
  "deleted": { "notes/<id>": "<deleted at>" },
  "pendingSync": ["todos/<id>"],
  "openNoteId": null,
  "lastFocusCourseId": null
}
```

`classChanges` holds at most one item per class and usual `date`; a cancelled class has `"kind": "cancel"` and no `newDate`, times or venue. Deleting a class, or changing its day, removes its changes. `breaks` lists semester week numbers; weeks run Monday to Sunday and week 1 holds the start date. Version 5 added both.

Version 6 added grades. `assessments` are the marks inside a course (`score` is null until marked). `courseGrades` holds at most one item per course: the grade set by hand, if any, and the target. `kind` is `letter`, `pass`, `fail` or `withdrawn`; only letters have points and count in GPA. `pastCourses` keep their own letter and points, so changing the scale never changes them. `gradeScale` is null until the student saves one, and no GPA is shown before that. `semester`, `gradeScale` and `gpaPlan` sync as single documents (`settings_<name>`).

Version 7 added `events`. No `start` means all day; `end` is optional and always after `start`. `repeatUntil` repeats the event every week on the same weekday, up to and including that date; null means once.

`deleted` holds tombstones (kept 90 days) so a delete reaches other devices and an older copy can't bring the item back. `pendingSync` lists changes not yet confirmed by the cloud. In the cloud each item is a document `users/{uid}/items/{type}_{id}` with `editedAt` (when the edit was made) and `updatedAt` (server time); the later edit wins per item. `firestore.rules` limits each account to its own documents.

Settings keep their own small keys and stay per device: `weekwise-theme-v1`, `weekwise-weekends-v1`, `weekwise-calendar-hidden-v1` (kinds hidden in the Calendar) and `weekwise-pomodoro-chime-v1`. Semester dates moved into the data in version 4 (copied once from `weekwise-semester-v1`, which is left in place). `weekwise-account-v1` records whether this device chose guest or Google, with the Google uid, name, email and picture cached so the app opens offline. `weekwise-guest-claimed-v1` records which account took in this device's guest data; it is offered to no other account. The version 1 keys (`weekwise-courses-v1`, `weekwise-exams-v1`, `weekwise-todos-v1`, `weekwise-notes-v1`) are read once to convert existing data and are never written or deleted afterwards.

If `weekwise-data-v2` cannot be read, its text is first copied to `weekwise-data-v2-corrupt-<time>` and the app starts empty. If it was saved by a newer version (`version` above 7), the app shows it read-only with a notice and saves nothing until the page is reloaded on the newer version.

## Run locally

Serve the repository directory with any static HTTP server and open it in a current browser; this gives browser storage a consistent origin. For example, `python -m http.server 5173` and then open `http://localhost:5173`. GitHub Pages hosts the deployed version at [tzenyuan.github.io/weekwise-timetable](https://tzenyuan.github.io/weekwise-timetable/).

### Setting up Google sign-in

Sign-in needs a Firebase project (free):

1. Create a project in the [Firebase console](https://console.firebase.google.com/).
2. Authentication → Sign-in method → enable **Google** and choose a support email.
3. Authentication → Settings → Authorised domains: make sure `localhost` and your GitHub Pages domain are listed.
4. Project settings → Your apps → add a **Web app**, copy its config object, and paste it into `js/firebase-config.js` in place of `null`.
5. Build → **Firestore Database** → Create database (production mode, a region near your users).
6. Firestore → Rules: paste the contents of `firestore.rules` and **Publish**.

The config values are public by design. Until it is filled in, the app works as guest-only.

Run the unit tests (store, conversion, selectors, highlighter and helpers) with Node's built-in test runner; there are no dependencies to install:

```
npm test
```

## Testing guide

Unit tests cover the logic. Check the screens in a current desktop browser, and again at about 375px width, in all five themes:

1. Open the app, add classes on different weekdays, and confirm the weekly view, editing, weekend toggle, and automatic save work after a reload. Typing a new course name in the class form creates a course; typing an existing name with different capital letters or surrounding spaces uses that course.
2. Change a course color and verify that every class of that course uses it. Try each theme and check the layout at a narrow window width.
3. Set the semester start date and number of weeks, then verify the percentage complete. Add an exam and a to-do with a deadline and a course; check the countdown, completion checkbox, course chip, Pomodoro controls, and optional session-end chime.
4. In Courses, add a course, open its page, and check the four boxes: classes (click one to edit it, use Add class), coming up (add an exam or to-do), notes (New note opens it in Notes), and focus this week. Set a weekly goal with Edit course and complete a focus session with the course chosen under "Studying:"; the total and goal bar should update. Delete the course and confirm its exams, to-dos and notes remain as "No course" and the Pomodoro picker returns to "No course".
5. Name a course or note `<img src=x onerror=alert(1)>` and confirm it shows as literal text everywhere.
6. In Notes, create several notes, search for text inside a code block, change a note's course, and download both file formats. Confirm the Markdown download preserves formatting. Delete a note and confirm it asks first.
7. In a note, insert a code block, pick a language, and type code with indentation. Check the colouring, that Tab indents, that Enter keeps indentation, that Ctrl+Enter leaves the block, and that the block survives a reload and appears as a fenced block in the Markdown download.
8. Export a PDF and open the `.ics` file in a text editor. For calendar-export edge cases, use a long course name and venue containing commas and semicolons, include non-English text, and choose an end date near the end of the semester. Check that text is preserved, special characters are escaped, long lines are folded, recurring events stop at the chosen date or the end of the semester, and classes after it are excluded. Cancelled dates and break weeks appear as `EXDATE`, and a one-week change as its own event with a `RECURRENCE-ID`.
9. Open Weekwise in two tabs and confirm a change in one appears in the other. To check the old-version notice, open the browser console in one tab and run `localStorage.setItem("weekwise-exams-v1", "[]")` while another tab is open (the storage event only reaches other tabs): the notice appears in the other tab, and Dismiss hides it until the next such change. This overwrites version 1 exams, so only try it with throwaway data.
10. Clear site data and reload: the welcome page animates (about 2 seconds; a click skips it without choosing a button). Continue as guest, reload, and confirm it doesn't come back. With saved data and no `weekwise-account-v1` key, the app opens straight in as a guest. Sign in with Google (or, without a Firebase config, check the "isn't set up yet" message), open the profile from the header, check the stats, and sign out: the welcome page returns and the data is unchanged. Sign out in one tab and confirm another open tab shows the welcome page.
11. Signed in on two browsers (or a normal and a private window): add a to-do in one and confirm it appears in the other within a few seconds with the header on *Synced*. Go offline (DevTools → Network → Offline), edit, see *Offline — changes will sync*, go back online and confirm it arrives. With guest data and an account that has data, sign in and confirm the Merge both / Use account data / Use this device's data choice appears once.
12. Import the `.ics` file into a calendar app to verify its display and recurrence. This final import depends on the calendar application and is not performed automatically by Weekwise.
13. Tap a class on the timetable and cancel it for that week: it stays, struck through, shows as cancelled on Today, and disappears from the board and "next class". Move another class into its slot and confirm both can still be tapped. Restore both. Change a class's usual day while it has one-week changes and confirm it warns first.
14. In the semester panel, mark a break week: the timetable shows **Break week** and no classes, the weeks around it are unchanged, and the teaching-week count drops by one. Shorten the semester below that week and the break goes. Go to a week outside the semester and confirm the banner gives its dates.
15. In Grades → Settings, save the example scale, then try to save one without a 0% row, with a repeated letter, and with letters typed into a number box: each shows a message and nothing is saved. Type a change without saving, change data in another tab, and confirm your typing is still there.
16. On a course page, add marks worth 40% and an unmarked final worth 60%, pick a target, and check the "you need" line by hand. Go over 100% (refused), add a bonus mark (22 out of 20), link a mark to an exam and delete the exam (the mark stays). Leave the form half-filled for over a minute and confirm nothing is lost.
17. In Grades, check the GPA by hand with one course without credits (listed as not counted) and one with 0 credits (ignored). In Past semesters, add a starting CGPA, two semesters, a retake with the old attempt not counted, and a letter that isn't on your scale. Finish a semester with one course removed, one kept and one not recorded, then Undo: everything comes back. Confirm no grade appears on Today, Timetable, Study hub or the profile. Use `<img src=x onerror=alert(1)>` as a mark and semester name.
18. In Calendar, add an all-day event, a timed one and one that repeats weekly until a date; check the last week shows it and the next doesn't. Try an end time before the start and a last date before the event (both refused). Edit it, delete it and Undo. Hide each kind and reload: the choice is kept. Move between days with the arrow keys, across a month end. Open a class from a day and confirm Timetable shows that week with its one-week options.

## Known limitations

- One date of a weekly event can't be skipped or changed on its own, and an event can't run past midnight or over several days. Events are not in the `.ics` export.
- Grades have no "best 5 of 6" or nested weights (enter them as one combined mark), and can't be exported.
- A device still running the version before grades ignores them. If it merges two courses with the same name, the marks of the one that goes are lost. Two offline devices that both finish a semester create it twice. A mark edited offline after another device finished the semester comes back on the kept course.
- Extra one-off classes that aren't part of a weekly class (a makeup lecture, say) can be added as events, which show in the Calendar and on Today but not on the Timetable.
- As a guest, data is stored only in the current browser profile, and clearing that profile's site data removes it. Signed in, it is also kept in the cloud.
- Two edits to the same item on two offline devices are not combined: the later edit wins whole.
- PDF export uses the browser's print dialog; choose “Save as PDF” there.
- Calendar import and display can vary between calendar applications. The `.ics` export is a recurring schedule, not a connection that syncs future edits.
- Underlined text in `.md` exports uses the widely supported inline HTML `<u>` tag because standard Markdown has no underline syntax.
- There is no version history, notifications or collaboration. A single note over about 1 MB can't be uploaded (Firestore's document limit); it stays on the device.
- Old-version tabs: a tab opened before the update (or a cached copy) keeps running the old code and saving to the version 1 keys, which the new version no longer reads. The new version shows a notice when it detects such a change, but does not merge it. Rolling back to the old version brings back the version 1 data as it was at conversion time, plus any edits made in old tabs; anything created only in the new version (courses, multiple notes, focus time) is not visible to the old version.
- Newer-version data: if a newer WeekWise has saved the data, this version only displays it and keeps nothing you change. Unreadable saved data is kept in a `weekwise-data-v2-corrupt-<time>` key but is not repaired or restored automatically.

## License

Released under the MIT License. See [LICENSE](LICENSE).
