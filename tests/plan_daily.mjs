// Plans lived one day at a time, the way the app does it (Dec 22, 2026): each morning the plan is built, adapted to what was
// logged and a missed day may move; then that day is done or missed. The other adapt tests jump from Monday to Monday, so they
// missed both of these. Made-up members, no server.
//   1 building back after missed days: a member who does what each day asks is never asked for less later that week than Monday
//     asked, a further miss never makes the rest of the week bigger, and the plan is back within 6 weeks
//   2 a missed session never moves by itself into the next week, on top of that week's own long run and miles (it did: two long
//     sessions, hard days in a row, 15 to 35% over plan). It stays on its day and the "Not checked off" card asks the member.
// Run: node tests/plan_daily.mjs
import "../plan.js";
const HP = globalThis.HP, add = HP.addDays; let bad = 0, n = 0;
const t = (ok, name, info) => { n++; if (!ok){ bad++; if (bad < 40) console.log("FAIL " + name + (info != null ? " :: " + String(info).slice(0, 300) : "")); } };
const START = "2026-12-21", RUN = ["5k", "10k", "half", "marathon", "50k", "fitness"];
const LV = {start: {weekly: 15, longest: 6, lifts: 2, liftExp: "Some", hours: 5}, mid: {weekly: 25, longest: 8, lifts: 2, liftExp: "Some", hours: 7, prDist: "10k", prSec: 2700}, high: {weekly: 45, longest: 15, lifts: 3, liftExp: "Regular", hours: 10, prDist: "half", prSec: 5400}};
const DAYS = [[1, 3, 6], [0, 2, 4, 6], [0, 1, 3, 4, 6]];
const mk = (goal, lv, days, wk) => ({name: "T", goal, ...LV[lv], days, longDay: 6, age: 32, sex: "m", weight: 165, start: START, built: START, pv: HP.PLAN_V,
  raceDate: goal === "fitness" || goal === "everyday" ? null : add(START, wk * 7 - 2), ...(goal === "everyday" ? {cardio: "run", bodyGoal: "lose", fitLevel: "regular", keepMi: 15} : {})});
const live = d => d.sessions.filter(s => !s.skipped), long = s => s.type === "long" || (s.type !== "lift" && (!!s.long || /^long/i.test(s.title || "")));
// what a day asks for: miles on a running plan, minutes on the others
const ask = (pl, d, run) => live(d).reduce((a, s) => a + (s.type === "race" ? 0 : run ? s.mi || 0 : HP.sessionMinutes(pl, s) || 0), 0);
const week = (pl, i, run) => pl.weeks[i].days.reduce((a, d) => a + ask(pl, d, run), 0);
const log = (pl, d, acts, done) => live(d).forEach(s => { const i = d.sessions.indexOf(s); done[d.date + "-" + i] = 1;
  acts.push({id: "a" + acts.length, date: d.date, type: s.mi > 0 ? "run" : ["lift", "bike", "swim"].includes(s.type) ? s.type : "other", name: s.title, mi: s.mi || 0, minutes: HP.sessionMinutes(pl, s) || 30, rpe: 4}); });

// 1 building back (ALL=1: every level and day pattern)
const LVS = process.env.ALL ? Object.keys(LV) : ["start", "high"], DS = process.env.ALL ? DAYS : [DAYS[0], DAYS[2]];
const W = 5;
for (const goal of RUN.concat(["hyrox", "tri_olympic", "tri_half", "bike", "swim", "everyday"])) for (const lv of LVS) for (const days of DS) for (const again of [false, true]){
  const p = mk(goal, lv, days, 20), run = RUN.includes(goal), base = HP.buildPlan(p, START), tag = goal + " " + lv + " " + days.join("") + (again ? ", one more miss" : "");
  const acts = [], done = {}; let left = 3, second = again, mon = null, missedNow = false, back = 0;
  base.weeks.slice(0, W).forEach(w => w.days.forEach(d => log(base, d, acts, done)));
  for (let k = W * 7; k < (W + 7) * 7 && k < base.weeks.length * 7; k++){
    const T = add(START, k), wi = Math.floor(k / 7), pl = HP.applyAuto(HP.buildPlan(p, START), acts, T, done), w = pl.weeks[wi], d = HP.dayOf(pl, T);
    if (/Taper|Race/.test(w.phase)) break;
    if (HP.dow(T) === 0){ mon = w.days.map(x => ask(pl, x, run)); missedNow = false; if (wi > W && week(pl, wi, run) >= week(base, wi, run) * .9) back = back || wi; }
    else if (wi > W) w.days.forEach((x, j) => { if (x.date < T || !(mon[j] > 0)) return; const a = ask(pl, x, run), tol = run ? .51 : 6;
      if (!missedNow) t(a >= mon[j] - tol, "1 " + tag + ": the week doesn't shrink while it's done as asked", T + " asks " + a + " on " + x.date + ", Monday said " + mon[j]);
      else t(a <= mon[j] + (run ? tol : Math.max(tol, mon[j] * .15)), "1 " + tag + ": a miss doesn't make the other days bigger", T + " asks " + a + " on " + x.date + ", Monday said " + mon[j]); });
    // (rides and swims: the one-session step up or down from adaptMulti is up to 15%)
    // a day behind them this week still says what it asked that morning (it used to go back to its full size: 7 mi done, "11.5 mi" checked off)
    if (wi > W) w.days.forEach((x, j) => { if (x.date < T && mon[j] > 0) t(Math.abs(ask(pl, x, run) - mon[j]) <= (run ? .01 : Math.max(6, mon[j] * .15)), "1 " + tag + ": a finished day keeps the size it asked for", T + ": " + x.date + " says " + ask(pl, x, run) + ", Monday said " + mon[j]); });
    let miss = false;
    if (wi === W && left > 0 && live(d).length){ left--; miss = true; }
    else if (second && wi === W + 1 && ask(pl, d, run) > 0){ second = false; miss = missedNow = true; }
    if (!miss) log(pl, d, acts, done);
  }
  if (!again) t(back > 0, "1 " + tag + ": back on plan within 6 weeks");
}

// 2 a missed last day of the week
let missed = 0;
for (const goal of RUN.concat(["hyrox", "tri_sprint", "tri_olympic", "tri_half", "tri_full", "bike", "swim", "everyday"])) for (const lv of Object.keys(LV)) for (const days of DAYS){
  const p = mk(goal, lv, days, 16), base = HP.buildPlan(p, START), acts = [], done = {};
  for (let i = 0; i < 12 && base.weeks[i + 1]; i++){ base.weeks[i].days.forEach(d => log(base, d, acts, done)); for (const off of [5, 6]){
    const from = add(START, i * 7 + off); if (!live(HP.dayOf(base, from)).length) continue; missed++;
    const a2 = acts.filter(a => a.date !== from), d2 = Object.fromEntries(Object.entries(done).filter(([k]) => k.slice(0, 10) !== from));
    for (const T of [add(START, i * 7 + 7), add(from, 1)]){ const m = HP.autoShift(HP.applyAuto(HP.buildPlan(p, START), a2, T, d2), T, d => d === from, () => true);
      t(!m || HP.weekIdx(base, m.to) === i, "2 " + goal + " " + lv + " " + days.join("") + ": a missed " + from + " stays in its week", JSON.stringify(m)); }
  } }
}
t(missed > 1000, "2 enough missed weekends looked at", missed);
console.log(bad ? bad + " of " + n + " checks FAILED" : "ALL PASS (" + n + " checks)"); process.exit(bad ? 1 : 0);
