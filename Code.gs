/**
 * XR Lab: Calendar Busy Sync
 * ----------------------------------------------------------------------------
 * Mirrors "busy" time into YOUR Google *primary* calendar as "Busy" blocks, so
 * Google Calendar's "Find a time" / "Schedule time" sees you as busy when you
 * really are.
 *
 *   Path A  Apple/iCloud calendar  -> Google primary   (via a public iCloud link)
 *   Path B  Other Google calendars -> Google primary   (same account)
 *   Path C  One-off helper: move existing events OUT of primary into another
 *           Google calendar (then Path B mirrors them back as Busy blocks)
 *
 * Every person installs their OWN copy in their OWN Google account.
 * Edit ONLY the CONFIG section below. See README.md for step-by-step setup.
 *
 * Safety: the sync only ever creates/updates/deletes events that it created
 * itself (tagged with a hidden marker). It never touches your real events.
 * The only function that touches real events is migratePrimaryEvents(), and
 * it starts in DRY_RUN mode.
 */

const CONFIG = {
  // ========================= WHAT TO SYNC ===================================

  // Path A: iCloud public calendar links. Paste as many as you need.
  // Leave [] if you do not use Apple Calendar.
  // Example: ['webcal://p12-caldav.icloud.com/published/2/AbCdEf...']
  APPLE_ICS_URLS: [],

  // Path B: Google calendars (same account) to mirror into primary.
  //   - names, IDs, or pasted calendar links (Google "embed" / "cid" links work),
  //     e.g. ['Lab Work', 'classes@group.calendar.google.com',
  //           'https://calendar.google.com/calendar/embed?src=abc%40group.calendar.google.com']
  //   - or ['AUTO'] = every other calendar you own
  // Calendars owned by other people must be shared with you; the script adds
  // them to your calendar list automatically if they are.
  // Leave [] if you only use your primary calendar (or Apple).
  GOOGLE_SOURCE_CALENDARS: [],

  // ========================= YOUR PRIVACY CHOICES ===========================

  // How much do labmates see about your events?
  //   'none'   = only "Busy". Blocks are Private.            (default, safest)
  //   'titles' = the real event title
  //   'full'   = title + location + description
  // Labmates only see details if your calendar sharing allows it
  // (see README.md, section 1).
  DISCLOSE: 'none',

  // Optional per-calendar override for Google sources (by name or ID), e.g.
  //   { 'Lab Work': 'titles', 'Personal': 'none' }
  DISCLOSE_BY_CALENDAR: {},

  // Do all-day events (conferences, "Out of town", birthdays) make you busy?
  //   true  = they block your time
  //   false = they are ignored                               (default)
  ALL_DAY_COUNTS_AS_BUSY: false,

  // ========================= HOW BLOCKS LOOK ================================

  BLOCK_TITLE: 'Busy',      // title used whenever details are not disclosed
  SKIP_FREE_EVENTS: true,   // ignore events you marked as "Free"/available
  COLOR_ID: '8',            // '8' = graphite so blocks stand out; '' = calendar default

  // ========================= SYNC WINDOW / SCHEDULE =========================

  DAYS_BACK: 1,             // how far into the past to mirror
  DAYS_AHEAD: 90,           // how far into the future to mirror
  TRIGGER_MINUTES: 15,      // run installTriggers() once; allowed: 1, 5, 10, 15, 30

  // ========================= PATH C: MIGRATION ==============================
  // Moves events you ORGANIZE out of primary into another calendar.
  // Events you were INVITED to (organized by someone else) cannot be moved
  // and are skipped on purpose; they should stay on primary anyway.
  MIGRATE: {
    TARGET_CALENDAR: 'Lab Work',      // name or ID of the destination calendar
    CREATE_TARGET_IF_MISSING: true,
    FROM_DAYS_AGO: 30,                // look this far back...
    TO_DAYS_AHEAD: 365,               // ...and this far ahead
    TITLE_MATCH: '',                  // optional regex; only move titles that match, e.g. 'lab|meeting'
    TITLE_EXCLUDE: '',                // optional regex; never move titles that match, e.g. 'dentist|personal'
    COLOR_IDS: [],                    // optional; only move these color IDs, e.g. ['9','10']
    ONLY_WITHOUT_GUESTS: false,       // true = only move events with no other guests
    DRY_RUN: true                     // KEEP true until the log looks right, then set false
  }
};

