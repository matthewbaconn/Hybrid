import { originOf } from "./community.mjs";   // which app wrote a workout: Strava and Oura ones are never shown to a friend
/* Apple Health v2 (Dec 7, 2026; Matthew: "the fastest, most reliable free path"). Pure helpers for the iPhone Shortcut's
   daily post to /api/apple/sync. The Shortcut sends the last 7 days of sleep, HRV, resting heart rate and workouts on every
   run, so a missed day fills itself in. Every sample gets a stable id (Apple's own UUID when the Shortcut has one, otherwise
   a hash of its kind, times, value and source), the worker stores each id once, and each touched day is worked out again
   from everything stored for it. Re-sending the same post any number of times changes nothing.

   Two shapes are accepted for each kind, so the Shortcut can use whatever is easiest to build:
     list of objects:   "sleep": [{"start": "...", "end": "...", "value": "Core", "source": "Apple Watch", "uuid": "..."}]
     parallel lists:    "sleep": {"start": "<one per line>", "end": "...", "value": "...", "source": "..."}
   Dates: ISO 8601 with an offset (what Format Date > ISO 8601 gives) is read exactly, so time zones and DST come from
   the phone itself. Without an offset the member's time zone is used. "Dec 5, 2026 at 11:41 PM" (the iPhone's default
   US format) is read too. Anything unreadable is skipped and counted, never guessed. Nothing here touches the database. */

import { appleStats } from "./act_stats.mjs";
export const SYNC_DAYS = 7;
export const MAX_AGE_DAYS = 400;     // history (Matthew, Dec 7: "as much data history as we can get"): the first run sends 90 days in
                                     // 30-day posts; anything up to about a year back is taken, older is skipped
const MAX_ITEMS = 8000;                 // per kind; 30 days of sleep stages from a watch and a phone is ~2,000
const ASLEEP = /^(asleep|core|deep|rem|asleep ?\(?unspecified\)?|unspecified|light|[1345])$/i;
const INBED = /^(in ?bed|inbed|[0])$/i;

