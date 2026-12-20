# Grades and GPA tracker: design

Date: 2026-12-20
Status: approved

## Intent

WeekWise knows a student's courses, classes, exams and to-dos, but not how any of it is going. Mid-semester, students ask two questions: "where do I stand?" and "what do I need on the final?" Today they answer them in a spreadsheet.

This feature adds:

1. **Marks inside a course**: weighted assessments that add up to a course total and a letter grade.
2. **GPA across courses**: this semester's GPA and the cumulative GPA (CGPA), on a grading scale the student sets.
3. **Targets**: what is needed on the remaining work for a course grade, and this semester for a CGPA.
4. **Finish semester**: saves final grades as a permanent record that survives deleting the courses.

## Goals

- Works for any university: the student sets the maximum GPA and the whole grade table.
- Every number on screen can be explained: what it includes, what was left out and why, and whether it is projected or final.
- CGPA works from day one, using either one starting line or a list of past semesters.
- Finished results never change by themselves, whatever happens later to the scale or the courses.
- Grades sync like the rest of the data, and work offline and for guests.

## Non-goals

- Transcript export (PDF or CSV), or importing from a university portal.
- A full archive of old semesters (timetables, notes, to-dos).
- Reminders to enter marks, class averages or ranks.
- Nested or dropped marks ("best 5 of 6 quizzes"). For now, enter them as one combined line.
- A "try different grades" playground.
- A choice of built-in university scales. There is one editable example.
- Grades on Today, the timetable, Study hub or the profile. They appear **only** in the Grades tab and on course pages, so a GPA never shows up over someone's shoulder.

## Anti-goals (a failure even if it works)

- A GPA is shown on a scale the student never confirmed.
- A projected number looks like a final one, or a course is silently missing from a GPA.
- The same credits are counted twice without the student being able to see it.
- A device still running the old version erases grades by editing a course.
- Finishing a semester by accident loses marks or classes with no way back.

## Constraints

- Static, no-build ES modules. Rules are pure and tested in `tests/`; screens only render and take input.
- All data goes through `js/store.js`. `DATA_VERSION` goes 5 → **6**.
- User text (course, assessment, semester and letter names) reaches the DOM through `textContent` only.
- No chart library or other new dependency.
- Works at 375px and in all five themes, with mouse, touch and keyboard.
- `firestore.rules` accepts any document under `items/`, so no console change is needed.

## Approaches

1. **Grades as fields on each course** (`course.assessments = […]`). Simple, but an old-version device rewrites a course without fields it doesn't know, erasing the grades. Two devices adding marks to one course would also lose one. Rejected (anti-goal).
2. **Each mark, past course and past semester as its own synced item, and the scale as a synced setting.** Picked. It fits the existing "later edit wins per item" rule, and old versions ignore item types they don't know.
3. **Grades kept on one device only.** More private, but phone and laptop would show different CGPAs. Rejected.

## What the student sees

### Grades tab

A new top tab: Today · Timetable · Courses · **Grades** · Study hub · Notes. It has three sections, each with its own address: **Overview** (`#grades`), **Past semesters** (`#grades/past`) and **Settings** (`#grades/settings`).

Six tabs don't fit in one row at 375px, so on narrow screens the tabs become two rows of three.

### Settings

- **Maximum GPA**: above 0, up to 100.
- **Grade table**: rows of letter, minimum mark (%) and grade points, with add and remove.

It opens with an editable example and the line "This is an example. Change it to match your university.":

| Letter | From % | Points | | Letter | From % | Points |
|---|---|---|---|---|---|---|
| A+ | 90 | 4.00 | | B- | 60 | 2.67 |
| A | 80 | 4.00 | | C+ | 55 | 2.33 |
| A- | 75 | 3.67 | | C | 50 | 2.00 |
| B+ | 70 | 3.33 | | D | 40 | 1.00 |
| B | 65 | 3.00 | | F | 0 | 0.00 |

Nothing counts until **Save my scale** is pressed. Until then:

- Marks can be entered, and course pages show percentages but no letters.
- Overview shows a prompt to set the scale in place of any GPA.
- Adding past results, the starting line, targets and Finish semester are unavailable and point to Settings.

Saving is refused, with the reason beside the row, when:

- there are fewer than 2 rows or more than 20;
- a letter is empty, longer than 8 characters, or repeated (ignoring case);
- a letter is "Pass", "Fail" or "Withdrawn", which are built in;
- a minimum mark is outside 0–100 or repeated, or no row starts at 0%;
- points are below 0 or above the maximum GPA.

Saving is allowed, with a warning first, when:

- the maximum GPA changes and there are past records or a starting line: "Your past semesters keep their old points, so your CGPA may mix two scales.";
- a higher mark earns fewer points than a lower one, which is probably a typing mistake;
- a removed or renamed letter is in use as a current course's set grade or target. The warning names those courses.