// ============================================================================
// ENTRY POINTS (run these from the Apps Script editor's function dropdown)
// ============================================================================

/** Main sync. This is what the timer runs. */
function syncAll() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    console.log('Another sync is still running; skipping this run.');
    return;
  }
  const errors = [];
  try {
    if (!CONFIG.APPLE_ICS_URLS.length && !CONFIG.GOOGLE_SOURCE_CALENDARS.length) {
      console.log('Nothing to do: both APPLE_ICS_URLS and GOOGLE_SOURCE_CALENDARS are empty.');
      return;
    }
    if (CONFIG.APPLE_ICS_URLS.length) {
      try { syncApple_(); } catch (e) { errors.push('Apple: ' + e.message); console.error(e.stack || e); }
    }
    if (CONFIG.GOOGLE_SOURCE_CALENDARS.length) {
      try { syncGoogle_(); } catch (e) { errors.push('Google: ' + e.message); console.error(e.stack || e); }
    }
  } finally {
    lock.releaseLock();
  }
  // Throwing makes Google email you a failure notice when the timer run fails.
  if (errors.length) throw new Error(errors.join(' | '));
}

/** Run once after filling in CONFIG: sets up the automatic timer. */
function installTriggers() {
  removeTriggers();
  ScriptApp.newTrigger('syncAll').timeBased().everyMinutes(CONFIG.TRIGGER_MINUTES).create();
  console.log('Timer installed: syncAll every ' + CONFIG.TRIGGER_MINUTES + ' minutes.');
}

/** Stops the automatic timer. */
function removeTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'syncAll') ScriptApp.deleteTrigger(t);
  });
}

/** Prints your calendars' exact names and IDs to the log (to fill in CONFIG). */
function listMyCalendars() {
  listCalendars_().forEach(function (c) {
    console.log((c.primary ? '[PRIMARY] ' : '') + (c.summaryOverride || c.summary) +
      '   id=' + c.id + '   role=' + c.accessRole);
  });
}

/** Deletes every Busy block this script ever created (uninstall / start over). */
function removeAllSyncedBlocks() {
  [SRC_APPLE, SRC_GCAL].forEach(function (source) {
    let n = 0, pageToken;
    do {
      const res = withRetry_(function () {
        return Calendar.Events.list('primary', {
          privateExtendedProperty: 'labSyncSource=' + source,
          singleEvents: false, showDeleted: false, maxResults: 250, pageToken: pageToken
        });
      });
      (res.items || []).forEach(function (ev) {
        withRetry_(function () { return Calendar.Events.remove('primary', ev.id); });
        n++;
      });
      pageToken = res.nextPageToken;
    } while (pageToken);
    console.log('Removed ' + n + ' "' + source + '" blocks.');
  });
}

/** Path C. Moves your own primary events into MIGRATE.TARGET_CALENDAR. */
function migratePrimaryEvents() {
  const M = CONFIG.MIGRATE;
  const cals = listCalendars_();
  let target = findCalendar_(cals, M.TARGET_CALENDAR);
  if (target && target.primary) throw new Error('TARGET_CALENDAR cannot be your primary calendar.');
  if (!target) {
    if (!M.CREATE_TARGET_IF_MISSING) throw new Error('Target calendar not found: "' + M.TARGET_CALENDAR + '"');
    if (M.DRY_RUN) {
      console.log('[DRY RUN] Would create calendar "' + M.TARGET_CALENDAR + '".');
      target = { id: '(new)', summary: M.TARGET_CALENDAR };
    } else {
      const tz = CalendarApp.getDefaultCalendar().getTimeZone();
      const created = Calendar.Calendars.insert({ summary: M.TARGET_CALENDAR, timeZone: tz });
      target = { id: created.id, summary: created.summary };
      console.log('Created calendar "' + target.summary + '".');
    }
  }
  if (target.accessRole && target.accessRole !== 'owner' && target.accessRole !== 'writer') {
    throw new Error('You need edit access to "' + M.TARGET_CALENDAR + '".');
  }

  const now = Date.now();
  const timeMin = new Date(now - M.FROM_DAYS_AGO * 864e5).toISOString();
  const timeMax = new Date(now + M.TO_DAYS_AHEAD * 864e5).toISOString();
  const include = M.TITLE_MATCH ? new RegExp(M.TITLE_MATCH, 'i') : null;
  const exclude = M.TITLE_EXCLUDE ? new RegExp(M.TITLE_EXCLUDE, 'i') : null;

  let moved = 0, skipped = 0, pageToken;
  do {
    const res = withRetry_(function () {
      return Calendar.Events.list('primary', {
        timeMin: timeMin, timeMax: timeMax, singleEvents: false, showDeleted: false,
        maxResults: 250, pageToken: pageToken
      });
    });
    (res.items || []).forEach(function (ev) {
      const why = migrationSkipReason_(ev, M, include, exclude);
      const label = (ev.summary || '(no title)') + '  [' + eventWhen_(ev) + ']';
      if (why) { skipped++; if (why !== 'quiet') console.log('skip   ' + label + '  -> ' + why); return; }
      if (M.DRY_RUN) {
        console.log('[DRY RUN] would move  ' + label + (ev.recurrence ? '  (whole recurring series)' : ''));
      } else {
        withRetry_(function () {
          return Calendar.Events.move('primary', ev.id, target.id, { sendUpdates: 'none' });
        });
        console.log('moved  ' + label);
      }
      moved++;
    });
    pageToken = res.nextPageToken;
  } while (pageToken);

  console.log((M.DRY_RUN ? '[DRY RUN] ' : '') + moved + ' event(s) ' +
    (M.DRY_RUN ? 'would be moved' : 'moved') + ', ' + skipped + ' skipped.' +
    (M.DRY_RUN ? '  Set MIGRATE.DRY_RUN = false and run again to apply.' : ''));
}

