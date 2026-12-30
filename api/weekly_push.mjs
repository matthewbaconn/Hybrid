// The Monday "Last week" push (Dec 7, 2026; called "Week done" until Dec 28). It used to say miles for every plan, so a member on an
// everyday, lifting, own-sport, cycling or swim plan got "Week done: 0 of 0 mi". Now the headline uses what their plan
// is built from:
//   - running plans (5K to ultra, triathlon, HYROX): miles, exactly as before
//   - cycling plans: time on the bike, with the miles ridden in the body
//   - swim plans: yards
//   - everyday, lifting and own-sport plans (and any week with no planned miles): sessions done of planned, plus minutes
// Pure function of the member's plan and workouts (plan.js must be loaded first, as api/worker.js does). tests/weekly_push_goal.mjs
import { TITLE_MAX } from "./member_push.mjs";
const HP = () => globalThis.HP;
// units (Dec 7, from main's km/mi work): imperial members get exactly the old text; metric members get km and kg.
// HU (units.js) is loaded by api/worker.js; it is only touched for metric members.
const HU = () => globalThis.HU;
const isM = u => u === "metric";

/** "45 min", "2 h", "3 h 10 min" */
export function hm(min){
  const m = Math.max(0, Math.round(min || 0)), h = Math.floor(m / 60), r = m % 60;
  return h ? h + " h" + (r ? " " + r + " min" : "") : r + " min";
}
const r1 = x => Math.round(x * 10) / 10;
const yd50 = x => Math.round(x / 50) * 50;
const comma = n => Math.round(n).toLocaleString("en-US");

/** Which unit the week is counted in: "run" | "bike" | "swim" | "sessions". */
export function weekUnit(plan, planned){
  const k = plan && plan.multi;
  if ((!k || k === "tri" || k === "hyrox") && planned.mi > 0) return "run";
  if (k === "bike" && planned.bikeMin > 0) return "bike";
  if (k === "swim" && planned.yd > 0) return "swim";
  return "sessions";
}

/** The 7 days before `today`, as numbers and words. U = loadUser(...); units = the member's units_pref.
    Counted the way the app counts a week (Dec 28): a workout checked off by hand is done, a skipped one was never owed, and
    days before the member joined (U.joined, their local day) are left out unless they checked something off on them. */