Three results are always available alongside the letters: **Pass**, **Fail (not counted)** and **Withdrawn**. They have no points and never affect GPA. An ordinary F is a table row worth 0 points, so it does count.

### Marks card (course page)

A new **Marks** card on the course page. It is the only place to edit a current course's marks.

- **Assessments**: name, weight (% of the course), and a score that can stay empty. A score is either "15 out of 20" or a percentage, which is stored as out of 100. Rows can be added, edited and deleted.
- **Add from my exams** lists this course's exams that aren't linked yet, and fills in the name. The link is optional. It shows the exam's date, and the name is a copy, so renaming the exam doesn't change it. Deleting the exam keeps the mark and removes the link.
- **Total so far**, for example: `80% · A so far · 40% of the course marked`.
- **Final grade**: "From marks" by default, or a letter, Pass, Fail (not counted) or Withdrawn chosen by hand. A chosen grade always wins and is labelled "Set by you".
- **Target grade**: pick a letter and see what is needed (below).

Limits: name 1–60 characters; weight above 0, up to 100; score 0 or more; "out of" above 0. A score above full marks is allowed and labelled "bonus".

Weights: under 100% shows a gentle note ("Weights add up to 80%"). A save that takes them over 100% is refused. Syncing two devices can still take a course over 100%, so that state must be handled: show "Weights add up to 120%. Fix them to see your final grade", keep "so far" working, treat the course as unfinished, and allow any edit that lowers the total.

### What do I need? (course)

Shown when a target is picked and no final grade is set by hand.

- Weights don't add up to 100%: say what is missing.
- Several assessments left: "For an A, average **80%** on the remaining 60%."
- One left: "For an A, you need **80%** on Final exam."
- Already there even with 0 on the rest: "Already secured."
- More than 100% needed: "Out of reach. The most you can get is 78% (A-)." This assumes full marks and no bonus on the rest.
- Nothing left: "Reached" or "Not reached".

### Overview

- **CGPA**, from the starting line and finished semesters only, with the credits it counts. "—" when there are none.
- **Projected CGPA** beside it, which adds the current courses.
- **This semester's GPA**, labelled **Projected** until every current course is settled.
- **Target CGPA**: type one, and see "**3.62** this semester gets you to 3.50". Special cases: already secured; can't be reached this semester, with the best possible CGPA; no current course has credits.
- **Current courses**: each with its credits, total so far, letter and target line. Tapping one opens its course page.
- **Left out**: courses not counted yet, by name and reason: "no credits set", "no marks yet", or "its grade is no longer on your scale".
- **Finish semester** button.

### Past semesters

- **Starting line**: "CGPA so far" and "Credits that counted". Explained as: "Everything **before** the first semester listed here. Don't include semesters you list below." The sum is always visible: "45 credits before + 32 credits listed = 77". Both fields or neither must be filled. The CGPA must be 0 to the maximum GPA, and the credits above 0, up to 1000.
- **Semesters**, oldest first, in the order added, with up and down buttons. Each shows its name, GPA, counted credits, and courses.
- **Past course**: name, credits (0–30) and grade are required; code is optional. Picking a letter fills in the points from the scale. Both the letter and points can then be changed for that record, for grades from an older scale. Those points are not limited by today's maximum GPA. Duplicate names are allowed, because of retakes.
- **Don't count in GPA** can be ticked on any past course. Retakes: every attempt counts unless the student ticks this on the old one.
- Semesters and courses can be added, edited and deleted. Deleting asks first. Deleting a semester deletes its courses.
- **Chart**, from two semesters up: a bar for each semester's GPA and a line for the CGPA after it. Every value is also in the list as text, and the chart has a text description. Semesters with no counted credits have no bar.

### Finish semester

1. A review opens with a name field (e.g. "Year 1 Sem 1") and every current course: its credits, its grade, and whether that grade is final, based on unfinished marks, or missing. Each course can be given a different grade, or **Don't record**.
2. **Save** is blocked until every recorded course has credits and a grade, and at least one course is recorded.
3. Each course also has a **Remove from my courses** tick, off to start. The review says what removal does: its classes go, while its exams, to-dos, notes and focus time stay without a course. A course that is both "Don't record" and "Remove" is called out, because its marks would be lost.
4. Saving adds the semester to the end of Past semesters, with each course's name, code, credits, letter and points **copied**, so later changes can't alter them.
   - Recorded courses that are kept have their marks, set grade and target cleared, so the same result can't be saved twice.
   - "Don't record" courses that are kept are left untouched.
   - Semester dates are left alone.
