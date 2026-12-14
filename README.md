# Pacer

**Your life. Your goals. Your pace.**

Pacer is a personal, offline-first Progressive Web App for goals, recurring commitments, reflections and progress. All data stays on your device. No accounts, no server, no tracking, $0 to run.

---

## 1. Deploy it (one time, about 10 minutes)

You need a free GitHub account. Nothing else is paid.

1. On GitHub, create a new repository named **`pacer`**. Private is fine.
2. Upload this folder's contents to it (GitHub web: **Add file → Upload files**, drag in everything **except** `node_modules`, `dist` and `dist-preview`). Commit to the `main` branch.
   - The hidden `.github` folder must be included. If your file browser hides it, use GitHub Desktop or the command line:
     ```bash
     git init && git add . && git commit -m "Pacer 1.0"
     git branch -M main
     git remote add origin https://github.com/<your-username>/pacer.git
     git push -u origin main
     ```
3. In the repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
4. Open the **Actions** tab. The "Deploy to GitHub Pages" workflow runs automatically (about 2 minutes). Re-run it once if it started before step 3.
5. Your app is live at `https://<your-username>.github.io/pacer/`.

> GitHub Pages on a **private** repository needs a paid GitHub plan. On the free plan, make the repository public. That is safe: the repository only holds app code, never your data.

If you name the repository something other than `pacer`, nothing changes: the workflow uses the repository name as the path automatically.

## 2. Install on iPhone

1. Open the URL in **Safari**.
2. Tap **Share** → **Add to Home Screen** → **Add**.
3. Launch Pacer from the icon. It opens full screen like a native app.
4. Open it once while online so it caches itself. After that it works fully offline.

Android (Chrome): open the URL, tap **⋮ → Install app**.

## 3. Updating the app

Push changes to `main`. The workflow rebuilds and redeploys. Next time you open Pacer online, a banner says a new version is ready; tap **Update now**. Your data is untouched by updates.

## 4. Protect your data

Your data lives in the browser's IndexedDB on that one device.

