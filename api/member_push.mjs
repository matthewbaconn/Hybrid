// Member notifications: the daily budget and the copy of the new pushes (Dec 11, 2026, owner approved the plan).
// Pure functions of the plan, the member's settings and the clock, so tests/watch_autodone.mjs can check them without a
// server. plan.js (HP) and units.js (HU) must be loaded first, as api/worker.js does.
//
// Budget, shared by EVERY member reminder push (api/worker.js memberPush): at most 3 a member's local day (2 before Dec 18), never the same
// kind twice a day, none in quiet hours (22:00 to 07:00 member-local; a member whose morning reminder is earlier than
// 07:00, or whose bedtime is after 21:45, keeps the time they picked). When only one slot is left, a push gives way to a
// higher-ranked one still due later that day
// (a push goes only if the slots left after it still cover every higher-ranked push due later today). Ranks: morning (with the comeback line) > logged > evening reminder or
// Sunday recap > first-workout nudge > bedtime > the rest (Monday week, stress, Garmin quiet).
// Not in the budget: workout reviews right after a sync (an answer to the member's own workout), Strava reconnect and
// Strava spot alerts, the "Notifications are on" test, and every push to the owner (sign-ups, reports).
const HP = () => globalThis.HP;
const HU = () => globalThis.HU;
export const MAX_PER_DAY = 3, QUIET_FROM = "22:00", QUIET_TO = "07:00", EVENING_AT = "18:00";
// Dec 18 (Matthew: "Smart automatic notifications, a few a day at most, never spammy"): the cap went from 2 to 3 a day, and
// two new kinds: food (12:30, only when nothing is logged yet today) and stats (a real number from the member's own workouts,
// at most once a week, sent at 18:00 only on a day the evening reminder has nothing to say).
export const PUSH_RANK = {morning: 1, day1: 2, logged: 2, evening: 3, recap: 3, food: 4, first: 4, bed: 5, weekly: 6, stress: 6, gquiet: 6, dquiet: 6, stats: 6};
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

/** Kinds still due later today that outrank others (logged can't be foreseen, so it is never held a slot). */
export function pendingKinds(hm, st = {}, sent = [], weekday = "", eveningAt = EVENING_AT){
  const out = [];
  if (st.n_morning !== false && !sent.includes("morning") && okHm(st.morning) && hm < hmOf(mins(st.morning) + 15)) out.push("morning");
  const eve = weekday === "Sun" && st.n_recap !== false ? "recap" : st.n_evening !== false ? "evening" : null;
  if (eve && !sent.includes(eve) && hm < hmOf(mins(eveningAt) + 15)) out.push(eve);
  return out;
}

