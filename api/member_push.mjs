// Member notifications: the daily budget and the copy of the new pushes (Dec 11, 2026, owner approved the plan).
// Pure functions of the plan, the member's settings and the clock, so tests/watch_autodone.mjs can check them without a
// server. plan.js (HP) and units.js (HU) must be loaded first, as api/worker.js does.
//
// Budget, shared by every member reminder push (api/worker.js memberPush). Jan 1, 2027 (Boss's yes to the notification plan): the
// morning message has its own place, and everything else shares ONE more a day, so at most 2 a member's local day (3 from Dec 18 to
// then). Never the same kind twice a day, none in quiet hours (22:00 to 07:00 member-local; a member whose morning reminder is
// earlier than 07:00, or whose bedtime is after 21:45, keeps the time they picked; the morning check-in follows the night itself and
// may go from 05:00, api/morning.mjs). The one later message goes to what matters most that day: a push waits only for a
// higher-ranked one that really has something to say today (laterDue), never for one that only might. Ranks: their own Day 1 time,
// the evening reminder, Sunday's recap, the first workout, "Pick up from here" and the one connect reminder > a watch that stopped
// syncing > food > stress > bedtime.
// Beside the budget: the note when a workout arrives (an answer to their own workout, 2 a day, NOTES_PER_DAY), news from friends and
// clubs (3 a day, api/community.mjs), "Fast done" (their own timer), Strava reconnect and Strava spot alerts, the "Notifications are
// on" test, and every push to the owner (sign-ups, reports).
import { swimOf, swimWords } from "./swims.mjs";
import { weekTotals } from "./push_week.mjs";
const HP = () => globalThis.HP;
const HU = () => globalThis.HU;
export const MAX_PER_DAY = 2, NOTES_PER_DAY = 2, QUIET_FROM = "22:00", QUIET_TO = "07:00", EVENING_AT = "18:00";
export const PUSH_RANK = {morning: 0, day1: 1, evening: 1, recap: 1, first: 1, pickup: 1, connect: 1, gquiet: 2, dquiet: 2, food: 3, stress: 4, bed: 5};
export const MEMBER_KINDS = Object.keys(PUSH_RANK);
const rank = k => PUSH_RANK[k] || 6;
const mins = hm => +String(hm).slice(0, 2) * 60 + +String(hm).slice(3, 5);
const hmOf = m => { m = ((m % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); };
const okHm = x => /^([01]\d|2[0-3]):[0-5]\d$/.test(x || "");

/** Quiet hours for this member: 22:00-07:00, opened up for their own chosen morning (earlier) and bedtime (later). */
export function quietWindow(st = {}){
  const from = okHm(st.bedtime) && st.bedtime >= "12:00" && hmOf(mins(st.bedtime) + 15) > QUIET_FROM && st.bedtime < "23:45" ? hmOf(mins(st.bedtime) + 15) : QUIET_FROM;
  const to = okHm(st.morning) && st.morning < QUIET_TO ? st.morning : QUIET_TO;
  return {from, to};
}
export const isQuiet = (hm, st) => { const q = quietWindow(st); return hm >= q.from || hm < q.to; };

/** The budget decision for one push: {ok, why}. sent = kinds already pushed to this member today; due = kinds that really have
    something to say later today (laterDue). */
export function budgetCheck({kind, hm, st = {}, sent = [], due = []}){
  if (kind === "morning" ? hm < "05:00" : isQuiet(hm, st)) return {ok: false, why: "quiet"};
  if (sent.includes(kind)) return {ok: false, why: "repeat"};
  if (sent.includes("connect")) return {ok: false, why: "full"};   // the one reminder to connect (api/connect_ask.mjs) has its day to itself
  if (kind === "morning") return {ok: true};
  if (sent.some(k => k !== "morning")) return {ok: false, why: "full"};
  if (due.some(k => k !== kind && rank(k) < rank(kind))) return {ok: false, why: "reserved"};
  return {ok: true};
}
/** What the 18:00 message will really have to say today: ["recap"], ["evening"] or []. U = the loaded member, muted = eveningMuted(). */
export function laterDue({U, st = {}, L, eveningAt = EVENING_AT, muted = false}){
  if (!U || !U.plan || L.hm >= hmOf(mins(eveningAt) + 15) || HP().pauseOn(U.plan, L.date)) return [];
  if (L.weekday === "Sun" && st.n_recap !== false) return recapCopy(U.plan, U.acts, L.date, U.done, st.units_pref, U.joined) ? ["recap"] : [];
  return st.n_evening !== false && !muted && eveningCopy(U.plan, U.acts, L.date, U.done, st.units_pref) ? ["evening"] : [];
}
/** The evening reminder goes quiet after two in a row that changed nothing, until they train again. days = the days it went out. */
export function eveningMuted(days, acts, doneKeys){
  const two = [...(days || [])].sort().slice(-2); if (two.length < 2) return false;
  return !(acts || []).some(a => a.date >= two[0]) && ![...doneKeys].some(k => k.slice(0, 10) >= two[0]);
}

/** The day a member joined, where they live. users.created is UTC: read as it stands, someone in Australia who joined on Tuesday
    morning joined on "Monday", and was told that Monday's workout got away. */
export function joinDay(created, tz){
  const c = String(created || ""), t = Date.parse(c.replace(" ", "T").replace(/([^Z])$/, "$1Z"));
  if (isNaN(t)) return c.slice(0, 10);
  return new Intl.DateTimeFormat("en-CA", {timeZone: tz || "America/New_York", year: "numeric", month: "2-digit", day: "2-digit"}).format(new Date(t));
}

/* ---------- copy ---------- */
/** Dec 26 (Boss's yes): an Oura or WHOOP link that needs a new sign-in, in the same words as the Strava and Garmin notices */
export const DEVICE_NOTICES = {oura: "Oura", whoop: "WHOOP"};
export const deviceOff = id => DEVICE_NOTICES[id] ? {title: "Reconnect " + DEVICE_NOTICES[id], body: "Your sleep and recovery stopped coming in. Sign in again to fix it.", tag: id + "-reconnect", url: "./#go=set-watch"} : null;
const lowerFirst = t => /^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t;
/** "Easy run · 3 mi" -> "easy 3 mi run"; "Strength · upper body" -> "upper body strength session"; else "fartlek (4 mi)" */
export function sessionPhrase(s, units){
  const t = String(s && s.title || "workout").trim();
  let m, out;
  if ((m = t.match(/^(.+?)\s+run\s*·\s*([\d.]+\s*(?:mi|km))$/i))) out = lowerFirst(m[1]) + " " + m[2] + " run";
  else if ((m = t.match(/^Strength\s*·\s*(.+)$/i))){ const ps = m[1].split(/\s*·\s*/), light = ps.length > 1 && /^light$/i.test(ps[ps.length - 1]);
    out = (light ? "light " + ps.slice(0, -1).join(" ") : ps.join(" ")) + " strength session"; }
  else if ((m = t.match(/^(.+?)\s*·\s*(.+)$/))) out = lowerFirst(m[1]) + " (" + m[2] + ")";
  else out = lowerFirst(t);
  return HU() ? HU().text(out, units) : out;
}
/** Sessions of `date` still open: planned, not skipped, no done row, no matched synced workout, and nothing else done instead
    (HP.insteadOf, Dec 22: someone who did yoga on a lift day is not told the day got away). */
export function openSessions(plan, acts, date, doneKeys){
  const H = HP(), day = H.dayOf(plan, date); if (!day || !day.sessions.length || day.paused) return [];
  if (H.preStart(plan, date) || H.pauseOn(plan, date)) return [];
  const m = H.dayMatches(plan, acts, date), other = {...H.insteadOf(plan, acts, date), ...H.optionalOn(plan, acts, date)};
  return day.sessions.map((s, i) => ({s, i})).filter(({s, i}) => !s.skipped && !doneKeys.has(date + "-" + i) && !m[i] && !other[i]);
}
/* ---------- the look (Dec 21, 2026) ----------
   Matthew, Dec 21: "I want to make sure all notifications look nice, smooth, and aesthetic. Maybe like Whoop and Oura and
   Runna combined." He picked the WHOOP style: two short lines that read at a glance on the lock screen, e.g.
   "Full body · 62 min" / "Logged. Easy 8.5 mi tomorrow." So every member notification follows these rules:
   - title: what it's about, plus its one number when there is one ("Easy run · 4.2 mi", "Readiness 82 · Green light"),
     at most TITLE_MAX characters
   - body: one short line, at most BODY_MAX characters (two lines on an iPhone lock screen), no line breaks
   - no emoji, no "Tap to ..." filler, no internal words (verdict codes, "check: ok"), nothing cut off
   - tapping it opens the screen it talks about (tests/notif_links.mjs, tests/notif_copy.mjs) */
export const TITLE_MAX = 34, BODY_MAX = 90;
const cap1 = t => t ? t[0].toUpperCase() + t.slice(1) : t;
/** Last safety net: one line, trimmed at a word with no ellipsis (the copy is written to fit, so this rarely bites). */
export function fit(t, n){
  t = String(t || "").replace(/\s*\n+\s*/g, " ").replace(/\s+/g, " ").trim();
  if (t.length <= n) return t;
  const cut = t.slice(0, n + 1).replace(/[\s,;:·–-]+\S*$/, "").replace(/[\s,;:·–-]+$/, "");
  return cut || t.slice(0, n).trim();
}
export const tidy = m => ({...m, title: fit(m.title, TITLE_MAX), body: fit(m.body, BODY_MAX)});
/** A session's short name: "Strength · Full body · light" -> "Full body", "Easy run · 3 mi" -> "Easy run", "Long run 10 mi" -> "Long run". */
export function shortName(t){
  t = String(t || "").trim(); let m;
  if ((m = t.match(/^Strength\s*·\s*([^·]+)/i))) t = m[1].trim();
  else t = t.replace(/^\d+\s*×.*\brace effort\b.*$/i, "Race-effort reps").split(/\s*·\s*/)[0].replace(/\s+[\d.]+\s*(mi|km|min|yd|m)\b.*$/i, "").replace(/\s+with\s.*$/i, "").replace(/\s*\(.*\)\s*$/, "").trim();
  return fit(cap1(t || "Workout"), 22);
}
/* Dec 29 (Matthew: "for notifications after workouts let's have the pace there like @10:35/mile for example. And figure out the
   different ways for different sports to bring the one main thing into it"): run = distance and pace, ride = distance and speed,
   swim = distance and pace per 100 without rest, strength = weight lifted (else sets), HYROX = the time, walk or hike = distance
   and time, anything else = minutes. In the member's units. A number that is missing or can't be right is left out. */
const between = (v, lo, hi) => v >= lo && v <= hi;
const clock = s => { s = Math.round(s); const p = n => String(n).padStart(2, "0"), h = Math.floor(s / 3600); return (h ? h + ":" + p(Math.floor(s / 60) % 60) : Math.floor(s / 60)) + ":" + p(s % 60); };
const long = m => m < 90 ? Math.round(m) + " min" : hm2(m);
// seconds: the laps' own (what the app shows), else the watch's (a.secs, api/worker.js), else the whole minutes we keep
function secsOf(a){ const m = a.minutes * 60, l = HP().runSecs(a); return l !== m ? l : between(a.secs, m - 60, m + 60) ? a.secs : m; }
/** "10 mi @10:35/mi", "22 mi @17.4 mph", "1,500 yd @1:52/100 yd", "12,400 lb", "38 min". Extras on a, all optional: secs, swim_x
    (api/swims.mjs), lifted {lb, sets}. */
export function mainNumber(name, a, units){
  if (!a) return "";
  const U = HU(), kind = HP().kindOf(a), min = +a.minutes > 0 ? +a.minutes : 0, mi = +a.mi >= .05 ? +a.mi : 0, own = [a.name, a.src_name, a.tag, a.sport].join(" ");
  if (a.type !== "run" && (/hyrox/i.test(own) || /hyrox/i.test(name || "")) && !/strength/i.test(name || "")) return a.secs > 0 && between(a.secs, min * 60 - 60, min * 60 + 60) ? clock(a.secs) : min ? long(min) : "";
  if (kind === "swim" && mi){
    const f = swimOf(a, a.swim_x), w = swimWords(a, a.swim_x, units), per = f.sec * 91.44 / f.m;
    return w.distance + (between(per, 45, 420) ? " @" + w.pace : "");
  }
  if ((kind === "run" || kind === "bike") && mi){
    const s = min ? secsOf(a) : 0, pace = s / mi, mph = s ? mi / s * 3600 : 0;
    return U.distStr(mi, units) + (kind === "run" ? between(pace, 180, 1800) ? " @" + U.paceStr(pace, units) : "" : between(mph, 3, 45) ? " @" + U.speedStr(mph, units) : "");
  }
  if (kind === "lift" && a.lifted){
    if (a.lifted.lb > 0) return U.weight(a.lifted.lb, units, 0).toLocaleString("en-US") + " " + U.wu(units);
    if (a.lifted.sets > 0) return a.lifted.sets + (a.lifted.sets === 1 ? " set" : " sets");
  }
  if (mi && /^(Walk|Hike)$/.test(HP().sportOf(a).label)) return U.distStr(mi, units) + (min ? " · " + long(min) : "");
  return min ? long(min) : "";
}
/** lift_logs.each as stored -> [[lb, reps], ...], or null (every set the same, or nothing readable) */
export function liftEachOf(t){ if (!t) return null; try { const e = typeof t === "string" ? JSON.parse(t) : t; return Array.isArray(e) && e.length ? e : null; } catch(x){ return null; } }
/** One day's strength log -> {lb, sets}. A total only when every lift has what it needs, so it is never too low. */
export function liftedOf(rows){
  const r = (rows || []).flatMap(x => { const e = liftEachOf(x.each); return e ? e.map(([weight, reps]) => ({weight, reps, sets: 1})) : [x]; }), w = r.filter(x => x.weight > 0);   // sets that differed count one by one
  return {lb: w.length && w.every(x => x.reps > 0 && x.sets > 0) ? w.reduce((t, x) => t + x.weight * x.reps * x.sets, 0) : 0, sets: r.length && r.every(x => x.sets > 0) ? r.reduce((t, x) => t + x.sets, 0) : 0};
}
/** "Easy run · 10 mi @10:35/mi": the workout's name (the plan's, else the watch's) and its main number, never cut off: a name
    too long for the line loses its last word ("Technique swim" -> "Technique"), or gives way to the sport's ("Run"). */
export function workoutTitle(name, a, units){
  const num = mainNumber(name, a, units), room = TITLE_MAX - (num ? num.length + 3 : 0), short = HU() ? HU().text(shortName(name), units) : shortName(name);
  let t = short;
  if (t.length > room || (a && name === a.name && String(name || "").trim().length > 22)){
    const less = short.replace(/\s+(run|ride|swim)$/i, "").replace(/-pace$/i, " pace");
    t = a && name !== a.name && less.length <= room ? less : {run: "Run", bike: "Ride", swim: "Swim", lift: "Strength"}[HP().kindOf(a || {})] || fit(short, room);
  }
  return t + (num ? " · " + num : "");
}
/** "Easy 8.5 mi run tomorrow." / "Rest day tomorrow." from the planned sessions of a day (null = no plan that day). */
export function nextLine(sessions, units, when = "tomorrow"){
  if (!sessions) return "";
  const ss = sessions.filter(s => !s.skipped);
  if (!ss.length) return "Rest day " + when + ".";
  return cap1(dayPhrase(ss, units)) + " " + when + ".";
}
/** "easy 3 mi run + lift", "hill sprints, 4 mi": a day's first session, and a short word for a second one */
export function dayPhrase(sessions, units){
  const ss = (sessions || []).filter(s => !s.skipped); if (!ss.length) return "rest day";
  const p = sessionPhrase(ss[0], units).replace(/^(.+) \((.+)\)$/, "$1, $2");
  return p + (ss.length > 1 ? (ss[1].type === "lift" && ss[0].type !== "lift" ? " + lift" : " + 1 more") : "");
}
const VERDICT = {ok: "On target.", easy: "Came in fast.", hard: "Harder than planned."};
/** The notification right after a workout syncs (api/worker.js afterNewActivities). rv = its saved review (headline etc. are
    not used here: the AI's words stay in the app), next = the next day's planned sessions. Opens that workout's recap.
    week = the week so far, best = a new best (api/push_week.mjs), nextShort = the next day in fewer words. The parts that don't fit drop out. */
export function workoutPush({act, sessionTitle, verdict, askFeel, next, nextShort, week, best, units}){
  const lead = best || VERDICT[verdict] || "Logged.", w = week ? " " + week : "", ask = " How did it feel?";
  const body = firstFit(BODY_MAX, askFeel ? [lead + w + ask, lead + ask] : [lead + w + (next ? " " + next : ""), nextShort && lead + w + " " + nextShort, lead + w, lead + (next ? " " + next : ""), lead]);
  return tidy({title: workoutTitle(sessionTitle || act.name, act, units), body, tag: "run-" + act.id, url: "./#recap=" + encodeURIComponent(act.id)});
}
/** "Long run tomorrow.": nextLine without the numbers */
export const nextShort = (sessions, units, when = "tomorrow") => { const s = (sessions || []).filter(x => !x.skipped); return s.length ? sayName(s[0], units) + (s.length > 1 ? " + 1 more" : "") + " " + when + "." : ""; };
/** The Day 1 reminder (Dec 21, 2026; asked for in setup): today is the first planned workout on or after the start day and the
    member has never trained. null = nothing to say. joined = the sign-up day: older synced workouts don't count as training. */
export function day1Copy(plan, acts, today, doneKeys, st = {}, joined = ""){
  if (joined > today) joined = today;   // the sign-up stamp is UTC: an evening sign-up in the US reads as tomorrow
  const H = HP(); if (doneKeys.size || (acts || []).some(a => String(a.date || "") >= joined)) return null;
  const p = plan.profile || {}, from = [H.startOnOf(p), p.built, joined].filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x || "")).sort().pop() || today;
  let first = null; for (let k = 0; k < 21 && !first; k++){ const d = H.dayOf(plan, H.addDays(from, k)); if (d && !d.paused && d.sessions.some(s => !s.skipped)) first = d.date; }
  const open = first === today ? openSessions(plan, acts, today, doneKeys) : []; if (!open.length) return null;
  const h = +st.run_time.slice(0, 2);
  return tidy({title: "Day 1 at " + (h % 12 || 12) + ":" + st.run_time.slice(3) + (h < 12 ? " AM" : " PM"), body: cap1(dayPhrase(open.map(o => o.s), st.units_pref)) + ". Start it from Today.", tag: "day1-" + today, url: "./#today"});
}
/** The name a member would say: "Strength", "Long run", "Tempo run" */
const sayName = (s, units) => { const t = s.type === "lift" && !s.cls && /^strength\b/i.test(s.title || "") ? "Strength" : /^tempo$/i.test(shortName(s.title)) ? "Tempo run" : shortName(s.title); return HU() ? HU().text(t, units) : t; };
const sayLow = (s, units) => lowerFirst(sayName(s, units));
const sayAmount = (s, units) => s.cls ? "" : s.mi > 0 ? HU().distStr(s.mi, units) : s.yd > 0 ? HU().swimStr(s.yd, units) : s.type === "bike" && s.min > 0 ? long(s.min) : "";
const firstFit = (n, xs) => xs.find(x => x && x.length <= n) || xs[xs.length - 1];
/** Can the app's Move button take this whole day somewhere (canMove and missedDay in index.html)? */
function wholeDayMoves(plan, date, today, open){
  const H = HP(), day = H.dayOf(plan, date); if (!day || day.sessions.some(s => s.type === "race" || s.skipped) || open.length !== day.sessions.length) return false;
  for (let k = -7; k <= 7; k++){ const x = H.addDays(date, k), d = x > today && x !== date && H.dayOf(plan, x); if (d && !d.paused && !d.sessions.some(s => s.type === "race" || s.skipped)) return true; }
  return false;
}
/** 18:00 reminder: today has a planned workout that isn't done. It names it, and offers another day when the app can move it. Nothing
    on race day: nobody needs telling, and a race isn't moved. null = nothing to say. */