5. The confirmation message has **Undo** for 15 seconds (the usual 6 is too short to notice a mistake here). Undo removes the new semester and brings back the courses, classes, one-week changes, marks, grades, targets and links. Any edits made in between are kept.

After that, a past semester can be edited or deleted, but not turned back into current courses.

### Deleting a course

Deleting a course also deletes its marks, set grade and target. The warning says so when there are any: `Delete "Calc"? Its 2 classes and 3 marks will be removed. …`. Past records stay.

## Calculations

All in the new pure module `js/gradecalc.js`.

**So far** = Σ(weight × score ÷ out of) ÷ Σ(weight), over scored assessments, as a percentage. It can go above 100 with bonus marks.

**Letter** = the row with the highest minimum at or below the mark. Marks are **never rounded up**: with an A at 80, 79.6 is not an A. Comparisons allow for floating-point error (1e-9), so an exact 80 stored as 79.99999999999 is an A.

**Complete** = weights add up to 100 (within 0.05, so three weights of 33.33 count) and every assessment has a score.

**Needed (course)** = (target minimum − earned) ÷ remaining weight, where earned = Σ(weight × score ÷ out of) in course points. 32 earned, 60% remaining and a target of 80 gives 80%. Shown to 1 decimal, rounded **up**, so reaching the number shown is always enough.

**Current course in the GPA**, first match wins:

| Situation | In the GPA? | Settled? |
|---|---|---|
| Set to Pass, Fail (not counted) or Withdrawn | No | Yes |
| Credits are 0 | No | Yes |
| Credits are empty | No, listed as left out | No |
| Set letter that is no longer on the scale | No, listed as left out | No |
| Set letter | Yes | Yes |
| No scored assessments | No, listed as left out | No |
| Complete marks | Yes | Yes |
| Some marks | Yes, using "so far" | No |

This semester's GPA is **Projected** while any current course isn't settled.

**GPA** = Σ(points × credits) ÷ Σ(credits) over counted courses. **CGPA** adds the starting line as `startGpa × startCredits`. With no counted credits there is no number, shown as "—".

**Needed (GPA)** = (target × (B + S) − CGPA × B) ÷ S, where B is the credits already counted and S is the credits of current courses, leaving out those with empty or 0 credits or set to Pass, Fail (not counted) or Withdrawn. It is unreachable when above the highest points in the grade table. The best possible CGPA uses those same points. Shown to 2 decimals, rounded up.

GPAs show 2 decimals, rounded for display only. Comparisons with targets use the exact value.

## Data (version 6)

Four new synced types, added to the end of `SYNC_TYPES` in this order, so uploads send exams and courses before the marks that point to them:

```json
{
  "assessments":   [{ "id": "a…", "courseId": "c…", "name": "Midterm", "weight": 30, "score": 68, "outOf": 100, "examId": null, "createdAt": "…", "updatedAt": "…" }],
  "courseGrades":  [{ "id": "g-<courseId>", "courseId": "c…", "final": { "kind": "letter", "letter": "A" }, "target": "A", "updatedAt": "…" }],
  "pastSemesters": [{ "id": "s…", "name": "Year 1 Sem 1", "position": 1, "updatedAt": "…" }],
  "pastCourses":   [{ "id": "p…", "semesterId": "s…", "name": "Calculus II", "code": "MATH 202", "credits": 4, "kind": "letter", "letter": "A", "points": 4, "excluded": false, "createdAt": "…", "updatedAt": "…" }]
}
```

- `kind` is `"letter"`, `"pass"`, `"fail"` or `"withdrawn"`. `letter` and `points` are null unless it is `"letter"`. `final` and `target` can be null.
- `score` is null until the mark is back.
- `courseGrades` has a fixed id for each course, so two devices setting a grade end up with one item. It is removed when `final` and `target` are both null.

Two new synced settings beside `semester`, stored as single objects:

```json
{
  "gradeScale": { "maxGpa": 4, "rows": [{ "letter": "A", "min": 80, "points": 4 }], "updatedAt": "…" },
  "gpaPlan":    { "startGpa": 3.42, "startCredits": 45, "targetCgpa": 3.5, "updatedAt": "…" }
}
```

- `gradeScale` is null until the student saves one; the example table lives in code, not in the data. It is one object because half a scale from one device and half from another would be wrong.
- `gpaPlan` is separate, so setting a target on a phone can't undo a scale edit on a laptop. Clearing its fields stores nulls, never a missing object, because a missing setting wouldn't sync.

**Normalising** drops marks and grades whose course is missing, past courses whose semester is missing, and items with invalid fields. It clears an `examId` whose exam is missing. An invalid scale becomes null. It **keeps** weights above 100% in total and letters that aren't on the scale, which the screens explain.

