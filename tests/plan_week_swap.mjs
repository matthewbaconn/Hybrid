// Swapping two whole weeks (Dec 23, 2026, Build 13). Plan logic only: no server, no network, no member data.
// The goals, levels and race dates of the 1,008-plan safety suite (tests/plan_safe_build.mjs), on the newest and the previous builder:
//   - for every two weeks the app would let a member trade: both weeks change places day for day, every other week stays exactly as it was,
//     the total is the same, "lighter" goes with its week, and planCheck finds no new fault other than one less evenly spaced easier week
//   - race weeks, taper weeks, weeks that have started and weeks with time off never trade
//   - the same trade twice puts the plan back; moved days before or after it keep their order; added and skipped workouts go with their week
//   - an app too old to know the entry ignores it (length 3, not 2)
//   - a rebuild (keepMoves) keeps the trade
// Compare every plan with another copy of plan.js (saved plans must not change): OLD=<path to main's plan.js> node tests/plan_week_swap.mjs
// Run: node tests/plan_week_swap.mjs
import {createRequire} from "node:module"; const req = createRequire(import.meta.url);
let OLD = null; if (process.env.OLD){ req(process.env.OLD); OLD = globalThis.HP; delete globalThis.HP; }
req("../plan.js"); const HP = globalThis.HP;
let bad = 0; const seen = {}; const t = (ok, name, x) => { if (ok) return; bad++; if ((seen[name] = (seen[name] || 0) + 1) < 4) console.log("FAIL " + name + (x ? " :: " + x : "")); };
const today = "2026-12-23", mon = HP.mondayOf(today), J = JSON.stringify, body = w => J(w.days.map(d => d.sessions));
const goals = ["5k", "10k", "half", "marathon", "50k", "fitness", "everyday", "hyrox", "tri_sprint", "tri_olympic", "tri_half", "tri_full", "swim", "bike"];
const levels = {
  beginner: {weekly: 0, longest: 0, prDist: "none", days: [1, 3, 5], longDay: 5, lifts: 2, liftExp: "New", hours: 3, daily: "low"},
  some: {weekly: 15, longest: 5, prDist: "none", days: [0, 2, 3, 5], longDay: 5, lifts: 2, liftExp: "Some", hours: 6, daily: "some"},
  experienced: {weekly: 40, longest: 14, prDist: "half", prSec: 5700, days: [0, 1, 2, 3, 4, 5], longDay: 5, lifts: 3, liftExp: "Regular", hours: 10, daily: "some"}};