export function eveningCopy(plan, acts, today, doneKeys, units){
  const all = openSessions(plan, acts, today, doneKeys); if (!all.length || all.some(o => o.s.type === "race")) return null;
  const open = all.filter(o => !o.s.hurt && !o.s.ezOff && o.s.type !== "rest"); if (!open.length) return null;
  const moves = wholeDayMoves(plan, today, today, all), names = open.map(o => sayName(o.s, units)), amt = sayAmount(open[0].s, units), one = open.length === 1;
  const title = one ? firstFit(TITLE_MAX, [amt && names[0] + " · " + amt + " still open", names[0] + " · still open today", names[0] + " · still open", names[0] + " · open"]) : open.length + " workouts still open";
  const list = one ? "" : names.length === 2 ? names[0] + " and " + lowerFirst(names[1]) + ". " : "";
  const body = moves ? firstFit(BODY_MAX, [list + "No time today? You can move " + (one ? "it" : "them") + " to another day.", "No time today? You can move them to another day."]) : list + "There's still time today.";
  return tidy({title, body, tag: "evening-" + today, url: "./#today"});
}
/** Yesterday's planned workout when nothing was done that day and the app can still move it: the words for it, or "". */
export function missedName(plan, acts, yday, today, doneKeys, units, joined = ""){
  const H = HP(), p = plan.profile || {}; if (yday < joined || yday < (p.built || "") || (acts || []).some(a => a.date === yday && H.tooHard(plan, a))) return "";
  const open = openSessions(plan, acts, yday, doneKeys); if (!open.length || open.some(o => o.s.hurt || o.s.ezOff || o.s.type === "rest") || !wholeDayMoves(plan, yday, H.addDays(today, -1), open)) return "";
  return open.length === 1 ? sayLow(open[0].s, units) : open.length + " workouts";
}
/** Sunday 18:00: this week's done vs planned, and next week's key session (a race, else the long run, else the hardest
    session, else the longest). Opens Plan, where next week is. */
