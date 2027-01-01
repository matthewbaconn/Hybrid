// The member's own numbers in a notification (Jan 1, 2027; Boss: "maybe some training statistics but nothing ever annoying"): the week
// so far under a workout that just came in, a new best, and the week's totals on Sunday. Pure: api/worker.js does the reading,
// tests/push_plan.mjs checks it. plan.js (HP) and units.js (HU) are loaded first.
// Strava's rule: its workouts are in no count or statistic, so a week with one in it gets no numbers at all rather than wrong ones.
const HP = () => globalThis.HP, HU = () => globalThis.HU;
const RUNS = ["easy", "long", "workout", "race", "tempo"];
const r1 = x => Math.round(x * 10) / 10;
export const hm = m => { m = Math.max(0, Math.round(m || 0)); const h = Math.floor(m / 60), r = m % 60; return h ? h + " h" + (r ? " " + r + " min" : "") : r + " min"; };
const hasStrava = l => l.some(a => a.source === "strava" || a.origin === "strava" || a.source === "apple" && a.wear === "x");   // "x": Apple Health's copy of a Strava workout

/** The plan week `date` is in, {w, from, to, acts}, or null: no plan week, time off, or a Strava workout in it. */
export function weekOf(plan, acts, date){
  const H = HP(), w = plan && plan.weeks[H.weekIdx(plan, date)]; if (!w || !w.days.length) return null;
  const from = w.start || w.days[0].date, to = w.days[w.days.length - 1].date; if (date < from || date > to || H.pauseOn(plan, date) || H.preStart(plan, date)) return null;
  const l = (acts || []).filter(a => a.date >= from && a.date <= to);
  return hasStrava(l) ? null : {w, from, to, acts: l};
}
const liveDays = (W, upTo) => W.w.days.filter(d => !d.pre && !d.preJoin && !d.paused && (!upTo || d.date <= upTo));
/** Miles run this week, counted as the Plan page counts them (planRunMi in index.html): a recorded distance as it is, and a planned run
    done with no distance counts its planned miles, never both. */
export function runMiles(plan, W, doneKeys, today){
  const H = HP(); let mi = W.acts.reduce((t, a) => t + (a.type === "run" && a.date <= today ? a.mi || 0 : 0), 0);
  for (const d of liveDays(W, today)){
    const runs = d.sessions.map((s, i) => ({s, i})).filter(({s}) => !s.skipped && s.mi > 0 && !s.multi && !s.cls && RUNS.includes(s.type)); if (!runs.length) continue;
    const m = H.dayMatches(plan, W.acts, d.date), used = new Set(Object.values(m).map(a => a.id)), other = H.insteadOf(plan, W.acts, d.date, m), extra = W.acts.some(a => a.date === d.date && a.type === "run" && a.mi > 0 && !used.has(a.id));
    for (const {s, i} of runs) if (m[i] ? m[i].type === "run" && !m[i].sub && !(m[i].mi > 0) && !(m[i].minutes > 0 && m[i].minutes < H.sessionMinutes(plan, s) * .8) : doneKeys.has(d.date + "-" + i) && !other[i] && !extra) mi += s.mi;
  }
  return mi;
}
/** {planned, done} for the sessions `want` picks */
function count(plan, W, doneKeys, want){
  const H = HP(); let planned = 0, done = 0;
  for (const d of liveDays(W)){ const m = H.dayMatches(plan, W.acts, d.date);
    d.sessions.forEach((s, i) => { if (s.skipped || s.type === "rest" || !want(s)) return; planned++; if (m[i] || doneKeys.has(d.date + "-" + i)) done++; }); }
  return {planned, done};
}
const isLift = s => s.type === "lift" && !s.cls;
/** "18 of 24 mi this week." / "2 of 2 lifts done this week." for the workout that just came in; "" when there is nothing true to say. */
export function weekSoFar({plan, acts, doneKeys, act, session, today, units}){
  const H = HP(), U = HU(), W = plan && weekOf(plan, acts, act.date); if (!W || today > W.to) return "";   // last night's run read on Monday belongs to a week that's over
  const kind = H.kindOf(act), k = plan.multi, lift = session ? isLift(session) : kind === "lift";
  if (kind === "run" && W.w.miles > 0 && (!k || k === "tri" || k === "hyrox")){ const mi = runMiles(plan, W, doneKeys, today); return mi >= .1 ? U.dist(r1(mi), units) + " of " + U.distStr(W.w.miles, units) + " this week." : ""; }
  if (kind === "bike" && k === "bike"){
    const min = W.acts.reduce((t, a) => t + (H.kindOf(a) === "bike" && a.date <= today ? a.minutes || 0 : 0), 0), want = W.w.days.reduce((t, d) => t + d.sessions.reduce((u, s) => u + (s.type === "bike" && !s.skipped ? s.min || 0 : 0), 0), 0);
    if (min > 0 && want > 0) return hm(min) + " of " + hm(want) + " riding this week."; }
  const c = lift ? count(plan, W, doneKeys, isLift) : {planned: 0};
  if (c.planned && c.done) return c.done + " of " + c.planned + (c.planned === 1 ? " lift" : " lifts") + " done this week.";
  const all = count(plan, W, doneKeys, () => true);
  return all.planned && all.done ? all.done + " of " + all.planned + " workouts done this week." : "";
}
/** Sunday: "18 mi and 2 lifts", or "". */
export function weekTotals(plan, acts, doneKeys, today, units){
  const H = HP(), W = weekOf(plan, acts, today); if (!W) return "";
  const mi = runMiles(plan, W, doneKeys, today), sum = k => W.acts.reduce((t, a) => t + (H.kindOf(a) === k && a.date <= today ? a.minutes || 0 : 0), 0), ride = sum("bike"), swim = sum("swim"), l = count(plan, W, doneKeys, isLift).done;
  const p = [mi >= .5 ? HU().distStr(r1(mi), units) : "", ride >= 10 ? hm(ride) + " riding" : "", swim >= 10 ? hm(swim) + " swimming" : "", l ? l + (l === 1 ? " lift" : " lifts") : ""].filter(Boolean).slice(0, 3);
  return p.length > 2 ? p.slice(0, 2).join(", ") + " and " + p[2] : p.join(" and ");
}