/** The budget decision for one push: {ok, why}. sent = kinds already pushed to this member today. */
export function budgetCheck({kind, hm, st = {}, sent = [], pending = []}){
  if (isQuiet(hm, st)) return {ok: false, why: "quiet"};
  if (sent.includes(kind)) return {ok: false, why: "repeat"};
  if (sent.length >= MAX_PER_DAY) return {ok: false, why: "full"};
  // the slots left after this one must still cover every higher-ranked push due later today
  if (sent.length + 1 + pending.filter(k => k !== kind && rank(k) < rank(kind)).length > MAX_PER_DAY) return {ok: false, why: "reserved"};
  return {ok: true};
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
const join2 = xs => xs.length > 2 ? xs.slice(0, 2).join(", ") + " and 1 more" : xs.join(" and ");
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
  else t = t.split(/\s*·\s*/)[0].replace(/\s+[\d.]+\s*(mi|km|min|yd|m)\b.*$/i, "").replace(/\s*\(.*\)\s*$/, "").trim();
  return cap1(t || "Workout").slice(0, 22).trim();
}
/** "Full body · 62 min", "Easy run · 4.2 mi": the workout's name (the planned session's, else the watch's) and its main number. */
export function workoutTitle(name, a, units){
  const run = a && a.type !== "lift" && a.mi > 0;
  const n = run ? Math.round(a.mi * 10) / 10 + " mi" : a && a.minutes > 0 ? Math.round(a.minutes) + " min" : "";
  const t = shortName(name) + (n ? " · " + n : "");
  return HU() ? HU().text(t, units) : t;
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
    not used here: the AI's words stay in the app), next = the next day's planned sessions. Opens that workout's recap. */
export function workoutPush({act, sessionTitle, verdict, askFeel, next, units}){
  const lead = VERDICT[verdict] || "Logged.";
  const body = askFeel ? lead + " How did it feel?" : lead + (next ? " " + next : "");
  return tidy({title: workoutTitle(sessionTitle || act.name, act, units), body, tag: "run-" + act.id, url: "./#recap=" + encodeURIComponent(act.id)});
}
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
/** 18:00 reminder: today has a planned workout that isn't done. null = nothing to say. */
export function eveningCopy(plan, acts, today, doneKeys, units){
  const open = openSessions(plan, acts, today, doneKeys); if (!open.length) return null;
  return tidy({title: "Still time today", body: "Your " + join2(open.map(o => sessionPhrase(o.s, units))) + " is still open.", tag: "evening-" + today, url: "./#today"});
}
/** One line for the next morning's push when yesterday's planned workout was missed (nothing about the plan moving it).
    joined = the member's sign-up day: a day before they joined was never theirs to miss. */
export function comebackLine(plan, acts, today, doneKeys, joined = ""){
  const y = HP().addDays(today, -1);
  if (joined && y < joined) return "";
  return openSessions(plan, acts, y, doneKeys).length ? "Yesterday got away." : "";
}
/** Sunday 18:00: this week's done vs planned, and next week's key session (a race, else the long run, else the hardest
    session, else the longest). Opens Plan, where next week is. */
export function recapCopy(plan, acts, today, doneKeys, units, joined = ""){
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
  const body = key ? "Next week's key session: " + H.DAYF[H.dow(key.d)] + "'s " + sessionPhrase(key.s, units) + "." : "Rest up. Next week is ready on Plan.";
  return {...tidy({title, body, tag: "recap-" + today, url: "./#plan"}), planned, done};
}
const KIND_WORD = {easy: "run", long: "long run", workout: "run", race: "race", bike: "ride", swim: "swim", walk: "walk", hyrox: "HYROX session", cardio: "workout", brick: "brick"};
/** The push after the server checked a session off from a synced workout. a = the activity, s = the planned session.
    Opens that workout's recap. */
export function loggedCopy(a, s, date, today, units){
  const H = HP(), lift = s.type === "lift" && !a.sub;   // no weights to add after Pilates
  const body = date === today ? (lift ? "Checked off from your watch. Add your weights." : "Checked off from your watch.")
    : H.DAYF[H.dow(date)] + "'s " + (lift ? "lift" : KIND_WORD[s.type] || "workout") + ", checked off from your watch.";
  return tidy({title: workoutTitle(s.title || a.name, a, units), body, tag: "logged-" + today, url: "./#recap=" + encodeURIComponent(a.id)});
}

/* ---------- Dec 18: the lunch photo nudge and the stats line ---------- */
export const FOOD_AT = "12:30";
/** 12:30: nothing logged today. Quiet after three ignored days in a row (three food nudges and no food in that time). */
export function foodNudge({eatenToday, foodNudges3d = 0, eaten3d = false}){
  if (eatenToday) return null;
  if (foodNudges3d >= 3 && !eaten3d) return null;
  return {title: "Snap your lunch", body: "A photo of your plate logs the calories and macros.", url: "./#food"};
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
  return {...tidy({title: "Training up " + pct + "% this week", body: hm2(now) + " so far, vs " + hm2(then) + " by now last week. Keep easy days easy.", url: "./#training"}), now: Math.round(now), then: Math.round(then), pct};
}
