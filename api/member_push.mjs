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
export const PUSH_RANK = {morning: 1, logged: 2, evening: 3, recap: 3, food: 4, first: 4, bed: 5, weekly: 6, stress: 6, gquiet: 6, stats: 6};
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

/* ---------- copy ---------- */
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
/** Sessions of `date` still open: planned, not skipped, no done row, no matched synced workout. */
export function openSessions(plan, acts, date, doneKeys){
  const H = HP(), day = H.dayOf(plan, date); if (!day || !day.sessions.length || day.paused) return [];
  if (H.preStart(plan, date) || H.pauseOn(plan, date)) return [];
  const m = H.dayMatches(plan, acts, date);
  return day.sessions.map((s, i) => ({s, i})).filter(({s, i}) => !s.skipped && !doneKeys.has(date + "-" + i) && !m[i]);
}
const join2 = xs => xs.length > 2 ? xs.slice(0, 2).join(", ") + " and 1 more" : xs.join(" and ");
/** 18:00 reminder: today has a planned workout that isn't done. null = nothing to say. */
export function eveningCopy(plan, acts, today, doneKeys, units){
  const open = openSessions(plan, acts, today, doneKeys); if (!open.length) return null;
  return {title: "Your workout's still open", body: "Still time for today's " + join2(open.map(o => sessionPhrase(o.s, units))) + ".", tag: "evening-" + today, url: "./#today"};
}
/** One line for the next morning's push when yesterday's planned workout was missed (nothing about the plan moving it).
    joined = the member's sign-up day: a day before they joined was never theirs to miss. */
export function comebackLine(plan, acts, today, doneKeys, joined = ""){
  const y = HP().addDays(today, -1);
  if (joined && y < joined) return "";
  return openSessions(plan, acts, y, doneKeys).length ? "Yesterday got away." : "";
}
/** Sunday 18:00: this week's done vs planned, and next week's key session (a race, else the long run, else the hardest
    session, else the longest). */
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
  const title = !planned ? "Your week is set" : done >= planned ? "Every workout done this week" : "This week: " + done + " of " + planned + " workouts done";
  const body = key ? "Next week's key session: " + H.DAYF[H.dow(key.d)] + "'s " + sessionPhrase(key.s, units) + "." : "Rest up. Next week's plan is on Plan.";
  return {title, body, tag: "recap-" + today, url: "./#training", planned, done};
}
const KIND_WORD = {easy: "run", long: "long run", workout: "run", race: "race", bike: "ride", swim: "swim", walk: "walk", hyrox: "HYROX session", cardio: "workout", brick: "brick"};
/** The push after the server checked a session off from a synced workout. a = the activity, s = the planned session. */
export function loggedCopy(a, s, date, today, units){
  const H = HP(), when = date === today ? "Today's" : H.DAYF[H.dow(date)] + "'s";
  if (s.type === "lift") return {title: "Workout checked off", body: "Lift logged from your watch. Tap to check your weights.", tag: "logged-" + today, url: "./#today"};
  const amt = a.mi > 0 ? Math.round(a.mi * 10) / 10 + " mi" : a.minutes > 0 ? Math.round(a.minutes) + " min" : "";
  const word = KIND_WORD[s.type] || "workout", t = (amt ? "Nice " + amt + ". " : "Nice work. ") + when + " " + word + " is done.";
  return {title: "Workout checked off", body: HU() ? HU().text(t, units) : t, tag: "logged-" + today, url: "./#today"};
}

/* ---------- Dec 18: the lunch photo nudge and the stats line ---------- */
export const FOOD_AT = "12:30";
/** 12:30: nothing logged today. Quiet after three ignored days in a row (three food nudges and no food in that time). */
export function foodNudge({eatenToday, foodNudges3d = 0, eaten3d = false}){
  if (eatenToday) return null;
  if (foodNudges3d >= 3 && !eaten3d) return null;
  return {title: "Snap your lunch", body: "Nothing logged yet today. Take a photo of your plate and Mileset fills in the calories and macros.", url: "./#food"};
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
  return {title: "Your training is up " + pct + "% this week", body: hm2(now) + " so far this week, against " + hm2(then) + " by this point last week. Keep the easy days easy.", url: "./#training", now: Math.round(now), then: Math.round(then), pct};
}