// ============================================================================
// PATH A: APPLE / iCLOUD  ->  GOOGLE PRIMARY
// ============================================================================

const SRC_APPLE = 'apple';
const SRC_GCAL = 'gcal';
const DESCRIPTION = 'Auto-created by XR Lab Calendar Busy Sync. Do not edit: changes are overwritten.';

function syncApple_() {
  const win = window_();
  const calTz = CalendarApp.getDefaultCalendar().getTimeZone();
  const desired = new Map();

  // Download everything first. If any download fails we abort BEFORE deleting
  // anything, so a temporary iCloud hiccup never wipes your blocks.
  CONFIG.APPLE_ICS_URLS.forEach(function (raw, i) {
    const url = String(raw).trim().replace(/^webcal:/i, 'https:');
    const resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
    if (resp.getResponseCode() !== 200) {
      throw new Error('Could not download Apple calendar #' + (i + 1) + ' (HTTP ' +
        resp.getResponseCode() + '). Is "Public Calendar" still switched on?');
    }
    const text = resp.getContentText();
    if (text.indexOf('BEGIN:VCALENDAR') < 0) {
      throw new Error('Apple calendar #' + (i + 1) + ' did not return calendar data. Check the link.');
    }
    buildAppleDesired_(text, 'u' + i, win, calTz).forEach(function (v, k) { desired.set(k, v); });
  });

  reconcile_(SRC_APPLE, desired, win);
}

/** Pure function: ICS text -> Map(key -> {resource, hash}). */
function buildAppleDesired_(icsText, tag, win, calTz) {
  const groups = new Map();
  parseIcs_(icsText).forEach(function (ev) {
    const uid = val_(ev, 'UID');
    if (!uid) return;
    if (!groups.has(uid)) groups.set(uid, { master: null, overrides: [] });
    const g = groups.get(uid);
    if (ev.props['RECURRENCE-ID']) g.overrides.push(ev); else g.master = ev;
  });

  const out = new Map();
  groups.forEach(function (g, uid) {
    const extraExdates = [];

    // A moved/edited single occurrence of a series: hide the original slot in
    // the series and add the edited occurrence as its own block.
    g.overrides.forEach(function (ov) {
      const rid = ov.props['RECURRENCE-ID'][0];
      extraExdates.push(exdateLine_(rid, calTz));
      const r = eventToResource_(ov, calTz, win, null);
      if (r) {
        const key = md5_(tag + '|' + uid + '|' + rid.value);
        out.set(key, makeWanted_(r, SRC_APPLE, key));
      }
    });

    if (g.master) {
      const r = eventToResource_(g.master, calTz, win, extraExdates);
      if (r) {
        const key = md5_(tag + '|' + uid + '|');
        out.set(key, makeWanted_(r, SRC_APPLE, key));
      }
    }
  });
  return out;
}

