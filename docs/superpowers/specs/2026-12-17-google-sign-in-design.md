# Google sign-in, welcome page and profile: design

Part of layer 5 ("Everywhere") of the WeekWise roadmap.

**Phase 1 (this design):** an animated welcome page, Google sign-in or guest, and a profile page, for the laptop website.
**Phase 2 (later, after phase 1 is finished):** syncing data across devices. Its agreed rules are kept at the end so phase 1 doesn't paint them into a corner.
**Play Store:** later still; not considered in phase 1.

## Intent

WeekWise will let a student sync between devices by signing in with Google. Phase 1 builds the front door: a welcoming first screen, the choice between **Sign in with Google** and **Continue as guest**, and a profile page where the person sees who they are signed in as and a summary of their WeekWise data. Sync is built on this working sign-in next.

## Goals

- An **animated welcome page** on first visit and after signing out, offering Sign in with Google or Continue as guest.
- **Sign in with Google** (Google is the only method) and **sign out**.
- A **guest** can use the whole app exactly as today and sign in later from the header.
- A **profile page** opened from the header showing account details and stats from the person's data.

## Non-goals (phase 1)

- Syncing or uploading any WeekWise data. In phase 1, data stays in this browser for guests and signed-in people alike.
- Any sign-in other than Google.
- Delete account (comes with phase 2, when there is cloud data to delete).
- Play Store / Android wrapper.
- Editing the profile (name, picture); these come from Google.

## Anti-goals (a failure even if it works)

- Existing data is lost or changes when someone signs in, signs out or picks guest.
- An existing user is forced through sign-in, or a guest is nagged.
- The app stops opening or working offline because Google/Firebase is unreachable; a guest never needs the network.
- The welcome animation gets in the way: long, unskippable, or shown on every visit.

## Constraints

- Static site on GitHub Pages; no server; no build step; native ES modules.
- Third-party code is vendored (as with `vendor/katex/`), so the app still opens offline. Firebase is only needed when signing in.
- All app data goes through `js/store.js`; screens render only. Phase 1 reads data for the profile stats but writes none of it.
- Stats are pure functions in `js/selectors.js` with Node tests in `tests/`; Firebase calls sit behind a small adapter module so the rest stays testable.
- The Firebase web config (API key, project id) is public by design and lives in the repo.
- Look and feel: the existing neo-brutalist design, all five themes, desktop and ~375px width.

## Approaches

1. **Firebase Auth, Google provider, `signInWithPopup`.** *Chosen.* Google's own sign-in service; on a laptop browser the popup works on GitHub Pages; the same project gets Firestore in phase 2. Free.
2. **Google Identity Services alone (no Firebase).** Gives a Google ID token and profile without Firebase, but phase 2 needs a backend with per-user security, so this would be replaced. Rejected.
3. **Supabase Auth.** Works, but redirects to Supabase's domain and phase 2 would then be on Supabase too; no advantage over Firebase here. Rejected.

(Earlier the plan used Google Identity Services + `signInWithCredential` because popups are unreliable inside a Play Store app. That only matters for the Play Store, which is out of scope; revisit it then.)

## Design

### Welcome page

Full screen, in the current theme:

```
            WeekWise            <- the name draws in
   ┌──┬──┬──┬──┬──┐
   │▇ │  │▇ │  │  │            <- class cards drop into a small week grid
   │  │▇ │  │▇ │▇ │
   └──┴──┴──┴──┴──┘
   Plan your week, classes and study.

   [ G  Sign in with Google ]
   Sign in to keep your account; sync between devices is coming.

   [   Continue as guest   ]
   Everything stays on this device.
```

- Animation about 2 seconds: name draws in, cards slide/drop into the grid, then the buttons fade in. Any click or key skips straight to the end state. `prefers-reduced-motion` shows the end state with no motion.
- Shown on a device's **first visit** and **after signing out**. Not shown again once a choice is made.
- **Existing users skip it** (my call): a device that already has WeekWise data opens as a guest straight into the app, with a "Sign in" button in the header.
- The choice is remembered per device in a new preference key (e.g. `weekwise-account-v1`: `"guest"` or `"google"`). Firebase keeps the session itself.
- Sign-in fails or is cancelled: stay on the welcome page with a short message; Continue as guest still works. Offline: the Google button says sign-in needs a connection.

### Header

- Guest: a **Sign in** button.
- Signed in: the Google profile picture (initial letter if none).
- Either opens the profile page.

### Profile page

A route `#profile`, laid out like the course page boxes:

- **Account:** picture, name, email, "Signed in with Google". For a guest: "Guest — your data stays on this device", and a **Sign in with Google** button.
- **Your WeekWise** stats (from the current data, pure selectors):
  - courses; classes per week
  - to-dos done and still open
  - notes written
  - focus time this week and in total
  - next exam with its countdown (or "No exams coming up")
- **Sign out** (signed in only): confirm, sign out of Firebase, go to the welcome page. Data on the device is untouched.

### Data in phase 1

Signing in or out does not move, split or change any WeekWise data: there is one copy in this browser (`weekwise-data-v2`) whoever is signed in. That is acceptable on a personal laptop; phase 2 gives each account its own copy.

## Decided by the person

- Phase 1 is welcome page, sign-in and profile page on the laptop website; sync comes after; Play Store later.
- Google is the only sign-in method; guest mode sits beside it with data on the device only.
- Sign-in is optional; existing users aren't forced to sign in.
- An animated welcome page; a profile page reached from the header showing some of their data.
- Built on Firebase.

## Left to the builder

- Firebase SDK version and which modular files to vendor.
- Exact animation, markup and styling, within the existing themes and the timing/skip/reduced-motion rules above.
- Preference key name.

## Needs the person (setup outside the code)

- Create a Firebase project, turn on the Google sign-in provider, and add `localhost` and `tzenyuan.github.io` as authorised domains.
- Fill in the OAuth consent screen (app name, support email).

---

## Phase 2 (later): sync — agreed so far

Recorded so phase 1 stays compatible; to be designed in full when phase 1 is done.

- Firebase Cloud Firestore, one document per item: `users/{uid}/items/{type}_{id}`. Rules: each user reads/writes only their own `users/{uid}/**`.
- Each account gets its own local copy (e.g. `weekwise-data-v2-user-<uid>`); guest data stays in `weekwise-data-v2`. Another account on the same device never sees the first one's data. Sign-out keeps the device copy.
- First sign-in with both guest and cloud data: ask **Merge both** (recommended) / **Use account data** / **Use this device's data**. Guest data is offered to one account per device only.
- Data version 4: `updatedAt` on every item, tombstones for deletes. Per-item, the later edit wins, ordered by the server timestamp; pending local edits are kept until confirmed.
- Courses with the same name (case and spaces ignored) are folded on every merge; the earliest `createdAt` survives, ties to the lowest id.
- Uploads debounced after saves; downloads on open, focus, "Sync now" and a short poll; works offline.
- Delete account (cloud data + sign-in) arrives with phase 2; privacy policy page and README privacy text updated then.