- **Back up regularly:** Settings → Your data → **Export full backup**. On iPhone this opens the share sheet: choose **Save to Files** → iCloud Drive.
- Pacer reminds you to back up (every 14 days by default; adjustable).
- **Restore:** Settings → **Import or restore backup**. Choose *Replace* (exact restore) or *Merge* (adds what's missing, never duplicates).
- Data can be lost if you clear Safari website data, delete the Home Screen app, lose the device, or the browser evicts storage. Installing to the Home Screen and tapping **Protect** in Settings reduces eviction risk.
- There is no sync between devices. To move to a new phone: export on the old one, import on the new one.

---

## Technical documentation

### Stack

| Part | Choice |
|---|---|
| UI | React 18 + TypeScript, Tailwind CSS |
| Build | Vite 6 |
| Database | IndexedDB via Dexie 4 |
| Offline / install | vite-plugin-pwa (Workbox service worker + manifest) |
| Charts | Recharts |
| Icons | Lucide |
| Tests | Vitest + fake-indexeddb |

### Commands

```bash
npm install          # once
npm run dev          # local dev server at http://localhost:5173/pacer/
npm test             # logic tests (recurrence, history, stats, backup)
npm run build        # production PWA into dist/
npm run build:preview  # single self-contained HTML file into dist-preview/ (no service worker)
npm run icons        # regenerate app icons (needs Python + Pillow)
```

Add `?demo` to the URL on an empty install to load sample data (for previews).

### Project layout

```
src/
  db/
    types.ts        data model
    db.ts           Dexie schema + versioning
    actions.ts      every write: goals, occurrences, reconciliation, reflections, settings
    backup.ts       export / validated import / text export
    demo.ts         sample data (only with ?demo)
  lib/
    dates.ts        local date keys (YYYY-MM-DD), periods
    recurrence.ts   pure recurrence rules
    stats.ts        rates, pace, streaks, trends, keywords (all local, rule-based)
    reminders.ts    in-app / notification reminders without a server
    reflectionPrompts.ts  reflection types and guiding questions
  components/       sheets, goal row, editors, shared UI
  screens/          Today, Goals, Reflections, Insights, History, Settings
tests/logic.test.ts
```

### Data model

| Table | Purpose |
|---|---|
| `categories` | name, color, icon, order. Removed categories are archived so history keeps them. |
| `goals` | one-time, recurring (with a `recurrence` rule) or backlog items |
| `occurrences` | one record per goal per scheduled day: status `planned` / `done` / `skipped`, plus a **snapshot** of title, category and priority |
| `reflections` | type, free text, prompt answers, tags, category, optional goal link, bookmark, date |
| `settings` | one `app` record with preferences, plus a `timer` record while a focus session runs |
| `sessions` | (v2) one record per finished focus session: goal, day, start, end, focused seconds |

Goals and their daily records also carry `plannedMinutes`, and daily records carry `minutesSpent` and the status `partial`.

Key rules:

- **Recurring goals are reconciled, not scheduled in the background.** On open, on return to foreground and at midnight, `reconcileAll()` creates any missing occurrences from where each goal left off through today (`goal.syncedThrough`). Days you didn't open the app are still recorded (as missed).
- **No duplicates:** occurrences are keyed by `[goalId + scheduledDate]`. A rescheduled occurrence keeps its original `scheduledDate` and moves its `date`, so reconciliation never recreates it.
- **History is protected:** editing a goal only updates occurrences dated today or later; deleting a recurring goal archives it and keeps past records. Every occurrence carries its own snapshot, so History and Insights stay accurate.
- **Skipped goals don't count against you.** Rates are `done / (done + not done)`.
- **Unfinished one-time goals never roll over automatically.** Today shows them for 14 days with Today / Backlog / Skip.

### Pace rules (transparent by design)

- **Period pace** (Insights): completion rate vs your target (default 80%). Ahead ≥ target+10, On ≥ target−5, Slightly behind ≥ target−20, otherwise Behind.
- **Today's pace:** share of goals done vs share of your day elapsed (default 07:00–22:00). Ahead if 15+ points ahead, On within −10, Slightly behind within −30.
- **Streak:** consecutive days at or above target. Days with nothing planned don't break it.
- **Partially done** counts as minutes spent ÷ minutes planned (max 1). With no planned time it counts as half.

### Focus timer

The running timer is stored as timestamps (`startedAt`, `runningSince`, `accumulatedMs`), not as a ticking counter. Closing the app or locking the phone doesn't stop or lose it: elapsed time is recalculated on open. Ending a session saves it to `sessions` and adds its minutes to that day's goal. Starting a timer on another goal ends the current one first.

### iPhone layout

iOS 26 can report a shorter viewport than the screen in installed web apps, which pushes `position: fixed` bars up and leaves a gap. Pacer sizes itself to the real screen (`--app-h`, set in `main.tsx`) and keeps the tab bar in normal layout flow instead of fixing it to the viewport.

### Schema migrations

`SCHEMA_VERSION` in `db.ts` is written into every backup. To change the schema, **add** a new block and never edit an old one:

```ts
this.version(2).stores({ /* changed tables only */ }).upgrade(async (tx) => { /* transform data */ });
```

Then bump `SCHEMA_VERSION`. Dexie upgrades existing installs in place. Backups from newer versions are rejected by older apps with a clear message.

### Future AI (not included)

All writes flow through `db/actions.ts` and all analysis through `lib/stats.ts`. An optional AI layer (summaries, semantic search) can be added as a separate module that reads from Dexie and is switched on in Settings with the user's own API key. Nothing in the core depends on it.

### Known PWA limitations

- iOS can't reliably wake a web app on a schedule without a push server, so reminders show when the app is opened or brought back after the set time.
- Storage is browser-managed; keep backups.
- No cross-device sync.