/** Convert one VEVENT into a Google event resource, or null to skip it. */
function eventToResource_(ev, calTz, win, extraExdates) {
  if (val_(ev, 'STATUS') === 'CANCELLED') return null;
  if (CONFIG.SKIP_FREE_EVENTS && val_(ev, 'TRANSP') === 'TRANSPARENT') return null;

  const ds = first_(ev, 'DTSTART');
  if (!ds) return null;
  const start = parseIcsDate_(ds, calTz);
  if (!start) return null;
  const allDay = !!start.date;
  if (allDay && !CONFIG.ALL_DAY_COUNTS_AS_BUSY) return null;

  let end = null;
  const de = first_(ev, 'DTEND');
  const dur = val_(ev, 'DURATION');
  if (de) end = parseIcsDate_(de, calTz);
  else if (dur) end = addMs_(start, parseDuration_(dur));
  else if (allDay) end = addMs_(start, 864e5);
  if (!end) return null;
  if (!allDay && approx_(end) <= approx_(start)) return null; // zero-length

  const rrules = (ev.props['RRULE'] || []).map(function (p) { return p.value; });
  let recurrence = null;
  if (rrules.length) {
    // Skip series that ended before our window.
    if (rrules.length === 1) {
      const um = rrules[0].match(/UNTIL=(\d{4})(\d{2})(\d{2})/);
      if (um && Date.UTC(+um[1], +um[2] - 1, +um[3]) < win.min.getTime() - 864e5) return null;
    }
    recurrence = rrules.map(function (v) { return 'RRULE:' + v; });
    (ev.props['EXDATE'] || []).forEach(function (p) { recurrence.push(exdateLine_(p, calTz)); });
    (extraExdates || []).forEach(function (l) { recurrence.push(l); });
    // The Calendar API requires an explicit time zone on recurring timed events.
    if (start.dateTime) {
      if (!start.timeZone) start.timeZone = 'Etc/UTC';
      end.timeZone = start.timeZone;
    }
  } else {
    // One-off event: keep only if it touches our window (1 day of slack).
    const s = approx_(start), e = approx_(end);
    if (e < win.min.getTime() - 864e5 || s > win.max.getTime() + 864e5) return null;
  }

  const resource = details_(CONFIG.DISCLOSE, icsText_(val_(ev, 'SUMMARY')),
    icsText_(val_(ev, 'LOCATION')), icsText_(val_(ev, 'DESCRIPTION')));
  resource.start = start;
  resource.end = end;
  resource.transparency = 'opaque';
  resource.reminders = { useDefault: false };
  if (recurrence) resource.recurrence = recurrence;
  if (CONFIG.COLOR_ID) resource.colorId = CONFIG.COLOR_ID;
  return resource;
}

// ---- tiny ICS parser -------------------------------------------------------

function parseIcs_(text) {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n'); // unfold
  const events = [];
  let cur = null, alarmDepth = 0;
  lines.forEach(function (line) {
    const u = line.trim().toUpperCase();
    if (u === 'BEGIN:VEVENT') { cur = { props: {} }; alarmDepth = 0; return; }
    if (u === 'END:VEVENT') { if (cur) events.push(cur); cur = null; return; }
    if (!cur) return;
    if (u === 'BEGIN:VALARM') { alarmDepth++; return; }
    if (u === 'END:VALARM') { alarmDepth = Math.max(0, alarmDepth - 1); return; }
    if (alarmDepth) return;
    const p = parseLine_(line);
    if (!p) return;
    (cur.props[p.name] = cur.props[p.name] || []).push({ params: p.params, value: p.value });
  });
  return events;
}

function parseLine_(line) {
  let inQuote = false, colon = -1;
  for (let i = 0; i < line.length; i++) {
    const c = line.charAt(i);
    if (c === '"') inQuote = !inQuote;
    else if (c === ':' && !inQuote) { colon = i; break; }
  }
  if (colon < 0) return null;
  const parts = line.slice(0, colon).split(';');
  const name = parts.shift().toUpperCase();
  const params = {};
  parts.forEach(function (p) {
    const eq = p.indexOf('=');
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, '');
  });
  return { name: name, params: params, value: line.slice(colon + 1) };
}

function first_(ev, name) { const p = ev.props[name]; return p && p[0] ? p[0] : null; }
function val_(ev, name) { const p = first_(ev, name); return p ? p.value.trim() : null; }
function icsText_(s) {
  return s ? s.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1') : s;
}