const MON = {jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11};
// UTC offset (minutes) of a time zone at one moment
function tzOffset(tz, ms){
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", {timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit"})
      .formatToParts(new Date(ms)).map(x => [x.type, x.value]));
    return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000) / 60000);
  } catch(e){ return 0; }
}
// wall-clock fields in a time zone -> {ms, off}; two passes so the hour around a DST change lands right
function fromWall(y, mo, d, h, mi, s, tz){
  const guess = Date.UTC(y, mo, d, h, mi, s);
  let off = tzOffset(tz, guess); off = tzOffset(tz, guess - off * 60000);
  return {ms: guess - off * 60000, off};
}
/* one date as the Shortcut sends it -> {ms, off} (off = minutes east of UTC at that moment, from the phone when it says) */
// Normalize digits only in measurement and time fields. Leave identifiers untouched.
export function healthDigits(s){
  return s.replace(/[\u0660-\u0669\u06f0-\u06f9\u0966-\u096f\uff10-\uff19]/g, c => {
    const n = c.charCodeAt(0);
    return String(n >= 0x966 && n <= 0x96f ? n - 0x966 : n % 16);
  }).replace(/\u066b/g, ".").replace(/\u066c/g, ",");
}
function validTime(y, mo, d, h, m, sec){
  return mo >= 0 && mo < 12 && d >= 1 && d <= new Date(Date.UTC(y, mo + 1, 0)).getUTCDate() && h < 24 && m < 60 && sec < 60;
}
export function parseWhen(raw, tz){
  const s = healthDigits(String(raw == null ? "" : raw)).trim().replace(/ | /g, " ");
  if (!s || s.length > 60) return null;
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i);
  if (m){
    const [, y, mo, d, h, mi, se, z] = m;
    if (!validTime(+y, +mo - 1, +d, +h, +mi, +(se || 0))) return null;
    /* Dec 22: "...Z" is a moment in UTC, not a member who lives there: the iPhone app writes every time that way. Read as an offset
       of 0 it saved a 10:09 AM ride as 3:09 PM and put evening workouts on the next day, so the same ride from the ring was a second
       workout. The day and clock time come from the member's time zone at that moment (daylight saving included). */
    if (/^z$/i.test(z || "")){ const ms = Date.UTC(+y, +mo - 1, +d, +h, +mi, +(se || 0)); return isFinite(ms) ? {ms, off: tzOffset(tz, ms)} : null; }
    if (z){
      if (+z.slice(1, 3) > 23 || +z.slice(-2) > 59) return null;
      const off = (z[0] === "-" ? -1 : 1) * (+z.slice(1, 3) * 60 + +z.slice(-2));
      const ms = Date.UTC(+y, +mo - 1, +d, +h, +mi, +(se || 0)) - off * 60000;
      return isFinite(ms) ? {ms, off} : null;
    }
    const r = fromWall(+y, +mo - 1, +d, +h, +mi, +(se || 0), tz); return isFinite(r.ms) ? r : null;
  }
  // "Dec 5, 2026 at 11:41 PM" / "Dec 5, 2026, 11:41 PM" / "December 5, 2026 at 23:41"
  m = s.match(/^([A-Za-z]{3,9})\.? (\d{1,2}),? (\d{4})(?:,| at)? (\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (m){
    const mo = MON[m[1].slice(0, 4).toLowerCase()] ?? MON[m[1].slice(0, 3).toLowerCase()]; if (mo == null) return null;
    if (!validTime(+m[3], mo, +m[2], +m[4], +m[5], +(m[6] || 0)) || (m[7] && (+m[4] < 1 || +m[4] > 12))) return null;
    let h = +m[4]; if (m[7]){ h = h % 12 + (/pm/i.test(m[7]) ? 12 : 0); }
    const r = fromWall(+m[3], mo, +m[2], h, +m[5], +(m[6] || 0), tz); return isFinite(r.ms) ? r : null;
  }
  return null;
}
const pad = n => String(n).padStart(2, "0");
// the member's local day / local "YYYY-MM-DDTHH:MM" for a moment, using the offset the phone gave
export const localDay = (w, plusMs = 0) => new Date(w.ms + plusMs + w.off * 60000).toISOString().slice(0, 10);
export const localStamp = w => new Date(w.ms + w.off * 60000).toISOString().slice(0, 16);

// "61 ms" -> 61, "52 count/min" -> 52, "5,2 km" -> 5.2, "12,034" -> 12034
export function num(raw){
  const t = healthDigits(String(raw == null ? "" : raw)).replace(/(\d),(\d{3})(?!\d)/g, "$1$2").replace(",", ".");
  const m = t.match(/-?\d+(\.\d+)?/); return m ? Number(m[0]) : NaN;
}
// duration text -> minutes ("1:02:03", "45 min", "1 hr 5 min", "3725" seconds when large)
export function minutesOf(raw){
  const s = healthDigits(String(raw == null ? "" : raw)).trim(); if (!s) return NaN;
  const c = s.match(/^(\d+):(\d{2})(?::(\d{2}))?$/); if (c) return c[3] ? +c[1] * 60 + +c[2] + +c[3] / 60 : +c[1] + +c[2] / 60;
  const h = s.match(/(\d+(?:[.,]\d+)?)\s*(?:h|hr|hrs|hour|hours)\b/i), m = s.match(/(\d+(?:[.,]\d+)?)\s*(?:m|min|mins|minute|minutes)\b/i), sec = s.match(/(\d+(?:[.,]\d+)?)\s*(?:s|sec|secs|second|seconds)\b/i);
  const n = x => Number(x[1].replace(",", "."));
  if (h || m || sec) return (h ? n(h) * 60 : 0) + (m ? n(m) : 0) + (sec ? n(sec) / 60 : 0);
  const v = num(s); return isNaN(v) ? NaN : v > 600 ? v / 60 : v;   // a bare number: seconds when large, else minutes
}
// distance text -> miles
export function milesOf(raw){
  const s = healthDigits(String(raw == null ? "" : raw)), v = num(s); if (isNaN(v)) return NaN;
  return /\bkm\b|kilomet/i.test(s) ? v / 1.609344 : /\bm\b|met(er|re)s?\b/i.test(s) && !/mi/i.test(s) ? v / 1609.344 : /yd|yard/i.test(s) ? v / 1760 : v;
}
// a kind's items in either shape -> list of plain objects
const field = v => typeof v === "string" || typeof v === "number" ? String(v) : "";
function rows(x){
  if (!x) return [];
  if (Array.isArray(x)) return x.slice(0, MAX_ITEMS).map(r => r && typeof r === "object" ? r : {value: r});
  if (typeof x !== "object") return [];
  const keys = Object.keys(x).slice(0, 20), cols = {}; let n = 0;
  for (const k of keys){ const v = x[k]; cols[k] = Array.isArray(v) ? v.map(field) : field(v).split(/\r?\n/); n = Math.max(n, cols[k].length); }
  /* a line that is blank in every column is no item at all (Dec 9): a 6-hour window with no samples sends each column as an
     empty string, and reading that as one unreadable item made the post "not ok" and stopped the Shortcut's loop */
  const out = []; for (let i = 0; i < Math.min(n, MAX_ITEMS); i++){ const r = {}; for (const k of keys) r[k] = cols[k][i] ?? ""; if (keys.some(k => field(r[k]).trim() !== "")) out.push(r); } return out;
}
const pick = (r, ...ks) => { for (const k of ks){ if (r[k] != null && field(r[k]).trim() !== "") return field(r[k]).trim(); } return ""; };
async function sha(s){ return [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, "0")).join("").slice(0, 32); }
// Apple's UUID when sent (exactly 36 chars, hex and dashes), else a stable hash of what makes the sample itself
async function uidOf(kind, r, parts){
  const u = pick(r, "uuid", "UUID", "id"); if (/^[0-9a-f-]{32,36}$/i.test(u)) return kind + ":" + u.toLowerCase();
  return kind + "#" + await sha(kind + "|" + parts.join("|"));
}