export function weeklySummary(U, today, units){
  const H = HP(), end = H.addDays(today, -1), start = H.addDays(end, -6), fbk = H.feedback(U.plan, U.acts, today);
  const ticked = new Set([...(U.done || [])].map(k => k.slice(0, 10))), theirs = d => !(d < U.joined) || ticked.has(d);
  const planned = {mi: 0, bikeMin: 0, yd: 0, min: 0};
  let done = 0, total = 0; const v = {ok: 0, easy: 0, hard: 0};
  for (let d = start; d <= end; d = H.addDays(d, 1)){
    const day = H.dayOf(U.plan, d); if (!day || day.paused || H.preStart(U.plan, d) || !theirs(d)) continue; const m = H.dayMatches(U.plan, U.acts, d);
    day.sessions.forEach((s, i) => {
      if (s.skipped) return;
      total++; planned.mi += s.mi || 0; planned.min += s.min || 0;
      if (s.type === "bike") planned.bikeMin += s.min || 0;
      if (s.type === "swim") planned.yd += s.yd || 0;
      if (m[i] || (U.done && U.done.has(d + "-" + i))){ done++; const a = fbk.assess[d + "-" + i]; if (a && v[a.verdict] != null) v[a.verdict]++; }
    });
  }
  const wkActs = U.acts.filter(a => a.date >= start && a.date <= end);   // all they did, before joining too
  const sum = (type, f) => wkActs.filter(a => !type || a.type === type).reduce((t, a) => t + (f(a) || 0), 0);
  const runMi = sum("run", a => a.mi), rideMin = sum("bike", a => a.minutes), rideMi = sum("bike", a => a.mi),
    swimYd = sum("swim", a => a.mi) * 1760, allMin = sum(null, a => a.minutes);
  const unit = weekUnit(U.plan, planned);

  const a1 = H.avgW(U.weights, end), a0 = H.avgW(U.weights, H.addDays(end, -7));
  const days = []; for (let d = start; d <= end; d = H.addDays(d, 1)) if (U.eaten[d]) days.push([U.eaten[d], H.fuel(U.plan, U.weights, U.acts, d).cal]);
  const ce = days.length ? Math.round(days.reduce((t, x) => t + x[0], 0) / days.length) : null, ct = days.length ? Math.round(days.reduce((t, x) => t + x[1], 0) / days.length) : null;

  // this week's plan, in the same unit
  const wk = H.weekIdx(U.plan, today), w = U.plan.weeks[wk];
  const key = w && unit === "run" ? w.days.flatMap(d => d.sessions.filter(s => s.type === "workout" || s.type === "long" || s.type === "race").map(s => H.DAYS[H.dow(d.date)] + " " + s.title)).slice(0, 3) : [];
  let next = null;
  if (w){
    const ss = w.days.flatMap(d => d.sessions), n = ss.length, mins = ss.reduce((t, s) => t + (s.min || 0), 0);
    const bikeMin = ss.filter(s => s.type === "bike").reduce((t, s) => t + (s.min || 0), 0), yd = ss.filter(s => s.type === "swim").reduce((t, s) => t + (s.yd || 0), 0);
    next = unit === "run" ? (key.length ? (isM(units) ? HU().text(key.join(", "), units) : key.join(", ")) : isM(units) ? HU().distStr(w.miles, units) : w.miles + " mi")
      : unit === "bike" && bikeMin ? hm(bikeMin) + " of riding, " + n + (n === 1 ? " session" : " sessions")
      : unit === "swim" && yd ? (isM(units) ? HU().swimStr(yd, units) : comma(yd50(yd)) + " yd") + ", " + n + (n === 1 ? " session" : " sessions")
      : n ? n + (n === 1 ? " session" : " sessions") + (mins ? ", about " + hm(mins) : "") : null;
  }

  const verdicts = v.ok + v.easy + v.hard ? v.ok + " on target" + (v.easy ? ", " + v.easy + " fast" : "") + (v.hard ? ", " + v.hard + " too hard" : "") : "";
  const sessLine = done + " of " + total + " sessions done" + (verdicts ? " · " + verdicts : "");
  const lines = [
    unit === "sessions" ? (verdicts ? "Effort: " + verdicts : null) : sessLine,
    unit === "bike" && rideMi > 0 ? "Rides: " + (isM(units) ? HU().distStr(rideMi, units) : r1(rideMi) + " mi") : null,
    a1 && a0 ? (isM(units) ? "Weight " + HU().weight(a1, units).toFixed(1) + " kg avg (" + (a1 - a0 <= 0 ? "−" : "+") + HU().weight(Math.abs(a1 - a0), units).toFixed(1) + " this week)"
      : "Weight " + a1.toFixed(1) + " lb avg (" + (a1 - a0 <= 0 ? "−" : "+") + Math.abs(a1 - a0).toFixed(1) + " this week)") : null,
    ce ? "Calories " + ce.toLocaleString("en-US") + " avg vs " + ct.toLocaleString("en-US") + " target (" + days.length + " days logged)" : null,
    next ? "This week: " + next : null
  ].filter(Boolean);

  const title = unit === "run" ? "Week done: " + (isM(units) ? HU().dist(runMi, units) + " of " + HU().dist(planned.mi, units) + " km" : r1(runMi) + " of " + r1(planned.mi) + " mi")
    : unit === "bike" ? "Week done: " + hm(rideMin) + " of " + hm(planned.bikeMin) + " riding"
    // Dec 15 (Matthew: "Swims in the weekly push follow the member's units"): metric members get meters
    : unit === "swim" ? "Week done: " + (isM(units) ? comma(HU().swim(swimYd, units) || 0) + " of " + HU().swimStr(planned.yd, units) : comma(yd50(swimYd)) + " of " + comma(yd50(planned.yd)) + " yd")
    : total ? "Week done: " + done + " of " + total + " sessions" + (allMin > 0 ? ", " + hm(allMin) : "")
    : "Week done" + (allMin > 0 ? ": " + hm(allMin) + " of training" : "");
  return {title, body: lines.join("\n"), tag: "weekly-" + today, done, total};
}

/** Dec 28 (Matthew, on a Monday: "it said my week was halfway completed ... that didn't make sense because the week just
    started"): it goes out at noon on Monday about the week that ended on Sunday, so it says "Last week", never "Week done".
    A title too long for the lock screen used to be cut in the middle of a number ("5 h 7"); now it falls back to the count.
    The Monday push itself (Dec 21, Matthew: notifications should look "nice, smooth, and aesthetic", WHOOP style): the same
    headline as weeklySummary, and one short line under it: sessions done (with how they went), then this week's total.
    weeklySummary's longer body stays as it is for the weekly email (api/weekly_mail.mjs reads it). */
export function weeklyPush(U, today, units){
  const H = HP(), sum = weeklySummary(U, today, units), lines = String(sum.body || "").split("\n");
  const sess = (lines.find(l => /^\d+ of \d+ sessions done/.test(l)) || "").replace(" sessions done", " done").replace(" · ", ", ");
  const eff = (lines.find(l => /^Effort: /.test(l)) || "").replace(/^Effort: /, "");
  const rides = lines.find(l => /^Rides: /.test(l)) || "";
  const w = U.plan.weeks[H.weekIdx(U.plan, today)];
  let next = (lines.find(l => /^This week: /.test(l)) || "").replace(/^This week: /, "");
  if (w && w.miles > 0 && /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) /.test(next)) next = isM(units) ? HU().distStr(w.miles, units) : r1(w.miles) + " mi";   // a running week: its total, not every key session
  let title = sum.title.replace(/^Week done/, "Last week");
  if (title === "Last week") title = "Your week is set";   // nothing planned and nothing done: only this week's line is true
  const short = title.length > TITLE_MAX; if (short) title = "Last week: " + sum.done + " of " + sum.total + " workouts";
  const how = (short ? sess.replace(/^\d+ of \d+ done(, )?/, "") : sess) || eff;   // the count isn't said twice
  const parts = [how ? how[0].toUpperCase() + how.slice(1) : "", rides, next ? "This week: " + next : ""].filter(Boolean);
  return {title, body: parts.join(". ") + (parts.length ? "." : ""), tag: sum.tag};
}