function parseIcsDate_(p, calTz) {
  const v = p.value.trim();
  if (p.params.VALUE === 'DATE' || /^\d{8}$/.test(v)) {
    return { date: v.slice(0, 4) + '-' + v.slice(4, 6) + '-' + v.slice(6, 8) };
  }
  const m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/);
  if (!m) return null;
  const base = m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5] + ':' + m[6];
  if (m[7]) return { dateTime: base + 'Z' };
  return { dateTime: base, timeZone: validTz_(p.params.TZID, calTz) }; // floating -> your calendar's zone
}

function exdateLine_(p, calTz) {
  const v = p.value.trim();
  if (p.params.VALUE === 'DATE' || /^\d{8}(,\d{8})*$/.test(v)) return 'EXDATE;VALUE=DATE:' + v;
  if (/Z$/.test(v)) return 'EXDATE:' + v;
  return 'EXDATE;TZID=' + validTz_(p.params.TZID, calTz) + ':' + v;
}

const tzCache_ = {};
function validTz_(tz, fallback) {
  if (!tz) return fallback;
  if (!(tz in tzCache_)) {
    try { Utilities.formatDate(new Date(), tz, 'z'); tzCache_[tz] = true; }
    catch (e) { console.warn('Unknown time zone "' + tz + '"; using ' + fallback + ' instead.'); tzCache_[tz] = false; }
  }
  return tzCache_[tz] ? tz : fallback;
}

function parseDuration_(v) {
  const m = v.match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if (!m) return 0;
  const ms = ((+m[2] || 0) * 7 * 864e5) + ((+m[3] || 0) * 864e5) + ((+m[4] || 0) * 36e5) +
    ((+m[5] || 0) * 6e4) + ((+m[6] || 0) * 1e3);
  return m[1] === '-' ? -ms : ms;
}

function addMs_(dt, ms) {
  if (dt.date) return { date: new Date(Date.parse(dt.date + 'T00:00:00Z') + ms).toISOString().slice(0, 10) };
  const z = /Z$/.test(dt.dateTime);
  const t = new Date(Date.parse(dt.dateTime.replace(/Z$/, '') + 'Z') + ms).toISOString().slice(0, 19);
  const out = { dateTime: t + (z ? 'Z' : '') };
  if (dt.timeZone) out.timeZone = dt.timeZone;
  return out;
}

/** Rough epoch ms (wall-clock treated as UTC). Only used for window checks with slack. */
function approx_(dt) {
  return dt.date ? Date.parse(dt.date + 'T00:00:00Z') : Date.parse(dt.dateTime.replace(/Z$/, '') + 'Z');
}

// ============================================================================
// PATH B: OTHER GOOGLE CALENDARS  ->  PRIMARY
// ============================================================================

function syncGoogle_() {
  const win = window_();
  const sources = resolveSourceCalendars_();
  if (!sources.length) { console.log('No source calendars matched.'); return; }
  const desired = new Map();

  sources.forEach(function (cal) {
    const level = levelFor_(cal);
    let n = 0, pageToken;
    do {
      const res = withRetry_(function () {
        return Calendar.Events.list(cal.id, {
          timeMin: win.min.toISOString(), timeMax: win.max.toISOString(),
          singleEvents: true, showDeleted: false, maxResults: 2500, pageToken: pageToken
        });
      });
      (res.items || []).forEach(function (ev) {
        const r = gcalEventToResource_(ev, level);
        if (!r) return;
        const key = md5_(cal.id + '|' + ev.id);
        desired.set(key, makeWanted_(r, SRC_GCAL, key));
        n++;
      });
      pageToken = res.nextPageToken;
    } while (pageToken);
    console.log('Calendar "' + cal.name + '" (' + level + '): ' + n + ' busy event(s) in window.');
  });

  reconcile_(SRC_GCAL, desired, win);
}