/* the whole post -> {samples, workouts, skipped, counts}. Never throws on bad items: each one is skipped with a reason. */
export async function normalize(b, tz){
  const skipped = {}, skip = (k, why) => { const key = k + ": " + why; skipped[key] = (skipped[key] || 0) + 1; };
  const now = Date.now(), oldest = now - MAX_AGE_DAYS * 864e5, newest = now + 36e5 * 14;
  const inRange = w => w.ms >= oldest && w.ms <= newest;
  const samples = [], workouts = [];
  for (const r of rows(b.sleep)){
    const a = parseWhen(pick(r, "start", "startDate", "start_date"), tz), z = parseWhen(pick(r, "end", "endDate", "end_date"), tz);
    if (!a || !z){ skip("sleep", "date not readable"); continue; }
    if (z.ms <= a.ms || z.ms - a.ms > 16 * 36e5){ skip("sleep", "times out of order"); continue; }
    if (!inRange(z)){ skip("sleep", "older than 400 days"); continue; }
    const stage = pick(r, "value", "stage", "Value").replace(/^HKCategoryValueSleepAnalysis/i, "");
    const kind = ASLEEP.test(stage) ? "asleep" : INBED.test(stage) || !stage ? "inbed" : stage === "2" || /awake/i.test(stage) ? null : "asleep";
    if (!kind){ skip("sleep", "awake time"); continue; }
    // the night counts for the morning it ended (an end before 6 PM is that day; later, the next day)
    samples.push({uid: await uidOf("sleep", r, [a.ms, z.ms, stage, pick(r, "source")]), kind: "sleep", date: localDay(z, 6 * 36e5), t0: new Date(a.ms).toISOString(), t1: new Date(z.ms).toISOString(), value: null, stage: kind});
  }
  for (const [kind, lo, hi] of [["hrv", 5, 300], ["rhr", 25, 150]]){
    for (const r of rows(b[kind])){
      const w = parseWhen(pick(r, "date", "start", "startDate", "end"), tz), v = num(pick(r, "value", "Value"));
      if (!w){ skip(kind, "date not readable"); continue; }
      if (!(v >= lo && v <= hi)){ skip(kind, "value out of range"); continue; }
      if (!inRange(w)){ skip(kind, "older than 400 days"); continue; }
      samples.push({uid: await uidOf(kind, r, [w.ms, v, pick(r, "source")]), kind, date: localDay(w), t0: new Date(w.ms).toISOString(), t1: null, value: v, stage: null});
    }
  }
  for (const r of rows(b.workouts)){
    const a = parseWhen(pick(r, "start", "startDate", "start_date"), tz), z = parseWhen(pick(r, "end", "endDate"), tz);
    if (!a){ skip("workouts", "date not readable"); continue; }
    if (!inRange(a)){ skip("workouts", "older than 400 days"); continue; }
    let min = minutesOf(pick(r, "duration", "Duration")); if (!(min > 0) && z && z.ms > a.ms) min = (z.ms - a.ms) / 60000;
    if (!(min > 0 && min <= 24 * 60)){ skip("workouts", "no duration"); continue; }
    const type = pick(r, "type", "Type", "activity", "name");
    const mi = milesOf(pick(r, "distance", "Distance")), cal = num(pick(r, "energy", "calories", "Energy", "active_energy")), hr = num(pick(r, "hr", "avg_hr", "heart_rate"));
    const mhr = num(pick(r, "max_hr", "maxHr", "hr_max")), up = Number(field(r.up));
    workouts.push({uid: await uidOf("workout", r, [a.ms, Math.round(min), type]), date: localDay(a), start_local: localStamp(a), utc: new Date(a.ms).toISOString().slice(0, 16), type: wType(type), name: wName(type),
      mi: mi > 0 && mi < 400 ? Math.round(mi * 100) / 100 : 0, minutes: Math.round(min), cal: cal > 0 && cal < 20000 ? Math.round(/kj/i.test(pick(r, "energy", "calories")) ? cal / 4.184 : cal) : 0,
      avg_hr: hr >= 30 && hr <= 230 ? Math.round(hr) : 0, max_hr: mhr >= 30 && mhr <= 230 ? Math.round(mhr) : 0, sport: type.slice(0, 30), origin: originOf([pick(r, "source_id"), pick(r, "source", "Source")].join(" ")), via_strava: /strava/i.test(String(pick(r, "source") || "")),
      elev_ft: up > 0 && up < 9000 ? Math.round(up * 3.281) : 0, stats: appleStats({...r, dev: field(r.dev)}, min),   // Dec 22: climb, pool length, heart rate over time (api/act_stats.mjs)
      route: Array.isArray(r.route) ? r.route : null});   // Dec 21: the workout's own points, checked by api/track.mjs before anything is stored
  }
  return {samples, workouts, skipped};
}
export const wType = t => /run|jog/i.test(t) ? "run" : /cycl|bik|ride|spin/i.test(t) ? "bike" : /swim/i.test(t) ? "swim" : /strength|weight|lift|functional|hiit|cross[ _]?(train|fit)|gym|core|bootcamp|high[ _]?intensity/i.test(t) ? "lift" : "other";
const wName = t => { const s = String(t || "").replace(/^HKWorkoutActivityType/i, "").replace(/([a-z])([A-Z])/g, "$1 $2").trim(); return (s ? s.charAt(0).toUpperCase() + s.slice(1) : "Workout").slice(0, 60); };

