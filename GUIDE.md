# XR Lab Calendar Busy Sync: Setup Guide

**Goal:** when anyone in the lab uses Google Calendar's **Find a time** (or "Schedule time" in the event editor), it should see everyone's *real* availability, even if people keep their schedules in Apple Calendar or in secondary Google calendars.

**How:** a small Google Apps Script runs in *your own* Google account and copies your busy time onto your **primary** Google calendar as "Busy" blocks. **You choose** how much detail labmates see (section 3) and whether all-day events count as busy.

```
 Apple/iCloud calendar ──(public link)──┐
                                        ├──►  Google PRIMARY calendar  ──►  "Find a time"
 Other Google calendars (same acct) ────┘      (gray "Busy" blocks)
```

Time to set up: about 15 minutes.

---

## 0. Which path is yours?

| You… | Do these sections |
|---|---|
| Use **Apple Calendar (iCloud)** for your schedule | 1 → 2 → 3 → **5 (Path A)** → 8 |
| Use **several Google calendars** in one account (e.g. "Lab", "Classes", "Personal") | 1 → 2 → 3 → **6 (Path B)** → 8 |
| Have everything on your **primary** Google calendar and want to move it to its own calendar | 1 → 2 → 3 → **7 (Path C)** → **6 (Path B)** → 8 |
| Use **both** Apple and Google secondary calendars | 1 → 2 → 3 → 5 → 6 → 8 |
| Use **only your Google primary** and nothing else | Nothing to sync. Just do section 1. |

> **Simplest alternative for Apple users (no script):** add your Google account to iPhone *Settings → Calendar → Accounts* (or Mac *System Settings → Internet Accounts*) and set it as the **Default Calendar** so new events land on Google primary. This only helps *new* events. Existing iCloud events still need Path A.

---

## 1. Prerequisite: let labmates see your free/busy

"Find a time" can only use what the other person lets you see.

- **Same Google Workspace domain (e.g. UCSD):** free/busy is normally visible by default.
- **Personal Gmail or people outside your domain:** Google Calendar → ⚙ *Settings* → your **primary** calendar → **Access permissions for events** → *Share with specific people or groups* → add labmates with **"See only free/busy (hide details)"**. (Pick a higher level only if you want to disclose details; see section 3.)

If your institution restricts Apps Script ("Your administrator has disabled…"), ask IT to allow it.

---

## 2. Install the script (once per person)

1. Go to **<https://script.google.com>** signed in to the Google account whose **primary** calendar the lab uses.
2. **New project**; rename it "XR Lab Calendar Busy Sync".
3. Delete everything in `Code.gs`, then paste the full contents of this repo's [`Code.gs`](Code.gs).
4. **Add the manifest** (enables the Calendar service):
   - ⚙ **Project Settings** → tick **"Show 'appsscript.json' manifest file in editor"**.
   - Back in the **Editor**, open `appsscript.json`, replace its contents with this repo's [`appsscript.json`](appsscript.json), and set `"timeZone"` to yours.
   - *Fallback:* **Services +** → **Google Calendar API** → **v3** → identifier **Calendar** → **Add**.
5. 💾 **Save**.

### First run and the permission prompt