function gcalEventToResource_(ev, level) {
  if (ev.status === 'cancelled') return null;
  if (ev.eventType === 'workingLocation' || ev.eventType === 'birthday') return null;
  const priv = ev.extendedProperties && ev.extendedProperties.private;
  if (priv && priv.labSyncSource) return null; // never mirror our own blocks
  if (CONFIG.SKIP_FREE_EVENTS && ev.transparency === 'transparent') return null;
  if (!ev.start || !ev.end) return null;
  const allDay = !!ev.start.date;
  if (allDay && !CONFIG.ALL_DAY_COUNTS_AS_BUSY) return null;
  const me = (ev.attendees || []).filter(function (a) { return a.self; })[0];
  if (me && me.responseStatus === 'declined') return null;

  const resource = details_(level, ev.summary, ev.location, ev.description);
  resource.start = allDay ? { date: ev.start.date } : { dateTime: ev.start.dateTime };
  resource.end = allDay ? { date: ev.end.date } : { dateTime: ev.end.dateTime };
  resource.transparency = 'opaque';
  resource.reminders = { useDefault: false };
  if (CONFIG.COLOR_ID) resource.colorId = CONFIG.COLOR_ID;
  return resource;
}

/** Applies the disclosure choice to a block's visible fields. */
function details_(level, title, location, description) {
  const o = { summary: CONFIG.BLOCK_TITLE, description: DESCRIPTION, visibility: 'private' };
  if (level === 'titles' || level === 'full') {
    o.summary = title || CONFIG.BLOCK_TITLE;
    o.visibility = 'default';
  }
  if (level === 'full') {
    if (location) o.location = location;
    if (description) o.description = description + '\n\n' + DESCRIPTION;
  }
  return o;
}

function levelFor_(cal) {
  const map = CONFIG.DISCLOSE_BY_CALENDAR || {};
  const keys = Object.keys(map);
  for (let i = 0; i < keys.length; i++) {
    if (keys[i].trim().toLowerCase() === String(cal.name).toLowerCase() || keys[i] === cal.id) return map[keys[i]];
  }
  return CONFIG.DISCLOSE;
}