export function recapCopy(plan, acts, today, doneKeys, units, joined = "", stats = true){
  const H = HP(), mon = H.mondayOf(today);
  let planned = 0, done = 0;
  for (let k = 0; k < 7; k++){
    const d = H.addDays(mon, k), day = H.dayOf(plan, d); if (!day || day.paused || H.preStart(plan, d) || (joined && d < joined)) continue;
    const m = H.dayMatches(plan, acts, d);
    day.sessions.forEach((s, i) => { if (s.skipped) return; planned++; if (doneKeys.has(d + "-" + i) || m[i]) done++; });
  }
  let key = null;
  for (let k = 7; k < 14; k++){
    const d = H.addDays(mon, k), day = H.dayOf(plan, d); if (!day || H.preStart(plan, d)) continue;
    day.sessions.forEach(s => { if (s.skipped) return;
      const sc = (s.type === "long" ? 1000 : 0) + (H.isHard(s) ? 100 : 0) + (s.type !== "lift" ? s.mi || 0 : 0) + (s.type === "race" ? 5000 : 0);
      if (sc > 0 && (!key || sc > key.sc)) key = {s, d, sc}; });
  }
  if (!planned && !key) return null;
  const title = !planned ? "Your week is set" : done >= planned ? "Every workout done · " + done + " of " + planned : "Week · " + done + " of " + planned + " workouts done";
  // the week in numbers, and training time against last week when it's really up: what used to be a push of its own
  const sums = weekTotals(plan, acts, doneKeys, today, units), up = stats ? statsLine(acts, today) : null, amt = key && sayAmount(key.s, units), day = key && H.DAYF[H.dow(key.d)] + "'s ";
  const a = sums ? sums + ". " : "", u = up ? "Up " + up.pct + "% on last week. " : "", n = !key ? ["Next week is ready on Plan."] : key.s.type === "race" ? ["Next up: " + day + "race."] : [amt && "Next up: " + day + amt + " " + sayLow(key.s, units) + ".", "Next up: " + day + sayLow(key.s, units) + "."].filter(Boolean);
  const body = firstFit(BODY_MAX, [...n.map(x => a + u + x), ...n.map(x => a + x), ...n]);
  return {...tidy({title, body, tag: "recap-" + today, url: "./#plan"}), planned, done};
}
const KIND_WORD = {easy: "run", long: "long run", workout: "run", race: "race", bike: "ride", swim: "swim", walk: "walk", hyrox: "HYROX session", cardio: "workout", brick: "brick"};
/** The push after the server checked a session off from a synced workout. a = the activity, s = the planned session.
    Opens that workout's recap. */