// the grid runs in parts, one per processor, so it takes about a minute; ONLY=<part>/<parts> runs one
const [PART, PARTS] = (process.env.ONLY || "").split("/").map(Number);
if (!PARTS){
  const {spawn} = await import("node:child_process"), {cpus} = await import("node:os"), N = Math.max(1, cpus().length);
  const codes = await Promise.all(Array.from({length: N}, (_, i) => new Promise(r => spawn(process.execPath, [new URL(import.meta.url).pathname], {stdio: "inherit", env: {...process.env, ONLY: i + "/" + N}}).on("exit", r))));
  console.log(codes.every(c => c === 0) ? "ALL PASS" : "PROBLEMS"); process.exit(codes.every(c => c === 0) ? 0 : 1);
}
let at = 0, plans = 0, trades = 0, none = 0, refused = {}, warned = 0;
for (const pv of [HP.PLAN_V, 3]) for (const goal of goals) for (const [lv, L] of Object.entries(levels)) for (const age of [18, 40, 68]) for (const sex of ["m", "f"]) for (const wk of [8, 16, 24, 36]){
  if (at++ % PARTS !== PART) continue;
  const raceDate = goal === "fitness" || goal === "everyday" ? null : HP.addDays(mon, wk * 7 - 2);
  const p = {name: "T", goal, raceDate, ...L, age, sex, weight: sex === "m" ? 180 : 140, start: mon, built: today, pv}, tag = [goal, lv, age, sex, wk, "pv" + pv].join(" ");
  const pl = HP.buildPlan(p, today); plans++;
  if (OLD){ const q = {...p, swaps: [[HP.addDays(mon, 8), HP.addDays(mon, 10)], [HP.addDays(mon, 13), HP.addDays(mon, 14)]]};
    t(J(OLD.buildPlan(p, today)) === J(pl), "same plan as before", tag); t(J(OLD.buildPlan(q, today)) === J(HP.buildPlan(q, today)), "same plan as before, with moved days", tag); }
  const js = pl.weeks.map(w => J(w)); let any = 0; const f0 = new Set(HP.planCheck(pl, today));
  pl.weeks.forEach((u, i) => { for (let j = i + 1; j < Math.min(pl.weeks.length, i + 4); j++){
    const v = pl.weeks[j], c = HP.weekSwapCheck(pl, u.start, v.start, today), fixed = [u, v].some(w => /^(Taper|Race)/.test(w.phase) || w.days.some(d => d.sessions.some(s => s.type === "race")) || w.start < today);
    if (fixed || j - i > HP.WEEK_SWAP_MAX) t(!!c.no, "a race, taper, started or far-off week stays put", tag + " " + u.phase + " / " + v.phase);
    if (c.no){ refused[c.no] = (refused[c.no] || 0) + 1; continue; }
    any++; trades++; if (c.warn) warned++;
    const q = HP.swapWeeks(p, u.start, v.start), n = HP.buildPlan(q, today);
    t(body(n.weeks[i]) === body(v) && body(n.weeks[j]) === body(u), "the two weeks trade day for day", tag);
    t(n.weeks.every((w, k) => k === i || k === j || J(w) === js[k]), "every other week stays", tag);
    t(Math.abs(n.weeks[i].miles - v.miles) < .51 && Math.abs(n.weeks[j].miles - u.miles) < .51, "the miles go with the week", tag);
    t(/lighter/.test(n.weeks[i].phase) === /lighter/.test(v.phase) && /lighter/.test(n.weeks[j].phase) === /lighter/.test(u.phase), "lighter goes with the week", tag);
    HP.planCheck(n, today).forEach(x => { if (!f0.has(x) && !["lighter", "flat"].includes(x)) t(false, "no new fault: " + x, tag + " weeks " + u.n + " and " + v.n); });
    t(J(HP.swapWeeks(q, v.start, u.start)) === J(p), "the same trade twice puts it back", tag);
  } });
  if (!any) none++;
}
// a moved day, then the trade, then a moved day; added and skipped workouts
{ const p = {goal: "half", raceDate: HP.addDays(mon, 110), ...levels.some, weight: 170, start: mon, built: today, pv: HP.PLAN_V}, pl = HP.buildPlan(p, today), A = pl.weeks[2].start, B = pl.weeks[3].start, d = (w, k) => HP.addDays(w, k);
  t(!HP.weekSwapCheck(pl, A, B, today).no, "a normal week and the easier week after it can trade");
  const from = pl.weeks[2].days.findIndex(x => x.sessions.length), to = pl.weeks[2].days.findIndex(x => !x.sessions.length), p1 = {...p, swaps: [[d(A, from), d(A, to)]], adds: [{id: "x", date: d(B, 6), kind: "walk", title: "Walk", min: 30}], skips: [d(A, 5) + "-0"]};
  const m = HP.buildPlan(p1, today), q = HP.swapWeeks(p1, A, B), n = HP.buildPlan(q, today);
  t(body(n.weeks[3]) === body(m.weeks[2]) && body(n.weeks[2]) === body(m.weeks[3]), "moved, added and skipped workouts go with their week");
  t(q.adds[0].date === d(A, 6) && q.skips[0] === d(B, 5) + "-0", "their dates follow");
  const n2 = HP.buildPlan({...q, swaps: q.swaps.concat([[d(A, 0), d(A, 1)]])}, today); t(J(n2.weeks[2].days[1].sessions) === J(n.weeks[2].days[0].sessions), "a day moved afterwards moves what is there now");
  const back = HP.swapWeeks({...q, swaps: q.swaps}, A, B); t(J(HP.buildPlan(back, today)) === J(m), "taken back, moves and all");
  const nq = {...p, days: [0, 2, 3, 5], weekly: 18, built: today}, k = HP.keepMoves(n, nq, today); t(k.swaps.some(HP.isWeekSwap), "a rebuild keeps the trade", J(k)); 
  const reb = HP.buildPlan(HP.withMoves({...nq}, k), today), bare = HP.buildPlan(nq, today); t(body(reb.weeks[2]) !== body(bare.weeks[2]) && reb.weeks[2].miles < reb.weeks[3].miles, "and the rebuilt plan has the easier week first");
  const mid = HP.keepMoves(n, nq, d(A, 2)); t(mid.swaps.some(HP.isWeekSwap), "also when the first of the two weeks is under way", J(mid));
  const over = HP.keepMoves(n, nq, d(B, 9)); t(!over.swaps.some(HP.isWeekSwap), "not once both weeks are over");
  const race = HP.buildPlan({...p, swaps: [[A, B, "w"]], raceDate: HP.addDays(B, 6)}, today), rw = race.weeks[race.weeks.length - 1]; t(rw.days[6].sessions.some(s => s.type === "race"), "a race moved into one of the weeks stays on race day");
  const off = HP.buildPlan({...p, pauses: [{from: d(A, 1), to: d(A, 3)}]}, today); t(!!HP.weekSwapCheck(off, A, B, today).no, "a week with time off stays put");
  const ev = HP.buildPlan({...p, events: [{date: d(A, 5), name: "Town 5K"}]}, today); t(!!HP.weekSwapCheck(ev, A, B, today).no, "a week with another race stays put");
  t(HP.weekSwapCheck(pl, mon, HP.addDays(mon, 7), today).no, "this week stays once it has started"); }
// weekly classes (#858, joined in Build 13; skipped until its plan.js is here): a trade leaves every class on its own day
if (HP.cleanClasses) for (const goal of ["half", "marathon", "10k", "tri_half", "hyrox", "everyday"]) for (const classes of [[{sport: "swim", days: [1, 3], min: 60, from: mon}], [{sport: "run", days: [2], min: 45, from: mon}, {sport: "lift", days: [4], min: 45, from: mon}]]){
  const p = {goal, raceDate: goal === "everyday" ? null : HP.addDays(mon, 110), ...levels.some, weight: 170, start: mon, built: today, pv: HP.PLAN_V, classes}, pl = HP.buildPlan(p, today), cls = w => J(w.days.map(d => d.sessions.filter(s => s.cls).map(s => s.title)));
  pl.weeks.forEach((u, i) => { const v = pl.weeks[i + 1]; if (!v || HP.weekSwapCheck(pl, u.start, v.start, today).no) return; const n = HP.buildPlan(HP.swapWeeks(p, u.start, v.start), today);
    t(cls(u).includes("lass") && cls(n.weeks[i]) === cls(u) && cls(n.weeks[i + 1]) === cls(v), "classes stay on their days", goal + " week " + u.n + " " + cls(u) + " " + cls(n.weeks[i])); }); }
console.log(plans + " plans, " + trades + " trades allowed (" + warned + " with a caution), " + none + " plans with none. Refused: " + J(refused));
console.log(bad ? bad + " problems" : "ok"); process.exit(bad ? 1 : 0);