/** Accepts a name, an ID/email, or a pasted calendar.google.com link (embed or cid). */
function normalizeCalendarRef_(w) {
  const s = String(w).trim();
  if (/^https?:\/\//i.test(s)) {
    const m = s.match(/[?&]src=([^&#]+)/i);
    if (m) return decodeURIComponent(m[1]);
    const c = s.match(/[?&]cid=([^&#]+)/i);
    if (c) {
      const raw = decodeURIComponent(c[1]);
      if (raw.indexOf('@') > 0) return raw;
      try { return Utilities.newBlob(Utilities.base64Decode(raw)).getDataAsString(); } catch (e) { return raw; }
    }
    throw new Error('Could not find a calendar ID in link: ' + s);
  }
  return s;
}

function resolveSourceCalendars_() {
  const list = listCalendars_();
  const wanted = CONFIG.GOOGLE_SOURCE_CALENDARS;
  let chosen;
  if (wanted.length === 1 && String(wanted[0]).toUpperCase() === 'AUTO') {
    chosen = list.filter(function (c) { return c.accessRole === 'owner' && !c.primary; });
  } else {
    chosen = wanted.map(function (w) {
      const ref = normalizeCalendarRef_(w);
      let m = findCalendar_(list, ref);
      if (!m && ref.indexOf('@') > 0) {
        // Not in your calendar list yet: try to add it (works if it is shared with you).
        try { m = Calendar.CalendarList.insert({ id: ref }); console.log('Added calendar to your list: ' + ref); }
        catch (e) {
          throw new Error('Calendar "' + ref + '" is not shared with you (or the ID is wrong). ' +
            'Ask its owner to share it with your account. (' + e.message + ')');
        }
      }
      if (!m) throw new Error('Calendar not found: "' + w + '". Run listMyCalendars() to see exact names.');
      return m;
    });
  }
  return chosen.filter(function (c) { return !c.primary; }).map(function (c) {
    return { id: c.id, name: c.summaryOverride || c.summary || c.id };
  });
}

// ============================================================================
// SHARED: RECONCILE (create / update / delete only OUR tagged blocks)
// ============================================================================

function window_() {
  const now = Date.now();
  return { min: new Date(now - CONFIG.DAYS_BACK * 864e5), max: new Date(now + CONFIG.DAYS_AHEAD * 864e5) };
}

function makeWanted_(resource, source, key) {
  const hash = md5_(JSON.stringify(resource));
  resource.extendedProperties = { private: { labSyncSource: source, labSyncKey: key, labSyncHash: hash } };
  return { resource: resource, hash: hash };
}

function listTagged_(source, win) {
  // List a slightly wider window than we build, so nothing we built is ever missed.
  const out = [];
  let pageToken;
  do {
    const res = withRetry_(function () {
      return Calendar.Events.list('primary', {
        privateExtendedProperty: 'labSyncSource=' + source,
        timeMin: new Date(win.min.getTime() - 2 * 864e5).toISOString(),
        timeMax: new Date(win.max.getTime() + 2 * 864e5).toISOString(),
        singleEvents: false, showDeleted: false, maxResults: 250, pageToken: pageToken
      });
    });
    (res.items || []).forEach(function (e) { out.push(e); });
    pageToken = res.nextPageToken;
  } while (pageToken);
  return out;
}

function reconcile_(source, desired, win) {
  const existing = new Map();
  const dupes = [];
  listTagged_(source, win).forEach(function (ev) {
    const k = ev.extendedProperties.private.labSyncKey;
    if (existing.has(k)) dupes.push(ev); else existing.set(k, ev);
  });

  let created = 0, updated = 0, deleted = 0, failed = 0;
  function attempt(fn) {
    try { withRetry_(fn); return true; }
    catch (e) { failed++; console.error(e.message); return false; }
  }

  dupes.forEach(function (ev) {
    if (attempt(function () { return Calendar.Events.remove('primary', ev.id); })) deleted++;
  });
  existing.forEach(function (ev, k) {
    if (!desired.has(k) && attempt(function () { return Calendar.Events.remove('primary', ev.id); })) deleted++;
  });
  desired.forEach(function (want, k) {
    const have = existing.get(k);
    if (!have) {
      if (attempt(function () { return Calendar.Events.insert(want.resource, 'primary'); })) created++;
    } else if (have.extendedProperties.private.labSyncHash !== want.hash) {
      if (attempt(function () { return Calendar.Events.update(want.resource, 'primary', have.id); })) updated++;
    }
  });

  console.log('[' + source + '] created ' + created + ', updated ' + updated + ', deleted ' + deleted +
    ', failed ' + failed + ', unchanged ' + (desired.size - created - updated));
  if (failed) throw new Error(failed + ' event(s) failed to sync (see log). Will retry next run.');
}

// ============================================================================
// HELPERS
// ============================================================================

function listCalendars_() {
  const out = [];
  let pageToken;
  do {
    const r = Calendar.CalendarList.list({ maxResults: 250, showHidden: true, pageToken: pageToken });
    (r.items || []).forEach(function (c) { out.push(c); });
    pageToken = r.nextPageToken;
  } while (pageToken);
  return out;
}

function findCalendar_(list, nameOrId) {
  const w = String(nameOrId).trim().toLowerCase();
  return list.filter(function (c) {
    return c.id.toLowerCase() === w ||
      (c.summary || '').toLowerCase() === w ||
      (c.summaryOverride || '').toLowerCase() === w;
  })[0] || null;
}

function migrationSkipReason_(ev, M, include, exclude) {
  if (ev.status === 'cancelled') return 'quiet';
  if (ev.recurringEventId) return 'quiet'; // exceptions travel with their series
  const priv = ev.extendedProperties && ev.extendedProperties.private;
  if (priv && priv.labSyncSource) return 'quiet'; // our own Busy blocks
  if (ev.eventType && ev.eventType !== 'default') return 'special event type (' + ev.eventType + ')';
  if (ev.organizer && !ev.organizer.self) return 'organized by someone else (invitation)';
  const title = ev.summary || '';
  if (include && !include.test(title)) return 'title does not match TITLE_MATCH';
  if (exclude && exclude.test(title)) return 'title matches TITLE_EXCLUDE';
  if (M.COLOR_IDS && M.COLOR_IDS.length && M.COLOR_IDS.indexOf(ev.colorId || '') < 0) return 'color not selected';
  if (M.ONLY_WITHOUT_GUESTS) {
    const others = (ev.attendees || []).filter(function (a) { return !a.self && !a.organizer; });
    if (others.length) return 'has guests';
  }
  return null;
}

function eventWhen_(ev) {
  const s = ev.start || {};
  return (s.dateTime || s.date || '?') + (ev.recurrence ? ', repeats' : '');
}

function md5_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, s, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

function withRetry_(fn) {
  for (let i = 0; ; i++) {
    try { return fn(); }
    catch (e) {
      const msg = String(e && e.message);
      if (i < 4 && /rate limit|quota|backend|try again|internal error|service invoked too many/i.test(msg)) {
        Utilities.sleep(Math.pow(2, i) * 600 + Math.floor(Math.random() * 300));
        continue;
      }
      throw e;
    }
  }
}