export function loggedCopy(a, s, date, today, units, {week = "", best = ""} = {}){
  const H = HP(), lift = s.type === "lift" && !a.sub, add = lift && !(a.lifted && (a.lifted.lb > 0 || a.lifted.sets > 0));   // no weights to add after Pilates, or once they are in
  const body = date === today ? (add ? "Checked off from your watch. Add your weights." : "Checked off from your watch.")
    : H.DAYF[H.dow(date)] + "'s " + (lift ? "lift" : KIND_WORD[s.type] || "workout") + ", checked off from your watch.";
  return tidy({title: workoutTitle(s.title || a.name, a, units), body: best || week ? firstFit(BODY_MAX, [(best || "Logged.") + (week ? " " + week : "") + (add ? " Add your weights." : ""), (best || "Logged.") + (week ? " " + week : ""), best || body]) : body, tag: "logged-" + today, url: "./#recap=" + encodeURIComponent(a.id)});
}

/* ---------- food, bedtime, and a quiet week ---------- */
export const FOOD_AT = "12:30";
/** 12:30, nothing logged today, for someone who logs food: today's target and why it is what it is. Only on a rest day or once today's
    workout is done (before that, the workout comes first). lastLog = the last day they logged, nudges = food messages since then:
    after three that changed nothing it stops until they log again. cal = today's target as the app shows it, rest = a rest day's this week. */
