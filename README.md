# XR Lab Calendar Busy Sync: Setup Guide

**Goal:** when anyone in the lab uses Google Calendar's **Find a time** (or "Schedule time" in the event editor), it should see everyone's *real-time* availability, even if people keep their schedules in Apple Calendar or in secondary Google calendars.

**Methods:** a small Google Apps Script runs in *your own* Google account and copies your busy time onto your **primary** Google calendar as "Busy" blocks. **You choose** how much detail labmates see (section 3) and whether all-day events count as busy.

![Overview: Apple calendar, other Google calendars and your primary events flow through your Apps Script into your Google primary calendar](images/overview.svg)

Estimated Time: approx. 15 minutes.

---

## 0. Which path is yours?

Find your situation, then follow the steps in order. The **rows** mentioned below are the line numbers in `Code.gs` (shown in the left gutter of the Apps Script editor).

| You… | Steps | Rows you will edit in `Code.gs` |
|---|---|---|
| Use **Apple Calendar (iCloud)** for your schedule | 1 → 2 → 3 → **5 (Path A)** → 8 | **28** |
| Use **several Google calendars** in one account (e.g. "Lab", "Classes", "Personal") | 1 → 2 → 3 → **6 (Path B)** → 8 | **38** |
| Have everything on your **primary** Google calendar and want to move it to its own calendar | 1 → 2 → 3 → **7 (Path C)** → **6 (Path B)** → 8 | **76**, **84**, then **38** |
| Use **both** Apple and Google secondary calendars | 1 → 2 → 3 → 5 → 6 → 8 | **28** and **38** |
| Use **only your Google primary** and nothing else | Nothing to sync. Just do section 1. | none |

### Cheat sheet: every row you may need to edit