// De-duplicate native Apple HealthKit workouts against existing Garmin / Strava / tracker entries:
// same start time within 5 minutes and similar duration = same workout.
export function sameHealthKitWorkout(a, b){
  if (a.date !== b.date) return false;
  // Dec 22: "other" from a ring next to a named kind from the watch, same start time: one workout (see sameWorkout, devices.mjs)
  const typeCompat = a.type === b.type || ((a.type === "other" || b.type === "other") && a.start_local && b.start_local && a.source !== "strava" && b.source !== "strava") || (a.type === "walk" && b.type === "other") || (a.type === "other" && b.type === "walk");
  if (!typeCompat) return false;
  if (a.mi > 0 && b.mi > 0 && Math.abs(a.mi - b.mi) > Math.max(0.2, 0.10 * Math.max(a.mi, b.mi))) return false;
  const ma = a.minutes || 0, mb = b.minutes || 0;
  if (a.start_local && b.start_local){
    const d = Math.abs(Date.parse(String(a.start_local).slice(0, 16) + "Z") - Date.parse(String(b.start_local).slice(0, 16) + "Z"));
    if (isFinite(d)) return d <= 5 * 60e3 && Math.abs(ma - mb) <= Math.max(5, 0.25 * Math.max(ma, mb));
  }
  return Math.abs(ma - mb) <= 3;
}

/* An Apple Health workout already saved under another id: the Shortcut and the iPhone app name the same workout differently, and two
   apps can each write a copy to Apple Health. Same start to the minute and same length (1 min). Rows saved before Dec 22 can carry the
   UTC clock, so a new copy is checked against that too. Nothing already saved is changed. */
export const sameAppleCopy = (a, w) => a.source === "apple" && a.ext_id !== w.uid && !!a.start_local && [w.start_local, w.utc].includes(String(a.start_local).slice(0, 16)) &&
  Math.abs((a.minutes || 0) - (w.minutes || 0)) <= 1 && (a.type === w.type || a.type === "other" || w.type === "other");

/* Copies of one Apple Health workout saved before the Dec 22 fix (Dec 23, 2026; Matthew: "Yes, hide the repeats"). They count and show
   once: this picks which rows a member sees and touches nothing stored. One workout = both from Apple Health, the same start (a minute
   apart at most, and only when longer than 5 minutes), one kind (or one of them just "other"), and the same length to the minute or the
   same distance (a watch's moving time beside an app's full time). Anything less sure stays: two workouts on one day are both real.
   Shown: the copy the member wrote on, then one with a distance, a named kind, a heart rate, a coach note, then the first saved. */