export function foodCopy({sessions, cal, rest, lastLog, today, nudges = 0, units}){
  if (!(cal > 0) || !lastLog || lastLog < HP().addDays(today, -7) || lastLog >= today || nudges >= 3) return null;
  const ss = (sessions || []).filter(s => !s.skipped && s.type !== "rest"), top = ss.find(s => HP().isHard(s)) || ss[0], num = " · " + Math.round(cal).toLocaleString("en-US") + " cal", more = rest > 0 ? Math.round((cal - rest) / 10) * 10 : 0;
  const title = !top ? "Rest day" + num : firstFit(TITLE_MAX, [sayName(top, units) + " day" + num, "Training day" + num]);
  return tidy({title, body: (top && more >= 50 ? more.toLocaleString("en-US") + " more than a rest day. " : "") + "Nothing logged yet.", tag: "food-" + today, url: "./#food"});
}
/** Someone who has never logged food hears about it twice, a week apart, and never again. asked = times so far, last = the day of the last one. */
export function foodAsk({asked = 0, last = "", today}){
  return asked >= 2 || last && last > HP().addDays(today, -7) ? null : tidy({title: "Snap your lunch", body: "A photo of your plate logs the calories and macros.", tag: "food-" + today, url: "./#food"});
}
/** Bedtime: only the night before a long run, a hard workout or a race. avg = hours a night over the last 7 days, when known. */
export function bedCopy({sessions, avg, today, units}){
  const ss = (sessions || []).filter(s => !s.skipped && !s.hurt && !s.ezOff), s = ss.find(x => x.type === "race") || ss.find(x => x.type !== "walk" && HP().isHard(x)); if (!s) return null;
  const amt = s.type === "race" ? "" : sayAmount(s, units), n = s.type === "race" ? "Race" : sayName(s, units);
  return tidy({title: firstFit(TITLE_MAX, [amt && n + " tomorrow · " + amt, n + " tomorrow"]), body: "Aim for 7.5 h tonight." + (avg ? " You averaged " + avg.toFixed(1) + " h over the last 7 days." : ""), tag: "bed-" + today, url: "./#recovery"});
}
/** A week with nothing done: one message, then nothing until they're back. null = not in that week, or nothing ahead to start with.
    The app's "Pick up from here" card is what the tap opens. "Lighter" only when the plan really eased back (plan.adapt). */