| Row | Setting | What to put there |
|---|---|---|
| **28** | `APPLE_ICS_URLS` | Your iCloud public link(s) → [section 5.3](#53-configure-and-test) |
| **38** | `GOOGLE_SOURCE_CALENDARS` | Your calendar names, IDs or links, or `['AUTO']` → [section 6.1](#61-configure) |
| **48** | `DISCLOSE` | `'none'`, `'titles'` or `'full'` → [section 3.1](#31-how-much-detail-do-labmates-see) |
| **52** | `DISCLOSE_BY_CALENDAR` | Optional per-calendar privacy → [section 3.1](#31-how-much-detail-do-labmates-see) |
| **57** | `ALL_DAY_COUNTS_AS_BUSY` | `true` or `false` → [section 3.2](#32-do-all-day-events-count-as-busy) |
| **76** | `TARGET_CALENDAR` | Name of the calendar to move events into (Path C) → [section 7](#7-path-c-move-existing-primary-events-into-a-different-calendar) |
| **84** | `DRY_RUN` | `true` to preview, `false` to really move (Path C) |

> **Important:** the row numbers are correct only if you paste the **entire, unmodified** `Code.gs` and don't add or delete lines above the row you're editing. Prefer to search instead? Press **Cmd+F** (Mac) or **Ctrl+F** (Windows) and type the setting name, e.g. `APPLE_ICS_URLS`.
>
> **Quotes matter.** Use plain straight quotes `' '`. If you copy text through Notes, Word, Slack or a chat app it may turn into curly quotes `‘ ’`, which will break the script. Keep the **comma at the end** of the row.

---

## 1. Prerequisite: let labmates see your free/busy

"Find a time" can only use what the other person lets you see.

- **Same Google Workspace domain (e.g. UCSD):** free/busy is normally visible by default.
- **Personal Gmail or people outside your domain:** Google Calendar → ⚙ *Settings* → your **primary** calendar → **Access permissions for events** → *Share with specific people (xrl@ucsd.edu) or groups* → add labmates with **"See only free/busy (hide details)"**. (Pick a higher level only if you want to disclose details; see section 3.)

If your institution restricts Apps Script ("Your administrator has disabled…"), ask IT to allow it.

---

## 2. Install the script (once per person)

First, a quick map of the Apps Script editor, so you know where everything below is:

![Schematic of the Apps Script editor: sidebar (Editor, Triggers, Executions, Project Settings), Files list, toolbar with Run button and function dropdown, code area with row numbers, and Execution log](images/editor-map.svg)

*(Schematic. Google changes the look occasionally, but these parts are always there.)*

1. Go to **<https://script.google.com>** signed in to the Google account (likely your UCSD-affiliated email) whose **primary** calendar the lab uses.
2. Click **New project**, then rename it (click "Untitled project" at the top) to "XR Lab Calendar Busy Sync".
3. Click `Code.gs` in the **Files** list. Select all (Cmd/Ctrl+A) and delete. Then open this repo's [`Code.gs`](Code.gs) → click the **Copy raw file** button on GitHub → paste it into the editor.
4. **Add the manifest** (enables the Calendar service):
   - Left sidebar ⚙ **Project Settings** → tick **"Show 'appsscript.json' manifest file in editor"**.
   - Back in the **Editor** (top of the sidebar), open `appsscript.json` in the Files list, select all, and replace its contents with this repo's [`appsscript.json`](appsscript.json). Change `"timeZone"` to yours (for example `"America/Los_Angeles"`).
   - *Fallback if that fails:* in the Files list click **Services +** → **Google Calendar API** → version **v3** → identifier **Calendar** → **Add**.
5. 💾 Click **Save** (or Cmd/Ctrl+S).

### Run the permission prompt

1. In the toolbar, open the **function dropdown** (shows e.g. `syncAll`) and choose **`listMyCalendars`**. Click **▶ Run**.
2. **Review permissions** → choose your account.
3. "Google hasn't verified this app" is expected (it's your own script). Click **Advanced → Go to XR Lab Calendar Busy Sync (unsafe) → Allow**.
4. Open the **Execution log** at the bottom. It lists all your calendars with their exact names and IDs. Keep it handy for section 6.

The script needs *manage your calendars* (to create blocks) and *connect to an external service* (to download your iCloud link). It sends nothing elsewhere.

---

## 3. Choose your privacy settings

These settings live in the `CONFIG` block at the top of `Code.gs`. **Only edit inside `CONFIG`.** Rows 48, 52 and 57 are the privacy rows:

![Code.gs rows 48, 52 and 57 highlighted, with example replacements for DISCLOSE, DISCLOSE_BY_CALENDAR and ALL_DAY_COUNTS_AS_BUSY](images/rows-privacy.svg)

### 3.1 How much detail do labmates see?

**Edit row 48** (`DISCLOSE`). Replace what is between the quotes:

```js
DISCLOSE: 'none',      // 'none' | 'titles' | 'full'
```

| Value | Details |
|---|---|
| `'none'` (default) | Just **"Busy"**. Blocks are marked Private. |
| `'titles'` | The real event **title**. |
| `'full'` | **Title + location + description.** |

Details are only visible to people your calendar sharing allows to see details (section 1). Free/busy-only sharing hides them regardless of this setting.

**Different choice per calendar (optional): edit row 52** (`DISCLOSE_BY_CALENDAR`). For example, share titles from your lab calendar, but keep personal stuff anonymous. Replace `{}` with:

```js
DISCLOSE_BY_CALENDAR: { 'Lab Work': 'titles', 'Personal': 'none' },
```

Use the exact calendar names from your `listMyCalendars` log. Any calendar not listed here uses row 48's value. (Row 52 applies to Google calendars. Apple/iCloud events always use row 48.)

### 3.2 Do all-day events count as busy?

**Edit row 57** (`ALL_DAY_COUNTS_AS_BUSY`):

```js
ALL_DAY_COUNTS_AS_BUSY: false,   // true = all-day events block your time
```

- `false` (default): all-day items such as birthdays or "Conference" notes are ignored.
- `true`: they block the whole day. Use this if you put real commitments (travel, "Out of town", deadlines you're unavailable for) as all-day events.

### 3.3 Other options (rarely needed)

| Row | Setting | Default | Meaning |
|---|---|---|---|
| 61 | `BLOCK_TITLE` | `'Busy'` | Title used when details aren't disclosed |
| 62 | `SKIP_FREE_EVENTS` | `true` | Ignore events you marked **Free** |
| 63 | `COLOR_ID` | `'8'` | Graphite. `''` for default color |
| 67 / 68 | `DAYS_BACK` / `DAYS_AHEAD` | `1` / `90` | Sync window |
| 69 | `TRIGGER_MINUTES` | `15` | Timer interval (1, 5, 10, 15 or 30) |

After editing, always click 💾 **Save**.

---

## 4. What will the script do?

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

<!-- TODO: add real screenshots of the Apple "Public Calendar" toggle: images/apple-share-mac.png, images/apple-share-iphone.png -->

The link looks like `webcal://p12-caldav.icloud.com/published/2/AbCd…`. Paste it as-is.

> ### ⚠️ Privacy
> A public iCloud link is **unlisted, not password-protected**. Anyone with the link can read *full event details*, regardless of your `DISCLOSE` setting. So:
> - Publish a dedicated calendar (e.g. "Busy-for-Lab") with only what should block your lab availability.
> - Never post the link anywhere (including this repo, Slack, or an issue). Treat it like a password.
> - Revoke: switch **Public Calendar** off. The old link dies immediately.

### 5.3 Configure and test

**Edit row 28** (`APPLE_ICS_URLS`) in `Code.gs`:

![Code.gs row 28 highlighted, with the replacement APPLE_ICS_URLS line containing a webcal link](images/row-apple.svg)

**Before (row 28):**

```js
APPLE_ICS_URLS: [],
```

**After:** click between the `[` and `]` and paste your link inside straight quotes:

```js
APPLE_ICS_URLS: ['webcal://p12-caldav.icloud.com/published/2/AbCd...'],
```

**More than one iCloud calendar?** Keep everything on row 28 and separate the links with commas:

```js
APPLE_ICS_URLS: ['webcal://p12-caldav.icloud.com/published/2/LINK-ONE', 'webcal://p12-caldav.icloud.com/published/2/LINK-TWO'],
```

Leave row 38 (`GOOGLE_SOURCE_CALENDARS`) as `[]` unless you also use Path B.

Then: 💾 **Save** → function dropdown → **`syncAll`** → **▶ Run**. The log should say `[apple] created 23, updated 0, deleted 0, failed 0`. Check Google Calendar for gray blocks.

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

**Edit row 38** (`GOOGLE_SOURCE_CALENDARS`) in `Code.gs`:

![Code.gs row 38 highlighted, with the replacement GOOGLE_SOURCE_CALENDARS line listing calendar names](images/row-google.svg)

**Before (row 38):**

```js
GOOGLE_SOURCE_CALENDARS: [],
```

Pick **one** of the three options below and put it between the `[ ]` on row 38. Leave row 28 (`APPLE_ICS_URLS`) as `[]` unless you also use Path A.

**Option 1: calendar names** (easiest). Run **`listMyCalendars`** and copy the names exactly as printed in the Execution log:

```js
GOOGLE_SOURCE_CALENDARS: ['Lab Work', 'Classes', 'Personal'],
```

**Option 2: paste calendar links or IDs.** Use the `embed` or `cid` links Google gives you (Google Calendar → ⚙ Settings → the calendar → *Integrate calendar*), or the calendar ID / email. Everything stays on row 38, separated by commas:

```js
GOOGLE_SOURCE_CALENDARS: ['https://calendar.google.com/calendar/embed?src=EXAMPLE_ID_1%40group.calendar.google.com&ctz=America%2FLos_Angeles', 'https://calendar.google.com/calendar/embed?src=someone%40ucsd.edu&ctz=America%2FLos_Angeles', 'EXAMPLE_ID_2@group.calendar.google.com'],
```

Each link goes in its own quotes `' '`. The script extracts the calendar ID from each link. (Row 38 may be long, and that's fine. You can also press Enter after each comma to put each link on its own row, but that shifts the row numbers below it, so edit rows 48, 52, 57, 76 and 84 **first** if you do.)

**Option 3: everything you own.** Mirrors every other calendar you own (not holiday/subscribed ones):

```js
GOOGLE_SOURCE_CALENDARS: ['AUTO'],
```

> **Calendars owned by someone else** (e.g. a lab-wide calendar or another person's calendar such as `xrl@ucsd.edu`) must be **shared with your account**. If they are, the script adds them to your calendar list automatically. If not, you'll get a clear "not shared with you" error. Ask the owner to share it (at least "See all event details" if you want titles; "free/busy" is enough for plain Busy blocks).
>
> Note: an `embed` link only shows what a *public* viewer sees. It doesn't prove your account has access. What matters is that your Google account can read the calendar.

### 6.2 Test

💾 **Save** → function dropdown → **`syncAll`** → **▶ Run**. The log shows per-calendar counts and the disclosure level used, then `[gcal] created …`.

### Rules applied

Skipped: events marked **Free**, **all-day** events (unless row 57 is `true`), events **you declined**, cancelled events, working-location and birthday entries. Our own blocks are never mirrored back (no loops).

> Each real event on a secondary calendar now also has a gray block under it on primary. That's expected; change `COLOR_ID` (row 63) to make blocks subtler.

---

## 7. Path C: Move existing primary events into a different calendar

**Why:** keep primary as a clean availability layer and real details in e.g. "Lab Work". Move events out, then Path B mirrors them back as Busy blocks.

### By hand (a few events)
Open the event → ✏ edit → change the calendar dropdown → **Save**. Only for events **you organized**.

### In bulk

![Code.gs rows 76 and 84 highlighted, with replacements for TARGET_CALENDAR and DRY_RUN](images/rows-migrate.svg)

1. **Edit row 76** (`TARGET_CALENDAR`): put the name of the calendar to move events **into** (it is created for you if it doesn't exist):
   ```js
       TARGET_CALENDAR: 'Lab Work',
   ```
2. **Check row 84** (`DRY_RUN`) says `true` (this is the default; it previews without moving anything):
   ```js
       DRY_RUN: true
   ```
3. *(Optional filters, rows 78-83: `FROM_DAYS_AGO`, `TO_DAYS_AHEAD`, `TITLE_MATCH`, `TITLE_EXCLUDE` (regex), `COLOR_IDS`, `ONLY_WITHOUT_GUESTS`.)*
4. 💾 **Save** → function dropdown → **`migratePrimaryEvents`** → **▶ Run**. Read the **Execution log**: lines starting `[DRY RUN] would move …` are what would be moved, and `skip …` lines say why something is left alone.
5. When the list looks right: **edit row 84** to `DRY_RUN: false` (no comma, it's the last line of that block) → 💾 **Save** → **Run `migratePrimaryEvents`** again.
6. **Immediately set up Path B**: **edit row 38** so it includes the calendar from step 1, for example `GOOGLE_SOURCE_CALENDARS: ['Lab Work'],`. Run **`syncAll`** so you don't appear free in between.
7. Set row 84 back to `DRY_RUN: true` so a later accidental run can't move anything.

| Moved | Not moved |
|---|---|
| Events you organized/created, whole repeating series (including past occurrences) | Invitations from others (they should stay on primary) |
| | Out-of-office, focus time, working location, birthdays, Gmail events, the script's own blocks |

Guests aren't re-notified. There's no bulk undo, so **do the dry run**.

---

## 8. Turn on automatic syncing

1. Function dropdown → **`installTriggers`** → **▶ Run**. It creates a timer for `syncAll` every `TRIGGER_MINUTES` (row 69, default 15 minutes).
2. Click ⏰ **Triggers** in the left sidebar. You should see exactly one `syncAll` entry.

Changed a row later? Save. The timer always uses the latest code.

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
| `SyntaxError` / script won't save | A quote or comma on the row you edited is off (curly quotes? missing comma?). Compare with the "After" example |
| Duplicate or stale blocks | Run `removeAllSyncedBlocks`, then `syncAll` |
| Blocks show but Find a time says I'm free | Visibility problem: re-check section 1 |
| "Exceeded maximum execution time" / "too many times" | First big sync hit the daily write quota. Lower `DAYS_AHEAD` (row 68, e.g. 30), rerun; quotas reset daily |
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

**Is it safe to commit my config to the repo?** No. Keep your personal edits (iCloud links, private calendar IDs) in *your own* Apps Script project. Never push them here.

---

### Lab admin rollout checklist

- [ ] Everyone's free/busy sharing set up (section 1).
- [ ] Each person does section 2 and their path (about 15 min); pilot one person per path first.
- [ ] Two people confirm Find a time shows each other's Apple/secondary-calendar events.
- [ ] Agree on a lab default for `DISCLOSE` (row 48) and `ALL_DAY_COUNTS_AS_BUSY` (row 57); people can still choose their own.