const startMin = a => Date.parse(String(a.start_local || "").slice(0, 16) + "Z") / 60e3;
const kindOf = a => a.src_type || a.type;   // the kind it came with: a member changing it on one copy doesn't bring the others back
const oneAppleWorkout = (a, b) => {
  const d = Math.abs(startMin(a) - startMin(b)), m = a.minutes || 0, n = b.minutes || 0, x = kindOf(a), y = kindOf(b);
  return (d === 0 || (d === 1 && Math.min(m, n) > 5)) && (x === y || x === "other" || y === "other") &&
    (Math.abs(m - n) <= 1 || (a.mi > 0 && b.mi > 0 && Math.abs(a.mi - b.mi) <= 0.05));
};
const written = a => !!(a.src_name || a.src_type || a.rpe || a.descr || a.tag || a.note || a.gear_id || (a.said && !a.said_auto));
/* One workout recorded by two devices (Dec 29, 2026; a member saw every run twice, so a day's miles doubled). A WHOOP or Oura copy has the
   same start as the Garmin one but often not its length or distance (62 against 84 minutes for one run), so the checks on arrival keep
   both. One body does one thing at a time: the same kind, begun within 3 minutes on two different sources, is one workout. Kept apart: two
   from one source, anything typed in by hand, workouts of 5 minutes or less, and lengths or distances that are far apart. The copy the
   member wrote on is shown, then Garmin's, then one with a distance. Nothing stored changes: both rows stay. */
const twinOf = (a, b) => {
  const m = a.minutes || 0, n = b.minutes || 0, x = kindOf(a), y = kindOf(b), far = a.mi >= .1 && b.mi >= .1 && Math.min(a.mi, b.mi) < Math.max(a.mi, b.mi) * .75;
  return a.source !== b.source && Math.abs(startMin(a) - startMin(b)) <= 3 && Math.min(m, n) > 5 && Math.min(m, n) >= Math.max(m, n) * .5 && !far &&
    (x === y || ((x === "other" || y === "other") && a.source !== "strava" && b.source !== "strava"));
};
function hideTwins(rows){
  const at = new Map(), hidden = new Set();
  rows.forEach((a, i) => { const t = startMin(a); if (Number.isFinite(t) && a.source && a.source !== "manual") at.set(t, [...(at.get(t) || []), i]); });
  if (at.size < 1) return rows;
  const rank = a => [written(a), a.source === "garmin", a.mi >= .1, a.source !== "strava", kindOf(a) !== "other", a.avg_hr > 0, !!a.noted].reduce((v, x) => v * 2 + (x ? 1 : 0), 0);
  const order = [...at.values()].flat().map(i => [i, rank(rows[i])]).sort((x, y) => y[1] - x[1] || x[0] - y[0]);
  for (const [i] of order){
    if (hidden.has(i)) continue;
    const a = rows[i], t = startMin(a), took = new Set();   // at most one copy from each other source, the closest start first
    for (const d of [0, -1, 1, -2, 2, -3, 3]) for (const j of at.get(t + d) || [])
      if (j !== i && !hidden.has(j) && !took.has(rows[j].source) && twinOf(a, rows[j])){ hidden.add(j); took.add(rows[j].source); }
  }
  return hidden.size ? rows.filter((a, i) => !hidden.has(i)) : rows;
}
/* The same workout, hours apart (Jan 1, 2027; a member who travelled saw about 20 workouts twice). Apple Health gives a moment, not a clock
   time, so it is written in the time zone of the phone when it synced; Garmin, WHOOP and Oura give the clock where the workout was done.
   After a trip the two copies sit exactly 2, 3 or 11 hours apart (and 5 for New York rows saved on the UTC clock before Dec 22). One such pair could be chance, so a pair counts only when the same gap
   joins at least two workouts within 4 days: same kind, same length to the minute, distances that agree, a gap of whole half hours up to
   14 hours. Strava's copies and anything typed in by hand are left alone. Nothing stored changes. */