/* ---------- new bests ----------
   Only against what Mileset has from this member, and the words say so ("on Mileset"): we can't know what they ran before. */
const MI = 1.609344, RACES = [["5K", 5 / MI], ["10K", 10 / MI], ["half marathon", 21.0975 / MI], ["marathon", 42.195 / MI]];
const at = mi => { const r = RACES.find(([, d]) => mi >= d * .985 && mi <= d * 1.03); return r ? r[0] : null; };
const indoor = a => /treadmill|indoor|virtual/i.test([a.sport, a.name, a.src_name, a.venue].join(" "));
/* seconds per mile, at its worst (up) or at its best: with only whole minutes to go by, the truth is up to half a minute either way */
function pace(a, up){ const l = HP().runSecs(a), rough = l === a.minutes * 60 && !(a.secs > 0), s = l !== a.minutes * 60 ? l : a.secs > 0 ? a.secs : l; return (s + (rough ? up ? 30 : -30 : 0)) / a.mi; }
/** "Your fastest 5K on Mileset." / "Your longest run on Mileset." runs = every run they have here from before that day, never Strava's.
    strava: they linked Strava, so part of their history isn't ours to count, and nothing is claimed. */
export function runBest({act, runs, strava}){
  if (strava || !act || act.type !== "run" || act.sub || !(act.mi > 0) || !(act.minutes > 0) || hasStrava([act])) return "";
  const old = (runs || []).filter(a => !hasStrava([a]) && a.id !== act.id && a.date < act.date && a.mi > 0 && a.minutes > 0), d = at(act.mi);
  if (d && !indoor(act)){ const same = old.filter(a => at(a.mi) === d && !indoor(a)); if (same.length && pace(act, true) >= 180 && same.every(a => pace(act, true) < pace(a, false))) return "Your fastest " + d + " on Mileset."; }
  return old.length >= 3 && old.every(a => act.mi > a.mi + .1) ? "Your longest run on Mileset." : "";
}
/** "Your heaviest bench press on Mileset.": heavier than every earlier log of that lift, as the app counts a PR. rows: today's sets,
    before: [{ex, top}] the heaviest earlier log of each lift. */
export function liftBest({rows, before}){
  const top = new Map((before || []).filter(x => x.top > 0).map(x => [String(x.ex).toLowerCase(), x.top]));
  const hit = (rows || []).filter(r => r.weight > 0 && top.has(String(r.ex).toLowerCase()) && r.weight > top.get(String(r.ex).toLowerCase())).sort((a, b) => b.weight / top.get(String(b.ex).toLowerCase()) - a.weight / top.get(String(a.ex).toLowerCase()))[0];
  if (!hit) return ""; const n = String(hit.ex).trim(); return n.length > 28 || /[^\p{L}\p{N} '’&()\/-]/u.test(n) ? "" : "Your heaviest " + (/^[A-Z][a-z]/.test(n) ? n[0].toLowerCase() + n.slice(1) : n) + " on Mileset.";
}
