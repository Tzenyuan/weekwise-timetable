# Weekwise

Weekwise is a lightweight weekly timetable and study planner that runs directly in a modern browser. It helps students organize recurring classes, track a semester, and keep study tasks in one place.

## Screenshots

![Weekwise weekly timetable](screenshots/timetable.png)

![Weekwise study hub](screenshots/study-hub.png)

![Weekwise rich-text notes](screenshots/notes.png)

## Features

- Create and edit recurring classes with a course name, day, start and end time, venue, and in-person or online format.
- Label each class as a lecture or tutorial.
- View a weekly timetable, with an option to include Saturday and Sunday.
- Schedule classes to the minute on an aligned hourly grid with quarter-hour guides.
- Choose from 18 distinct course colors in a grid palette. Classes with the same course name share a color.
- Automatically save timetable, semester, exam, to-do, and theme settings in the browser.
- Set a semester start date and length to see semester progress.
- Export the timetable as a printable PDF or a recurring iCalendar (`.ics`) file. Calendar export can optionally stop on a selected end date.
- Use the Study Hub for exam countdowns, a Pomodoro timer, and deadline-based tasks.
- Write and format notes directly with bold, italic, underline, and lists. Notes autosave in the browser and can be downloaded as `.txt` or `.md`.
- Add Notion-style code blocks to notes for Python, Java, JavaScript, TypeScript, C, C++, C#, HTML, CSS, SQL, or plain text. Code is coloured as you type, keeps its indentation, and has a copy button. It is never run. Markdown downloads keep each block's language.
- Hear an optional, more prominent Pomodoro ringtone; preview it before starting a session.
- Choose from five neo-brutalist themes: three light (Mint, Lemon, Peach) and two soft dark (Dusk, Pine).

## Architecture

Weekwise is a static app with no account system, build step, or third-party JavaScript dependencies. Their data stays in the user's browser.

- `index.html` contains the page structure and form controls.
- `styles.css` provides the neo-brutalist design, responsive layouts, themes, and print styles.
- `app.js` handles timetable, Study Hub, notes, browser storage, and file exports.

Timetable and study data use browser `localStorage`.

## Run locally

Serve the repository directory with any static HTTP server and open it in a current browser; this gives browser storage a consistent origin. GitHub Pages hosts the deployed version at [tzenyuan.github.io/weekwise-timetable](https://tzenyuan.github.io/weekwise-timetable/).

## Testing guide

There is no build step or automated test runner. Check the app in a current desktop browser:

1. Open the app in a current desktop browser, add classes on different weekdays, and confirm the weekly view, editing, weekend toggle, and automatic save work after a reload.
2. Change a course color and verify that another class with the same course name uses that color. Try each theme and check the layout at a narrow window width.
3. Set the semester start date and number of weeks, then verify the percentage complete. Add an exam and a to-do with a deadline; check the countdown, completion checkbox, Pomodoro controls, and optional session-end chime.
4. Export a PDF and open the `.ics` file in a text editor. For calendar-export edge cases, use a long course name and venue containing commas and semicolons, include non-English text, and choose an end date near the end of the semester. Check that text is preserved, special characters are escaped, long lines are folded, recurring events stop at the chosen date, and classes after it are excluded. The export end date is optional.
5. In Notes, type normally, select text, apply bold/italic/underline and lists, then reload to check autosave and download both file formats. Confirm the Markdown download preserves formatting.
6. In Notes, insert a code block, pick a language, and type code with indentation. Check the colouring, that Tab indents, that Enter keeps indentation, that Ctrl+Enter leaves the block, and that the block survives a reload and appears as a fenced block in the Markdown download.
7. Import the `.ics` file into a calendar app to verify its display and recurrence. This final import depends on the calendar application and is not performed automatically by Weekwise.

## Known limitations

- Data is stored only in the current browser profile. It is not synchronized between devices, and clearing that profile's site data removes it.
- PDF export uses the browser's print dialog; choose “Save as PDF” there.
- Calendar import and display can vary between calendar applications. The `.ics` export is a recurring schedule, not a connection that syncs future edits.
- Underlined text in `.md` exports uses the widely supported inline HTML `<u>` tag because standard Markdown has no underline syntax.
- Weekwise does not have accounts, cloud backup, notifications, or collaboration.

## License

Released under the MIT License. See [LICENSE](LICENSE).