const SHIFT_MAX = 14 * 60, SHIFT_DAYS = 4 * 1440;
function hideShifted(rows){
  const at = new Map(), pairs = new Map(), hidden = new Set(), lost = new Set();
  rows.forEach((b, j) => { const t = startMin(b); if (Number.isFinite(t) && b.source && !["apple", "manual", "strava"].includes(b.source)) at.set(t, [...(at.get(t) || []), j]); });
  if (!at.size) return rows;
  const same = (a, b) => { const m = a.minutes || 0, n = b.minutes || 0, x = kindOf(a), y = kindOf(b);
    return Math.min(m, n) > 5 && Math.abs(m - n) <= 1 && (x === y || x === "other" || y === "other") && !(a.mi >= .1 && b.mi >= .1 && Math.abs(a.mi - b.mi) > Math.max(.05, a.mi * .03)); };
  rows.forEach((a, i) => { const t = startMin(a); if (a.source !== "apple" || !Number.isFinite(t)) return;
    for (let s = -SHIFT_MAX; s <= SHIFT_MAX; s += 30) if (s) for (const j of at.get(t + s) || []) if (same(a, rows[j])) pairs.set(s, [...(pairs.get(s) || []), {i, j, t}]); });
  const rank = a => [written(a), a.source === "garmin", a.mi >= .1, a.source !== "apple"].reduce((v, x) => v * 2 + (x ? 1 : 0), 0);
  // the gap that joins the most workouts first; each copy is used once
  for (const list of [...pairs.values()].sort((x, y) => y.length - x.length)) for (const p of list){
    if (lost.has(p.i) || lost.has(p.j) || !list.some(q => q.i !== p.i && q.j !== p.j && Math.abs(q.t - p.t) <= SHIFT_DAYS)) continue;
    lost.add(p.i); lost.add(p.j); hidden.add(rank(rows[p.i]) > rank(rows[p.j]) ? p.j : p.i);
  }
  return hidden.size ? rows.filter((a, i) => !hidden.has(i)) : rows;
}
export function hideCopies(rows){
  const near = new Map(), groups = new Set(), hidden = new Set();   // near: start minute -> the rows that began then
  rows.forEach((a, i) => {
    const t = startMin(a); if (a.source !== "apple" || !Number.isFinite(t)) return;
    const g = {ids: [i]}; groups.add(g);
    for (const o of [t - 1, t, t + 1].flatMap(m => near.get(m) || [])) if (o.g !== g && oneAppleWorkout(rows[o.i], a)){
      const old = o.g; groups.delete(old); g.ids.push(...old.ids);   // a row can join up two groups
      [t - 2, t - 1, t, t + 1, t + 2].forEach(m => (near.get(m) || []).forEach(x => { if (x.g === old) x.g = g; }));
    }
    near.set(t, [...(near.get(t) || []), {i, g}]);
  });
  const rank = a => [written(a), a.mi > 0, kindOf(a) !== "other", a.avg_hr > 0, !!a.noted].reduce((v, x) => v * 2 + (x ? 1 : 0), 0);
  for (const {ids: g} of groups) if (g.length > 1){
    const keep = g.sort((x, y) => x - y).reduce((k, j) => rank(rows[j]) > rank(rows[k]) ? j : k);
    g.forEach(j => { if (j !== keep) hidden.add(j); });
  }
  return hideShifted(hideTwins(rows.filter((a, i) => !hidden.has(i)))).map(({noted, ...a}) => a);
}

/* one day's numbers from every sample stored for it. Sleep: the asleep stretches joined, so a watch and a phone that both
   wrote the same night are not counted twice; only "in bed" when the night has no asleep stages at all. */
export function dayNumbers(list){
  const out = {}, sleep = list.filter(s => s.kind === "sleep");
  const join = arr => { const iv = arr.map(s => [Date.parse(s.t0), Date.parse(s.t1)]).filter(x => x[1] > x[0]).sort((a, b) => a[0] - b[0]); let tot = 0, cur = null;
    for (const x of iv){ if (!cur || x[0] > cur[1]){ if (cur) tot += cur[1] - cur[0]; cur = [...x]; } else cur[1] = Math.max(cur[1], x[1]); } if (cur) tot += cur[1] - cur[0]; return tot / 36e5; };
  if (sleep.length){ const asl = sleep.filter(s => s.stage === "asleep"), h = join(asl.length ? asl : sleep); if (h >= 1 && h <= 16) out.sleep_h = Math.round(h * 100) / 100; }
  for (const k of ["hrv", "rhr"]){ const v = list.filter(s => s.kind === k).map(s => s.value); if (v.length) out[k] = Math.round(v.reduce((a, b) => a + b, 0) / v.length); }
  return out;
}