1. Function dropdown → **`listMyCalendars`** → **Run**.
2. **Review permissions** → choose your account.
3. "Google hasn't verified this app" is expected (it's your own script). **Advanced → Go to XR Lab Calendar Busy Sync (unsafe) → Allow**.
4. Open **Execution log**: it lists all your calendars with exact names and IDs.

The script needs *manage your calendars* (to create blocks) and *connect to an external service* (to download your iCloud link). It sends nothing elsewhere.

---

## 3. Choose your privacy settings

Edit these in the `CONFIG` block at the top of `Code.gs`. **Only edit inside `CONFIG`.**

### 3.1 How much detail do labmates see?

```js
DISCLOSE: 'none',      // 'none' | 'titles' | 'full'
```

| Value | What labmates can see on your blocks |
|---|---|
| `'none'` (default) | Just **"Busy"**. Blocks are marked Private. |
| `'titles'` | The real event **title**. |
| `'full'` | **Title + location + description.** |

Details are only visible to people your calendar sharing allows to see details (section 1). Free/busy-only sharing hides them regardless of this setting.

**Different choice per calendar:** for example, share titles from your lab calendar, but keep personal stuff anonymous:

```js
DISCLOSE: 'none',
DISCLOSE_BY_CALENDAR: { 'Lab Work': 'titles', 'Personal': 'none' },
```

(`DISCLOSE_BY_CALENDAR` applies to Google calendars. Apple/iCloud events use `DISCLOSE`.)

### 3.2 Do all-day events count as busy?

```js
ALL_DAY_COUNTS_AS_BUSY: false,   // true = all-day events block your time
```

- `false` (default): all-day items such as birthdays or "Conference" notes are ignored.
- `true`: they block the whole day. Use this if you put real commitments (travel, "Out of town", deadlines you're unavailable for) as all-day events.

### 3.3 Other options

| Setting | Default | Meaning |
|---|---|---|
| `BLOCK_TITLE` | `'Busy'` | Title used when details aren't disclosed |
| `SKIP_FREE_EVENTS` | `true` | Ignore events you marked **Free** |
| `COLOR_ID` | `'8'` | Graphite. `''` for default color |
| `DAYS_BACK` / `DAYS_AHEAD` | `1` / `90` | Sync window |
| `TRIGGER_MINUTES` | `15` | Timer interval (1, 5, 10, 15 or 30) |

---

## 4. What the script will and won't touch

It only creates, updates and deletes blocks that **it** created (tagged with a hidden marker). Your real events are never modified, except by `migratePrimaryEvents` (Path C), which you run yourself and which starts in dry-run mode.

---

## 5. Path A: Apple Calendar → Google primary

Apple doesn't let Google read your calendar directly, so you publish a **read-only link** to your iCloud calendar and the script reads it on a timer.

### 5.1 Put events in an *iCloud* calendar

Only **iCloud** calendars can be shared by link. Calendars under **On My Mac**, **Exchange/Outlook** or **Google** can't be published. Move those events into an iCloud calendar, or skip them. (Google calendars on Apple are already in Google, so use Path B.)

### 5.2 Publish the calendar (wording varies by OS version)

- **Mac:** right-click the iCloud calendar in the sidebar → **Share Calendar…** → tick **Public Calendar** → copy the link.
- **iPhone/iPad:** Calendar → **Calendars** → ⓘ next to it → **Public Calendar** on → **Share Link** → **Copy**.
- **iCloud.com:** Calendar → the share icon next to the calendar → **Public Calendar** → **Copy Link**.

The link looks like `webcal://p12-caldav.icloud.com/published/2/AbCd…`. Paste it as-is.

> ### ⚠️ Privacy
> A public iCloud link is **unlisted, not password-protected**. Anyone with the link can read *full event details*, regardless of your `DISCLOSE` setting. So:
> - Publish a dedicated calendar (e.g. "Busy-for-Lab") with only what should block your lab availability.
> - Never post the link anywhere (including this repo, Slack, or an issue). Treat it like a password.
> - Revoke: switch **Public Calendar** off. The old link dies immediately.

### 5.3 Configure and test

```js
APPLE_ICS_URLS: ['webcal://p12-caldav.icloud.com/published/2/AbCd...'],
```

Run **`syncAll`**. The log should say `[apple] created 23, updated 0, deleted 0, failed 0`. Check Google Calendar for gray blocks.

### What Path A handles

| Handled | Not handled / caveat |
|---|---|
| One-off events, all time zones | Declined invites can't be detected from the iCloud feed (still show Busy) |
| Repeating events, "except this date", edited single occurrences | Explicit-date repeats (`RDATE`) are ignored |
| Free events skipped; all-day per your setting | Updates take up to ~15 min (your timer) plus iCloud's own publish delay |
| Odd time-zone names fall back to your calendar's zone (with a log warning) | Events beyond `DAYS_AHEAD` appear once they come into range |

---

## 6. Path B: Other Google calendars → your primary

### 6.1 Configure

Run **`listMyCalendars`** and copy names. In `CONFIG`:

```js
GOOGLE_SOURCE_CALENDARS: ['Lab Work', 'Classes', 'Personal'],
```

You can also paste **calendar links** (the `embed` or `cid` links Google gives you) or calendar IDs/emails:

```js
GOOGLE_SOURCE_CALENDARS: [
  'https://calendar.google.com/calendar/embed?src=EXAMPLE_ID_1%40group.calendar.google.com&ctz=America%2FLos_Angeles',
  'https://calendar.google.com/calendar/embed?src=someone%40ucsd.edu&ctz=America%2FLos_Angeles',
  'EXAMPLE_ID_2@group.calendar.google.com'
],
```

The script extracts the calendar ID from each link. Or mirror *every other calendar you own*: `['AUTO']`.

> **Calendars owned by someone else** (e.g. a lab-wide or another person's calendar) must be **shared with your account**. If it is, the script adds it to your calendar list automatically. If not, you'll get a clear "not shared with you" error. Ask the owner to share it (at least "See all event details" if you want titles; "free/busy" is enough for plain Busy blocks).

Remember: the **embed** link shows what a *public* viewer sees. It doesn't prove your account has access. What matters is that your Google account can read the calendar.

### 6.2 Test

Run **`syncAll`**. The log shows per-calendar counts and the disclosure level used, then `[gcal] created …`.

### Rules applied

Skipped: events marked **Free**, **all-day** events (unless `ALL_DAY_COUNTS_AS_BUSY: true`), events **you declined**, cancelled events, working-location and birthday entries. Our own blocks are never mirrored back (no loops).

> Each real event on a secondary calendar now also has a gray block under it on primary. That's expected; change `COLOR_ID` to make blocks subtler.

---

## 7. Path C: Move existing primary events into a different calendar

**Why:** keep primary as a clean availability layer and real details in e.g. "Lab Work". Move events out, then Path B mirrors them back.

### By hand (a few events)
Open the event → ✏ edit → change the calendar dropdown → **Save**. Only for events **you organized**.

### In bulk
1. Set `CONFIG.MIGRATE.TARGET_CALENDAR` (created if missing). Keep `DRY_RUN: true`.
2. Optional filters: `TITLE_MATCH`, `TITLE_EXCLUDE` (regex), `COLOR_IDS`, `ONLY_WITHOUT_GUESTS`, `FROM_DAYS_AGO`, `TO_DAYS_AHEAD`.
3. Run **`migratePrimaryEvents`**. It only prints `[DRY RUN] would move …` and why anything is skipped.
4. When the list looks right: `DRY_RUN: false`, run again.
5. **Immediately** add the target calendar to Path B and run `syncAll`, so you don't appear free in between.

| Moved | Not moved |
|---|---|
| Events you organized/created, whole repeating series (including past occurrences) | Invitations from others (they should stay on primary) |
| | Out-of-office, focus time, working location, birthdays, Gmail events, the script's own blocks |

Guests aren't re-notified. There's no bulk undo, so **do the dry run**.

---

## 8. Turn on automatic syncing

1. Run **`installTriggers`**. It creates a timer for `syncAll` every `TRIGGER_MINUTES`.
2. Check ⏰ **Triggers** in the sidebar for one `syncAll` entry.

Changed `CONFIG`? Save. The timer always uses the latest code.

### Verify with Find a time
Create an event → **Find a time** → add a labmate → their busy slots should be shaded. Test a time you know they're busy via Apple or a secondary calendar, and have them check yours.

---

## 9. Troubleshooting

| Problem | Fix |
|---|---|
| `Calendar is not defined` / `reading 'Events'` | Calendar service not enabled. Redo step 2.4 |
| `Could not download Apple calendar #1 (HTTP 404)` | Link wrong or **Public Calendar** was toggled (new link). Copy a fresh one |
| `Calendar "…" is not shared with you` | Ask the owner to share it with your account |
| `Calendar not found: "…"` | Run `listMyCalendars` for exact names, or use the ID/link |
| Duplicate or stale blocks | Run `removeAllSyncedBlocks`, then `syncAll` |
| Blocks show but Find a time says I'm free | Visibility problem: re-check section 1 |
| "Exceeded maximum execution time" / "too many times" | First big sync hit the daily write quota. Lower `DAYS_AHEAD` (e.g. 30), rerun; quotas reset daily |
| Timer failure emails | Sidebar **Executions** shows the error (usually a dead iCloud link or renamed calendar) |
| I edited a gray block and it reverted | Intentional; edit the source event |
| I deleted a gray block | It returns next run |

---

## 10. Uninstall

1. Run **`removeTriggers`**.
2. Run **`removeAllSyncedBlocks`**.
3. Apple users: switch **Public Calendar** off.
4. Delete the Apps Script project if you like.

---

## 11. FAQ

**Can the script change my real events?** Only `migratePrimaryEvents`, which you run yourself (dry-run first). Everything else touches only its own tagged blocks.

**Do labmates need to install it?** Only people who want their own calendars mirrored. Each installs their own copy; nothing is shared between installs.

**Will anyone get notifications?** No: blocks have no guests or reminders.

**Why not subscribe to the iCloud link in Google Calendar?** Subscribed calendars are separate, read-only, slow to refresh (often 12 to 24 h), and not a dependable input for Find a time.

**Is it safe to commit my config to the repo?** No. Keep your personal `CONFIG` (iCloud links, private calendar IDs) in *your own* Apps Script project. Never push it here.

---

### Lab admin rollout checklist

- [ ] Everyone's free/busy sharing set up (section 1).
- [ ] Each person does section 2 and their path (about 15 min); pilot one person per path first.
- [ ] Two people confirm Find a time shows each other's Apple/secondary-calendar events.
- [ ] Agree on a lab default for `DISCLOSE` and `ALL_DAY_COUNTS_AS_BUSY` (people can still choose their own).