**Migration 5 → 6** adds the empty lists and null settings. Nothing is stamped, because nothing was edited. A course's existing `credits` is used as it is.

## Store operations (`store.js`)

Each returns `{ ok, error }` like the existing ones:

- `addAssessment`, `updateAssessment`, `removeAssessment`
- `setCourseGrade`, `setCourseTarget`
- `setGradeScale`, `setGpaPlan`
- `addPastSemester`, `renamePastSemester`, `movePastSemester`, `deletePastSemester`
- `addPastCourse`, `updatePastCourse`, `deletePastCourse`
- `finishSemester(data, { name, courses })`, which does everything in one store update and returns an undo record
- `undoFinishSemester(data, record)`, which puts back only what finishing removed. It relinks an exam, to-do, note or focus session only if it still exists and still has no course. If a removed course's name has been taken since, it changes nothing and says so.

`deleteCourse` also removes the course's marks and grade. The Undo button does nothing if the person has switched account, or between guest and account, since.

## Sync (`sync.js`)

- **Settings**: the code that handles `settings/semester` becomes one list of setting keys (`semester`, `gradeScale`, `gpaPlan`), used by `docFor`, `applyDoc`, `mergeRemote`, `firstSignIn`, `stampChanges` and `changeTime`. Semester behaviour stays exactly the same.
- **Folding same-name courses** also moves `assessments`. A moved `courseGrades` item gets a new fixed id for the surviving course and the old id gets a tombstone. If both have one, the later edit wins. Folding may take weights over 100%, which is handled above.
- **Strays**: like one-week changes, a mark or grade whose course has a tombstone, or a past course whose semester has one, gets a tombstone and is queued. One whose parent hasn't arrived yet is left alone.
- **First sign-in**: "Merge both" keeps past semesters from both sides. If the same semester was typed on both, it appears twice and the student deletes one. "Use this device's data" keeps the account's scale and plan when the device has none, as it does for the semester.
- `DATA_LISTS` in `account.js` gains the new lists, and a saved scale counts as data, so a guest who has only entered grades is still asked what to do with them.
- `ID_PREFIX` gets the new types, and `cloud.js` writes `dataVersion: 6` for new accounts.

Known limits, accepted because they are rare and can be fixed by hand:

- A device still on version 5 ignores grades. If it merges two same-name courses during that time, the marks of the course that disappears are lost.
- Two offline devices finishing the same semester create it twice.
- A mark edited offline on one device after another device finished the semester comes back on the kept course.

## Modules

| Module | Change |
|---|---|
| `js/gradecalc.js` (new, pure) | Every calculation above, the example scale, and which courses count |
| `js/grades.js` (new, screen) | Grades tab: Overview, Past semesters with its chart, Settings, Finish semester |
| `js/marks.js` (new, screen) | Marks card on the course page |
| `js/store.js`, `js/sync.js`, `js/account.js`, `js/cloud.js` | Data, operations and sync, as above |
| `js/selectors.js`, `js/courses.js` | Delete warning; hosting the Marks card |
| `js/main.js`, `index.html`, `styles.css` | Tab, routes, a toast duration option, phone layout |

Docs: README (feature list, module table, data section, testing guide), `CLAUDE.md` (version, modules, data) and `privacy.html` (add marks, grades and GPA to the list of synced data).

## Left to the builder

- Visual details in all five themes, following the existing neo-brutalist style, including the chart.
- Keyboard and focus order, and exact wording where none is given here.
- The commit breakdown. A sensible order: data and calculations, sync, Settings, Marks card, Overview, Past semesters, Finish semester, docs.

## Testing

- **gradecalc**: so far with missing, bonus and "out of" scores; 79.6 against an 80 boundary, and floating-point 80; weights of 99.99, under and over 100; every row of the "in the GPA?" table; needed marks for several left, one left, secured, out of reach and nothing left, including that the rounded-up number really is enough; GPA and CGPA with the starting line, excluded retakes, Pass, 0 credits and nothing counted; needed GPA when reachable, secured, unreachable, with no past credits and with no current credits.
- **store**: validation of every field and scale rule; normalising; 5 → 6 keeps all existing data; deleting a course, exam or semester; finishing with kept, removed and unrecorded courses; undo, including after other edits and when a name has been taken; changing the scale leaves past records alone.
- **sync**: each new type and setting through `docFor` and `applyDoc`; clearing the plan syncs; two devices adding different marks to one course; folding with a grade on one side and on both; strays; the three first sign-in choices; the semester tests still pass unchanged.
- **By hand**: desktop and 375px with six tabs, all five themes, keyboard only, as a guest and signed in on two devices. Use course, assessment, semester and letter names such as `<img src=x onerror=alert(1)>` (shortened to fit where needed). Check that no grade appears on Today, the timetable, Study hub or the profile.