export function pickupCopy(plan, acts, today, doneKeys, units){
  const H = HP(), last = [...(acts || []).map(a => a.date), ...[...doneKeys].map(k => k.slice(0, 10))].filter(d => d <= today).sort().pop(), gone = last && H.daysBetween(last, today);
  if (!(gone >= 7 && gone <= 9) || H.pauseOn(plan, today) || H.preStart(plan, today)) return null;
  let missed = 0; for (let d = H.addDays(last, 1); d < today; d = H.addDays(d, 1)){ const x = H.dayOf(plan, d); if (x && !x.paused) missed += x.sessions.filter(s => !s.skipped && s.type !== "rest").length; }
  if (missed < 3) return null;
  for (let k = 0; k < 7; k++){ const d = H.addDays(today, k), x = H.dayOf(plan, d), s = x && !x.paused && x.sessions.find(y => !y.skipped && y.type !== "rest" && !y.hurt); if (!s) continue;
    const amt = sayAmount(s, units), when = k === 0 ? "today" : k === 1 ? "tomorrow" : H.DAYF[H.dow(d)], f = "First up: " + sayLow(s, units) + (amt ? ", " + amt : "") + ", " + when + ".";
    return {...tidy({title: "Pick up from here", body: plan.adapt && plan.adapt.kind === "missed" ? firstFit(BODY_MAX, ["Your week is lighter now. " + f, f]) : f, tag: "pickup-" + today, url: "./#today"}), last}; }
  return null;
}
const hm2 = m => { m = Math.round(m); const h = Math.floor(m / 60), r = m % 60; return h ? h + " h" + (r ? " " + r + " min" : "") : r + " min"; };
/** Training minutes this week so far against the same days last week, from the member's own workouts only.
    acts: [{date, type, minutes}]. A Garmin and Strava copy of one workout share a date and type, so each date + type counts
    once (its longest), which can only make the number smaller, never bigger. null unless both weeks have an hour or more and
    it's up 20% or more, from Wednesday on. */
export function statsLine(acts, today){
  const H = HP(), mon = H.mondayOf(today), n = H.dow(today);   // 0 = Monday
  if (n < 2) return null;
  const lastMon = H.addDays(mon, -7), best = {};
  if ((acts || []).some(a => a.date >= lastMon && a.date <= today && (a.source === "strava" || a.source === "apple" && a.wear === "x"))) return null;   // Strava's workouts are in no statistic, and a week without them would be wrong
  for (const a of acts || []){
    const m = +a.minutes; if (!(m > 0) || !a.date) continue;
    const k = a.date + "|" + (a.type || ""); if (!best[k] || best[k] < m) best[k] = m;
  }
  let now = 0, then = 0;
  for (const [k, m] of Object.entries(best)){ const d = k.slice(0, 10);
    if (d >= mon && d <= today) now += m; else if (d >= lastMon && d <= H.addDays(lastMon, n)) then += m; }
  if (now < 60 || then < 60) return null;
  const pct = Math.round((now - then) / then * 20) * 5;
  if (pct < 20) return null;
  return {now: Math.round(now), then: Math.round(then), pct};   // said in Sunday's recap since Jan 1, 2027
}
