# Luna — Period & Cycle Tracker

**A private, offline-first menstrual health app. No accounts, no servers, no trackers, no AI.**

*Created by **Sid Anajao**.*

Luna is a complete Progressive Web App built with plain HTML5, CSS3 and vanilla JavaScript.
Everything it knows lives in your browser's IndexedDB on your own device. Once installed it
works with no network connection at all — and it never makes a network request of its own.

> **Luna is an educational tracker.** It estimates cycle timing from the dates you log. It does
> not diagnose conditions, confirm or rule out pregnancy, or prevent pregnancy. Calendar
> predictions must never be used as contraception. If something about your health worries you,
> speak to a clinician.

---

## Contents

1. [Features](#features)
2. [Project structure](#project-structure)
3. [Run it locally](#run-it-locally)
4. [Deploy to GitHub Pages](#deploy-to-github-pages)
5. [Install on Android](#install-on-android)
6. [Test offline mode](#test-offline-mode)
7. [Package it as an APK](#package-it-as-an-apk-optional)
8. [Backup and restore](#backup-and-restore)
9. [Privacy and data](#privacy-and-data)
10. [How predictions work](#how-predictions-work)
11. [Reminders and their limits](#reminders-and-their-limits)
12. [Updating a deployed copy](#updating-a-deployed-copy)
13. [Troubleshooting](#troubleshooting)
14. [Accessibility](#accessibility)
15. [Browser support](#browser-support)
16. [Medical disclaimer](#medical-disclaimer)

---

## Features

### Home
- Today's real device date, cycle day and current estimated phase in one hero card.
- Countdown to the next expected period, including a clear "period is late" state.
- One-tap period logging, today's journal, water quick-add and wellness shortcuts.
- Rule-based observations with a "Why am I seeing this?" explanation on every card.
- Estimated fertile window and ovulation, with a plain-language reminder that these are estimates.
- Recent symptoms from your journal, and a reminders summary.

### Calendar
- True local-date month grid (Sunday-first, 42 cells, correct for every month, leap years and time zones).
- Recorded period days, predicted period days, estimated fertile window, estimated ovulation,
  spotting, "later than expected" markers and today.
- Legend for every colour, plus an optional written label under each marked day.
- Tap any day for details and actions: start a period, add spotting, edit, open journal.
- Full keyboard support: arrow keys move by day/week, Home/End jump to the start/end of the month.
- Recent cycle history with edit and delete.

### Cycle
- Plain-language explanations of the menstrual, follicular, ovulation and luteal phases.
- Average, shortest and longest cycle, average bleeding duration and prediction confidence.
- Phase-by-phase estimated date ranges for the current cycle.
- Complete cycle history with corrections.
- A "Learn about your cycle" section: PMS, cycle variation, common symptoms, late periods,
  pregnancy test information, and warning signs that need medical care.

### Journal
- Daily mood (five hand-drawn faces), symptoms, pain intensity (0–10) and pain location.
- Flow, discharge observations, acne, headache, bloating, breast tenderness, energy level.
- Private notes stored only on the device.
- Every past entry is editable and deletable.

### Wellness (deliberately secondary to cycle tracking)
- Water tracker with quick-add buttons, adjustable daily goal, progress bar and 7-day history.
- Sleep duration and quality with a weekly view.
- Exercise log with totals.
- Medication schedule (multiple daily times) and per-dose taken/not-taken logs.
- Daily habits with streaks, a self-care checklist and a mood check-in.
- Habits and self-care items can be added, renamed or removed.

### Insights
- Averages, shortest/longest cycles and total records — computed only from real logs, never invented.
- Native SVG charts (no CDN, no chart library): cycle length, bleeding duration, mood trend,
  and symptom frequency.
- Monthly and yearly summaries with navigation, including water, sleep, movement and medication.
- Prediction confidence with a written explanation of how it was calculated.

### Reminders
- Period, journal, hydration, medication and custom reminders.
- Quiet hours respected (including windows that cross midnight).
- On-device notifications when permission is granted; in-app notices otherwise.
- Honest about limits: browsers cannot wake a closed web app, and Luna says so in the UI.

### Privacy & settings
- No account, no sign-in, no analytics, no trackers, no remote transmission.
- Records in IndexedDB; only small preferences in `localStorage`.
- Optional 4–8 digit PIN lock with automatic lock timeout.
- JSON export/import with validation and merge-or-replace restore.
- Delete individual records or all personal data.
- First-time setup wizard, cycle configuration, theme (light/dark/system), a "girly serif"
  text style with its typeface bundled for offline use, four text sizes, reduced motion,
  high-contrast labels, larger tap targets.

---

## Project structure

```
luna/
├── index.html              # Single-page app shell, icon sprite, all view markup
├── manifest.json           # PWA manifest (installability, icons, shortcuts)
├── .nojekyll               # tells GitHub Pages to serve files untouched
├── service-worker.js       # Offline precache + runtime caching
├── css/
│   └── style.css           # Design system: tokens, components, dark mode, a11y
├── js/
│   ├── database.js         # IndexedDB, preferences, PIN hashing, backup/restore
│   ├── cycle.js            # Local-date utilities, cycle model, rule engine, education
│   ├── calendar.js         # Month calendar, day panel, period modal, Cycle view
│   ├── journal.js          # Daily journal form, mood faces, editable history
│   ├── wellness.js         # Water, sleep, movement, medication, habits, self-care
│   ├── insights.js         # Statistics, SVG charts, monthly/yearly summaries
│   ├── reminders.js        # Reminder scheduling while open, notifications, custom reminders
│   ├── settings.js         # Settings screens, PIN flow, backup UI, setup wizard
│   └── app.js              # Boot, routing, home screen, modals, toasts, lock, day change
└── assets/
    ├── logo.svg            # Crescent moon mark
    ├── favicon.svg
    ├── icon-192.png        # PWA icons
    ├── icon-512.png
    ├── icon-maskable-512.png
    ├── empty-*.svg         # Empty-state illustrations
    └── fonts/              # Playfair Display + Caveat (SIL OFL), bundled — no CDN
        ├── playfair-display.woff2
        ├── playfair-display-italic.woff2
        ├── caveat.woff2
        └── OFL.txt         # Font licence
```

There is **no build step, no package manager, no framework and no external dependency**.
Every file is served exactly as written. Nothing loads from a CDN — including the two
typefaces, which are bundled in `assets/fonts/` under the SIL Open Font License.

---

## Run it locally

Because Luna uses a service worker and IndexedDB, open it over `http://localhost` rather than
by double-clicking the HTML file (`file://` disables the service worker and secure-context APIs).

Any static server works. For example:

```bash
# Python 3 (built in on macOS/Linux)
cd luna
python3 -m http.server 8080
# then open http://localhost:8080
```

```bash
# or Node.js, if you prefer
npx serve .
```

Offline installation and PIN hashing need `localhost` or HTTPS. On `file://` everything else
still works, but the app cannot install or cache itself.

---

## Deploy to GitHub Pages

No SDK, CLI, server, database or API key is required — only a GitHub repository.

### Option A — project site (`https://<username>.github.io/<repo>/`)

1. Create a new repository on GitHub (public, or private with Pages enabled on a paid plan).
2. Upload **the contents of this folder** so that `index.html` sits at the repository root:
   ```
   your-repo/
   ├── index.html
   ├── manifest.json
   ├── service-worker.js
   ├── css/…
   ├── js/…
   └── assets/…
   ```
   Do **not** upload the `luna/` folder as a nested directory unless you want the app at
   `/your-repo/luna/` — Pages serves whatever is at the root.
3. Commit and push:
   ```bash
   git init
   git add .
   git commit -m "Add Luna period tracker"
   git branch -M main
   git remote add origin https://github.com/<username>/<repo>.git
   git push -u origin main
   ```
4. In the repository, open **Settings → Pages**.
5. Under **Build and deployment**, set **Source** to **Deploy from a branch**,
   **Branch** to **main** and **Folder** to **/ (root)**. Save.
6. Wait for the green check (usually 30–90 seconds). Your app is live at
   `https://<username>.github.io/<repo>/`.
7. Open that URL on your phone. Because it is HTTPS, the service worker registers and the
   install prompt becomes available.

### Option B — user site (`https://<username>.github.io/`)

Create a repository named `<username>.github.io` and upload the files to its root.
The app is then served at `https://<username>.github.io/`.

### Important Pages notes

- **Relative paths only.** Every link in the project is relative (`./index.html`,
  `./js/app.js`, `start_url: "./index.html"`, `scope: "./"`), so it works at the domain root
  *and* under a sub-path. Keep the files together and do not rename folders.
- **No Jekyll processing needed.** If you want to guarantee GitHub never transforms files, add
  an empty `.nojekyll` file at the repository root.
- **HTTPS is required** for service workers, the install prompt, and PIN hashing with
  `crypto.subtle`. GitHub Pages provides HTTPS automatically (enable **Enforce HTTPS** in
  Settings → Pages if offered).
- **Custom domain** works too; the app needs no configuration change.
- **Updating:** push new files to the same branch. Return to the app and reload twice to pick up
  the new service worker (see [Updating a deployed copy](#updating-a-deployed-copy)).

---

## Install on Android

1. Open your deployed Luna URL in **Chrome** (or another Chromium browser).
2. Tap the **⋮** menu.
3. Tap **Add to Home screen** / **Install app** (wording varies by version).
4. Confirm. Luna opens in its own window with the moon icon, no browser bars.

Install through the browser's own menu — Luna does not need an in-app install button, and
**Settings → About Luna** simply reports the version, storage use and offline-cache state.

**After installing**

- Launch it once while online so the service worker finishes caching all assets.
- Open it again in airplane mode to confirm it works fully offline.
- Optionally allow notifications (Settings → Reminders → Enable notifications). Android shows
  Luna notifications through the service worker; they are only generated while Luna is open.
- Add it to your home screen and, if your launcher supports it, to a privacy folder — the app
  icon reveals that a period tracker is installed.

**Samsung Internet / Firefox for Android** also support installation; the menu item may be
called *Add page to* → *Home screen*.

---

## Package it as an APK (optional)

A browser install is enough — the home-screen shortcut *is* the app, and it already works
offline. If you want a real `.apk` to sideload or share, wrap the **hosted** PWA. The APK is only
a shell around your Pages URL, so the same rules apply: **the first launch needs a network
connection**, every launch after that works fully offline from the service-worker cache.

### Option 1 — Trusted Web Activity (recommended)

1. Deploy Luna to GitHub Pages first (see above) and open it once on the phone to confirm it works.
2. Go to **[pwabuilder.com](https://www.pwabuilder.com)**, paste your Luna URL, let it analyse the
   manifest and service worker, then choose **Package for stores → Android**.
3. Pick **Trusted Web Activity**, set the package ID (for example `io.github.yourname.luna`) and
   download the zip. It contains the APK/AAB, a signing key and `assetlinks.json`.
4. Publish the Digital Asset Links file so Android hides the browser bar. It must live at
   `https://<username>.github.io/.well-known/assetlinks.json` — that means a **separate repository**
   at the domain root (a project site under `/<repo>/` cannot own `/.well-known/`).
   Commit Luna's `.nojekyll` there too: GitHub Pages runs Jekyll by default, and Jekyll refuses to
   publish folders whose names start with a dot.
5. Install the APK, open it once online, then test in airplane mode.

### Option 2 — WebView wrapper with a bundled copy

PWABuilder's WebView package (and similar wrappers such as Median/GoNative) copies Luna's files
*inside* the APK, so it can start with no network at all. Trade-offs: it is not verified against
your site's origin, it has no address-bar hiding, service-worker updates are not used (you rebuild
the APK to ship changes), and notification behaviour depends on the wrapper.

### What still works, and what to watch

| | Trusted Web Activity | WebView wrapper |
| --- | --- | --- |
| First launch with no network | ❌ needs one online load | ✅ bundled assets |
| After the first load, offline | ✅ full | ✅ full |
| IndexedDB records | ✅ stored under the Pages origin in Chrome | ✅ stored inside the app |
| Service-worker updates | ✅ automatic | ❌ ship a new APK |
| Notifications while open | ✅ | ⚠️ wrapper-dependent |
| Install from the browser menu | ✅ still available | ❌ APK only |

- **Records live with the origin, not the APK.** In a TWA they sit in Chrome's storage for
  `https://<username>.github.io`. Clearing Chrome's site data, uninstalling Chrome, or moving the
  app to another domain means a fresh, empty database — **export a JSON backup first** (Settings →
  Your data → Export JSON backup).
- **Never delete the hosted site.** The service worker needs the URL to stay reachable for future
  updates and for anyone installing fresh; the cached copy alone will not survive a cache wipe.
- If you change the URL, the host, or `http`→`https`, that is a different origin with empty data.
- Keep `.nojekyll` in the repo whatever you wrap — it keeps asset paths and `.well-known/` intact.

## Test offline mode

**Method 1 — DevTools (desktop Chrome/Edge)**

1. Serve the app over `http://localhost:8080` (or use your HTTPS Pages URL) and load it once.
2. Open **DevTools → Application → Service Workers** and confirm `service-worker.js` is
   **activated and running**.
3. Under **Cache Storage** you should see `luna-v1` containing `index.html`, the CSS, all nine
   JS files, the manifest and the assets.
4. Switch **Network → Offline**, then reload. Luna should boot normally, show your data, and let
   you log a period, journal entry and water.
5. Switch back to online. No data is affected — it was local the whole time.

**Method 2 — real phone**

1. Install the app and open it once online.
2. Turn on airplane mode (or disable Wi-Fi and mobile data).
3. Open Luna from the home-screen icon. Everything should work: navigation, logging, editing,
   charts, settings, export.

**Method 3 — hard offline check**

- In Chrome DevTools, tick **Update on reload** off and use *Clear site data* to start clean, then
  repeat: load once online → go offline → reload. This proves the precache list is complete.

If the app is blank offline, the cache is incomplete — see
[Troubleshooting](#troubleshooting).

---

## Backup and restore

Your data is only on your device, so a backup is your safety net (new phone, cleared browser
data, reinstall).

### Export

1. **Settings → Your data → Export JSON backup**.
2. A file named `luna-backup-YYYY-MM-DD.json` downloads. It contains all periods, journal
   entries, wellness days, medications, dose logs and your preferences (your PIN is **not**
   included — it is stripped from exports).
3. Store it somewhere you trust (an encrypted folder, a password manager attachment, your own
   drive). Luna never uploads it anywhere.

### Import

1. **Settings → Your data → Import from backup**.
2. Choose the `.json` file.
3. Luna validates the file (format marker, version, every record's dates and values) and shows a
   summary of what it found, including how many records had to be skipped.
4. Choose:
   - **Merge with current data** — adds the backup's records; records with the same date/id are
     replaced by the backup's version.
   - **Replace everything** — deletes current records first, then restores the backup (a second
     confirmation is required).
5. A success message confirms the restore and predictions recalculate immediately.

### Delete

- **Individual records:** delete a period from Calendar or Cycle history, a journal entry from
  the Journal list, an activity from Wellness, a medication from Wellness, or a custom reminder
  from Settings.
- **Everything:** **Settings → Your data → Delete all personal data**, type `DELETE` to confirm.
  This clears the IndexedDB stores, resets preferences and offers the setup wizard again.

---

## Privacy and data

| Question | Answer |
| --- | --- |
| Is there an account? | No. There is no sign-in, no email, no profile. |
| Where is my data stored? | In your browser's IndexedDB on this device (database `luna-db`). Small preferences (theme, goals, toggles, PIN hash) live in `localStorage` under `luna.prefs.v1`. |
| Does Luna send anything anywhere? | No. There are no analytics, no crash reporting, no fonts, no CDNs and no `fetch()` calls to any remote host. You can verify in DevTools → Network: after the initial load it is silent. |
| What about the PIN? | A 4–8 digit PIN is stored as a salted SHA-256 hash (with a fallback hash on non-secure contexts). It is a **privacy screen**, not disk encryption — someone with full access to your unlocked device's developer tools could still read the database. |
| Does the service worker upload my records? | No. It only caches Luna's own static files from the same origin. |
| What happens if I clear browser data? | Your records are deleted. Export a backup first. "Clear cookies and site data" for the Luna domain removes IndexedDB and preferences. |
| Are backups encrypted? | No — the JSON file is readable by anyone who opens it. Store it somewhere private. |

---

## How predictions work

Luna is **deterministic**. There is no AI, no model, no cloud service — just arithmetic on your
own records, and every message states the rule behind it.

1. **Cycle length** = days from one period's first day to the day before the next period's first day.
   Luna averages your last six recorded cycles (rounded). If you have no completed cycles yet, it
   uses the cycle length you configured.
2. **Expected next period** = last recorded period start + average cycle length.
3. **Ovulation estimate** = expected next period − your luteal phase length (default 14 days).
4. **Fertile window estimate** = ovulation − 5 days through ovulation + 1 day.
5. **Phases** are labelled from the cycle day: menstrual (bleeding days), follicular, a three-day
   ovulation estimate, then luteal. Days beyond the expected cycle length stay in the luteal phase
   and are flagged as "later than expected" — unlogged expected periods are never treated as if a
   new cycle had already begun.
6. **Confidence** combines how many completed cycles are recorded with how much your recent cycle
   lengths vary. Irregular cycles lower confidence, and Luna says so instead of pretending
   to be precise.
7. **Gaps under 15 or over 90 days** are excluded from averages as likely missing or unusual records.
8. **Missing logs are missing information, not a medical event.** If you stop logging, Luna shows
   "No period logged recently" rather than inferring anything about your body.

**Never use these estimates as contraception**, and do not use them to decide when to take a
pregnancy test. A calendar cannot confirm pregnancy.

---

## Reminders and their limits

Luna can send period, journal, hydration, medication and custom reminders **while the app is open
in a tab**. It schedules nothing in the background:

- Web apps cannot wake a closed browser. There is no push server in Luna, and adding one would
  break the no-cloud privacy promise.
- Notifications require your permission. If you deny it, reminders appear as in-app messages
  instead, and Settings shows the current permission state.
- Quiet hours are respected for all reminder types, including windows that cross midnight.
- Each reminder fires at most once per day (hydration once per two-hour slot).
- For time-critical medication, also set your phone's own alarm. Luna says this in the app.

---

## Updating a deployed copy

**Yes — pushing to the repo is enough. You do not need to do anything else.**

GitHub Pages rebuilds in roughly 30–90 seconds after a push, and Luna is built to pick the change
up on its own:

1. **The page shell is always fresh.** Navigation requests go to the network first (bypassing the
   browser's HTTP cache), so `index.html` is current whenever you have a connection.
2. **Everything else refreshes in the background.** CSS, JS, fonts and icons are served from cache
   instantly and re-fetched at the same time (stale-while-revalidate), so a change to
   `js/app.js` lands on the **next launch** — at most one extra open.
3. **New service-worker versions apply by themselves.** When `service-worker.js` changes, the
   browser installs it, `skipWaiting` + `clients.claim` take over, and the page reloads once so
   you are immediately on the new version (the very first install never reloads).
4. **It also checks while running.** Luna re-checks for a new deployment when it regains focus and
   at most once an hour, so a long-lived installed app does not sit on an old build.

### Forcing an instant update for everyone

If you want every installed copy to refresh in one step — useful after a data-model change — touch
`service-worker.js` and bump the cache name:

```js
const CACHE_VERSION = 'luna-v1';   // → 'luna-v2'
```

That changes the worker's bytes, so every client installs the new worker, re-downloads all 26
precached files into the new cache, deletes the old cache on activation, and reloads once.

### What users see

Nothing disruptive: the app opens at the same speed offline or online, and the single reload
happens in the background. Their records are untouched — a code update never clears IndexedDB.

If you ever see stale content anyway, see the troubleshooting entry below.

---

## Troubleshooting

**Blank page after deploying to GitHub Pages**
- Confirm `index.html` is at the repository root, not inside a subfolder.
- Check **Settings → Pages** shows the deployment as successful, and visit the URL it gives you.
- Open DevTools → Console. A 404 on `/js/app.js` means the folders were renamed or nested.
- Add an empty `.nojekyll` file at the root and re-deploy.

**The install prompt never appears**
- The site must be HTTPS (or `localhost`). GitHub Pages is HTTPS automatically.
- It only appears once per session and only after the manifest and service worker are detected.
- On Android, use the Chrome ⋮ menu → *Add to Home screen* regardless of the prompt.

**Data disappeared**
- Records live per-origin **and per-browser profile**. Opening the app from a different URL
  (`http://` vs `https://`, with/without `www`), in a different browser, in incognito, or after
  clearing site data means a different (empty) database.
- Restore from your JSON backup (Settings → Import).
- Private/incognito windows may block IndexedDB entirely; Luna shows an error toast if so.

**A full-screen message: "Luna can't open its local storage"**
- Luna cannot start without IndexedDB, so it shows this instead of a spinner that never ends.
- Causes: private/incognito mode, "block all site data", *Prevent cross-site tracking* with
  aggressive settings, a storage quota that is completely full, or the app running inside a
  restricted embedded frame (a preview pane rather than a real tab).
- Fix: allow site data for the Luna origin, free some space, and open Luna in a normal browser
  tab. **Nothing is deleted** — your records return as soon as storage is readable again.

**"Luna could not save preferences" in the console**
- Storage may be disabled (private mode, strict tracking protection, "block all cookies").
- Allow site data for the Luna origin and reload.

**PIN forgotten**
- The PIN is not recoverable by design. Clearing site data for Luna removes the PIN *and* the
  records. Export backups regularly. (A backup's PIN is never included, so restoring a backup
  never re-locks you.)

**Reminders do not fire**
- Notifications must be allowed for the site (Settings → Reminders shows the state).
- Luna must be open; the browser cannot wake a closed web app.
- Check quiet hours and the daily reminder time.
- Android may suppress notifications if battery saver is aggressive; open Luna and the reminder
  appears in-app regardless.

**A new day's date does not appear**
- Luna re-checks the date every 30 seconds and whenever the app becomes visible again. If it still
  looks stale, pull the app to the foreground or reload. Check the device's own date/time.

**Import fails**
- Luna only accepts its own JSON format. The file must contain the `"format": "luna-backup"` marker.
- Newer backup versions than the app supports are refused with an explanatory message — update the
  app first.
- Corrupted individual records are skipped and counted in the confirmation dialog; you can still
  import the valid ones.

**Stale content after an update**
- It should refresh by itself on the next launch; open the app twice if the first launch still
  shows the old build (assets refresh in the background during that first load).
- On a desktop, hard-reload once (**Ctrl/Cmd + Shift + R**) or in DevTools → Application →
  Service Workers choose *Unregister*, then reload. Neither deletes your records.
- To force it for every installed copy at once, bump `CACHE_VERSION` in `service-worker.js` and
  redeploy.

**Charts look odd on a very narrow screen**
- Charts are responsive SVG scaled to the card width; rotate to portrait or use a larger text size
  in Settings → Appearance.

---

## Accessibility

- Semantic landmarks, one `<h1>` per view, skip-to-content link.
- Every control is a real `<button>`, `<input>`, `<select>` or `<textarea>` with a visible label or
  an accessible name; no div-buttons.
- Dialogs trap focus, close on `Escape` and restore focus to the trigger.
- The calendar is a labelled group with roving tabindex: arrow keys move day/week, Home/End jump,
  and each day announces its date and status.
- Colour is never the only signal: days also carry written badges (optional), a legend, dots for
  journal entries and a "later than expected" marker; phase names are written out.
- WCAG 2.1 AA contrast is met in both light and dark themes (verified with axe-core).
- Text size (4 steps), reduced motion, high-contrast labels and larger tap targets are in Settings.
- `prefers-reduced-motion` and `prefers-color-scheme` are respected automatically.

---

## Browser support

| Browser | Tracking & offline | Install | Notes |
| --- | --- | --- | --- |
| Chrome / Edge (Android, desktop) | ✅ | ✅ | Best experience; service-worker notifications |
| Samsung Internet | ✅ | ✅ | Add to Home screen |
| Firefox (desktop/Android) | ✅ | ⚠️ | Offline works; no install prompt on Android |
| Safari (iOS 16.4+) | ✅ | ⚠️ | Add to Home Screen; notification support varies by iOS version |
| Older browsers without IndexedDB | ❌ | ❌ | Luna shows a clear error instead of silently failing |

---

## Medical disclaimer

Luna is an educational cycle-tracking tool, not a medical device and not a substitute for
professional care. It cannot diagnose pregnancy, illness or any condition. Estimates of phases,
fertile days and ovulation come from your own logged dates and are frequently wrong for irregular
cycles. **Do not use Luna as contraception.**

Seek medical advice if you experience very heavy bleeding (for example soaking through protection
every hour for several hours), severe pain, fever with pelvic pain, unusual discharge, fainting,
bleeding between periods or after sex, or if your periods stop for three months or more.

---

*Luna v1.0.0 — created by **Sid Anajao**. Built to keep your data yours.*
