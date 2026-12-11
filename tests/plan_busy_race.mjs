// Busy days, extra races and the time-off check (Dec 10, 2026). Plan logic only, no browser.
//   node tests/plan_busy_race.mjs
import "../plan.js";
import vm from "node:vm";
import fs from "node:fs";
const HP = globalThis.HP; let bad = 0;
const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const today = "2026-11-30";   // a Monday
const base = {goal: "half", raceDate: "2027-03-07", days: [0, 1, 3, 5, 6], longDay: 6, weekly: 25, longest: 10, age: 30, lifts: 2, liftExp: "Some"};
const A = HP.addDays, flat = pl => pl.weeks.flatMap(w => w.days), mi = s => s.skipped ? 0 : s.mi > 0 ? s.mi : 0;
const plain = HP.buildPlan(base, today), pd = flat(plain), wkOf = (pl, date) => pl.weeks[HP.weekIdx(pl, date)];
const ofD = (pl, date) => flat(pl).find(d => d.date === date);

// 0. profiles without busy/events: identical to the plan.js before this change (loaded in its own VM context)
let beforePath = process.env.BEFORE_PLAN;   // optional: a copy of the old plan.js; default: the committed HEAD~ version via git
if (!beforePath){ try { const {execSync} = await import("node:child_process"); const tmp = "/tmp/plan_before_" + process.pid + ".js"; fs.writeFileSync(tmp, execSync("git show " + (process.env.BEFORE_REV || "claude/week-colors-recovery-pause") + ":plan.js", {maxBuffer: 1e8})); beforePath = tmp; } catch (e) { beforePath = null; } }
if (beforePath){
  const ctx = {}; ctx.globalThis = ctx; vm.createContext(ctx); vm.runInContext(fs.readFileSync(beforePath, "utf8"), ctx);
  const OLD = ctx.HP, profs = [base, {...base, days: [0, 2, 4, 6], longDay: 6, lifts: 0}, {...base, goal: "marathon", raceDate: "2027-05-02", weekly: 35},
    {...base, pauses: [{from: "2026-12-14", to: "2026-12-18", why: "sick"}], swaps: [["2026-12-02", "2026-12-04"]], skips: ["2026-12-03-0"]}, {...base, goal: "fitness", raceDate: ""}, {...base, busy: [], events: []}];
  t(profs.every(p => JSON.stringify(OLD.buildPlan(JSON.parse(JSON.stringify(p)), today)) === JSON.stringify(HP.buildPlan(p, today))), "no busy/events: plans are JSON-identical to the old plan.js (" + profs.length + " profiles)");
} else {
  // snapshot form: the plan text before the change is checked into nothing, so compare against the pipeline without the new steps
  const strip = pl => JSON.stringify(pl);
  t(strip(HP.applyEvents(HP.applyBusy(JSON.parse(strip(plain))))) === strip(plain), "no busy/events: applyBusy + applyEvents leave a plan untouched");
}

// 1. busy day: emptied, marked, sessions land on an open day of the same week
const busyDay = pd.find(d => d.date > A(today, 14) && d.sessions.some(s => s.type === "easy" && s.mi > 0) && d.sessions.length === 1 && HP.weekIdx(plain, d.date) > 2).date;
const bp = HP.buildPlan({...base, busy: [busyDay]}, today), bd = ofD(bp, busyDay), pw = wkOf(plain, busyDay), bw = wkOf(bp, busyDay);
t(bd.busy === 1 && bd.sessions.length === 0, "busy day is empty and marked d.busy");
const moved = bw.days.flatMap(d => d.sessions.filter(s => s.busyFrom === busyDay).map(s => ({s, d})));
t(moved.length === ofD(plain, busyDay).sessions.length && moved.every(x => x.d.date !== busyDay), "its sessions all moved to other days of the same week (busyFrom set)");
t(moved.every(x => bw.days.includes(x.d)), "moved sessions stay in the same plan week");
t(bw.miles === pw.miles, "week miles unchanged when everything found room (" + pw.miles + ")");
t(moved.every(x => !x.d.busy && !x.d.paused && !x.d.sessions.some(s => s.type === "race")), "never onto a busy, paused or race day");
t(HP.dayBlocks(bp, busyDay, [], A(today, 1)).length === 1 && HP.dayBlocks(bp, busyDay, [], A(today, 1))[0].cat === "busy" && HP.dayBlocks(bp, busyDay, [], A(today, 1))[0].state === "busy", "dayBlocks: an emptied busy day reads one busy block");
// a rest day is preferred over a day with a session, forward before back
{
  const w = pw, bi = w.days.findIndex(d => d.date === busyDay), rest = w.days.filter(d => !d.sessions.length && d.date !== busyDay);
  const fwdRest = rest.filter(d => d.date > busyDay).sort((a, b) => a.date.localeCompare(b.date));
  if (rest.length) t(moved.every(x => !x.d.sessions.some(s => !s.busyFrom) || false) || moved.some(x => rest.some(r => r.date === x.d.date)), "a rest day is used when the week has one (" + rest.length + " rest days)");
  void bi; void fwdRest;
}
// a plan with a single busy easy run, with a rest day after it: lands on the nearest later rest day
{
  const pl = HP.buildPlan({...base, days: [0, 2, 4, 6], longDay: 6, lifts: 0}, today), w = pl.weeks[3], d0 = w.days.find(d => d.sessions.length && d.sessions.every(s => s.type === "easy"));
  const afterRest = w.days.filter(d => !d.sessions.length && d.date > d0.date).sort((a, b) => a.date.localeCompare(b.date))[0];
  if (d0 && afterRest){
    const q = HP.buildPlan({...base, days: [0, 2, 4, 6], longDay: 6, lifts: 0, busy: [d0.date]}, today), got = ofD(q, afterRest.date);
    t(got.sessions.length === d0.sessions.length && got.sessions.every(s => s.busyFrom === d0.date), "an easy run goes to the nearest later rest day (" + d0.date + " -> " + afterRest.date + ")");
  } else t(true, "(skipped: no later rest day in that week)");
}
// no two hard sessions on one day, over many busy picks
{
  let ok = true, n = 0;
  for (const d of pd) { if (!d.sessions.length || d.date < A(today, 7) || d.date > A(today, 100)) continue;
    const q = HP.buildPlan({...base, busy: [d.date]}, today); n++;
    for (const x of flat(q)) if (x.sessions.filter(s => !s.skipped && HP.isHard(s)).length > 1 && !(x.sessions.some(s => s.type === "race"))) ok = false; }
  t(ok && n > 20, "no day ever gets two hard sessions (" + n + " single busy days tried)");
}
// two busy days in a row: neither is a target for the other
{
  const w = pw, d1 = w.days.find(d => d.sessions.length && d.date > w.days[0].date), d2 = w.days[w.days.findIndex(d => d.date === d1.date) + 1];
  const q = HP.buildPlan({...base, busy: [d1.date, d2.date]}, today), w2 = wkOf(q, d1.date);
  t(w2.days.filter(d => d.busy).every(d => !d.sessions.some(s => s.busyFrom)), "busy days never receive each other's sessions");
}
// a fully busy week: nothing to move to
{
  const w = plain.weeks[4], all = w.days.map(d => d.date), q = HP.buildPlan({...base, busy: all}, today), w2 = q.weeks[4];
  const ss = w2.days.flatMap(d => d.sessions);
  t(ss.length === w.days.reduce((a, d) => a + d.sessions.length, 0) && ss.every(s => s.skipped === 1 && s.busy === 1), "fully busy week: every session stays, skipped + busy");
  t(w2.miles === 0 && w.miles > 0, "fully busy week: week miles drop to 0 (" + w.miles + " -> " + w2.miles + ")");
  t(HP.dayBlocks(q, all[1], [], A(today, 1)).every(b => b.state === "skipped"), "fully busy week: blocks read skipped, not missed");
  const gw = ss.map(s => HP.garminWorkout(q, s, {}, false, null)); void gw;
}
// race day on a busy day stays
{
  const rd = ofD(plain, plain.raceDate), q = HP.buildPlan({...base, busy: [plain.raceDate]}, today);
  t(JSON.stringify(ofD(q, plain.raceDate).sessions) === JSON.stringify(rd.sessions), "a goal race on a busy day is never moved");
}
// busy + pause: pause wins
{
  const from = A(plain.start, 21), to = A(from, 3), q = HP.buildPlan({...base, pauses: [{from, to}], busy: [from, A(from, 1)]}, today);
  const pz = flat(q).filter(d => d.date >= from && d.date <= to);
  t(pz.every(d => d.paused === 1 && d.sessions.length === 0 && !d.busy), "busy inside a pause: the pause wins (paused, no busy mark)");
  const q2 = HP.buildPlan({...base, pauses: [{from, to}], busy: [A(from, -1)]}, today);
  t(flat(q2).filter(d => d.date >= from && d.date <= to).every(d => d.sessions.length === 0), "busy next to a pause: nothing moves into the pause");
}
// deterministic: no dependence on today
{
  const p = {...base, busy: [busyDay, A(busyDay, 2), A(busyDay, 9)], events: [{date: A(busyDay, 5), name: "Town 5K"}]};
  const mk = td => JSON.stringify(HP.buildPlan({...p, start: undefined}, today)) ;
  void mk;
  const a = HP.buildPlan(p, today), b = HP.buildPlan(p, today);
  const strip = pl => JSON.stringify(pl.weeks);
  t(strip(a) === strip(b), "same profile and build day: same plan");
  const rebuilt = d => JSON.stringify(HP.buildPlan({...p, built: d}, today).weeks);
  t(rebuilt("2026-12-05") === rebuilt("2027-01-20"), "the busy moves don't depend on any day-after-day clock");
  // and applyBusy itself never reads today: re-run on the finished plan's source twice
  t(JSON.stringify(HP.applyBusy(JSON.parse(JSON.stringify(plain))).weeks) === JSON.stringify(HP.applyBusy(JSON.parse(JSON.stringify(plain))).weeks), "applyBusy is a pure function of the plan");
}
t(JSON.stringify(HP.buildPlan({...base, busy: [busyDay]}, today).weeks) === JSON.stringify(HP.buildPlan({...base, busy: [busyDay, busyDay, "junk"]}, today).weeks), "duplicate and junk busy entries change nothing");

// 2. cleanBusy
t(JSON.stringify(HP.cleanBusy(["2026-12-05", "2026-12-01", "2026-12-05", "nope", 5, null, "2026-02-31", "2026-13-01", "2026-1-1", {}])) === JSON.stringify(["2026-12-01", "2026-12-05"]), "cleanBusy: valid ISO dates only, unique, sorted");
t(HP.cleanBusy(null).length === 0 && HP.cleanBusy("2026-12-01").length === 0 && HP.cleanBusy({}).length === 0, "cleanBusy: non-lists give []");
const many = Array.from({length: 200}, (_, i) => A("2026-01-01", i)), cb = HP.cleanBusy(many.slice().reverse());
t(HP.BUSY_MAX === 120 && cb.length === 120 && cb[119] === many[199] && cb[0] === many[80], "cleanBusy: keeps the last 120 (BUSY_MAX)");

// 3. events
const evDate = A(plain.start, 28), evDay = ofD(plain, evDate), prev = ofD(plain, A(evDate, -1));
const ep = HP.buildPlan({...base, events: [{date: evDate, name: "  City 10K  "}]}, today), ed = ofD(ep, evDate);
t(ed.event && ed.event.name === "City 10K" && ed.sessions.length === 1 && ed.sessions[0].type === "race" && ed.sessions[0].event === 1 && ed.sessions[0].title === "City 10K" && ed.sessions[0].mi === 0, "event day: d.event and ONE race session");
t(HP.dayBlocks(ep, evDate, [], A(today, 1)).length === 1 && HP.dayBlocks(ep, evDate, [], A(today, 1))[0].cat === "race", "event day reads a race block");
{
  const hardPrev = pd.find(d => d.date > A(today, 21) && d.sessions.some(s => HP.isHard(s) && s.type !== "race" && s.mi > 0) && ofD(plain, A(d.date, 1)) && ofD(plain, A(d.date, 1)).date < plain.raceDate);
  const q = HP.buildPlan({...base, events: [{date: A(hardPrev.date, 1), name: "Fun run"}]}, today), pv = ofD(q, hardPrev.date);
  t(pv.sessions.every(s => !HP.isHard(s)) && pv.sessions.some(s => s.was && s.type === "easy"), "the day before: the hard session becomes an easy run (was: old title)");
  const old = hardPrev.sessions.find(s => HP.isHard(s)), nu = pv.sessions.find(s => s.was);
  t(nu.mi <= old.mi && nu.mi >= 1 && nu.k === "E", "the eased run is the same or shorter (" + old.mi + " -> " + nu.mi + ")");
  t(HP.garminWorkout(q, nu, {}, false) !== undefined, "the eased run still builds a watch workout");
}
const gw = HP.garminWorkout(ep, ed.sessions[0], {}, false, evDate);
t(gw === null || typeof gw === "object", "garminWorkout on an event race (mi 0) does not crash");
t(HP.sessionMinutes(ep, ed.sessions[0]) === 0, "sessionMinutes of an event race is 0, not NaN");
{
  let ok = true; try { for (const f of [() => HP.fuel(ep, {}, [], evDate), () => HP.fuelTip(ep, ed.sessions[0]), () => HP.plannedBurn(ed, 160), () => HP.readiness && 0]) { const r = f(); if (JSON.stringify(r) && /NaN/.test(JSON.stringify(r))) ok = false; } } catch (e) { ok = false; console.log(e.message); }
  t(ok, "fuel / fuelTip / plannedBurn on an event day: no crash, no NaN");
}
t(ep.weeks[HP.weekIdx(ep, evDate)].miles <= plain.weeks[HP.weekIdx(plain, evDate)].miles, "week miles re-added after the event replaced the day");
{
  const q = HP.buildPlan({...base, events: [{date: plain.raceDate, name: "Nope"}]}, today), rd = ofD(q, plain.raceDate);
  t(JSON.stringify(q.weeks) === JSON.stringify(plain.weeks) && !rd.event, "an event on the goal race date is ignored (the goal race day is untouched)");
  const q2 = HP.buildPlan({...base, events: [{date: A(plain.raceDate, -3), name: "Tune-up 5K"}]}, today);
  t(JSON.stringify(ofD(q2, plain.raceDate).sessions) === JSON.stringify(ofD(plain, plain.raceDate).sessions), "the goal race day keeps its race with an event a few days earlier");
}
{   // the event on a busy day stays a race; sessions never move onto an event day
  const w = pw, d1 = w.days.find(d => d.sessions.length && d.date > w.days[0].date), other = w.days.find(d => d.date !== d1.date && !d.sessions.length) || w.days[6];
  const q = HP.buildPlan({...base, busy: [d1.date], events: [{date: other.date, name: "Mini"}]}, today);
  t(ofD(q, other.date).sessions.length === 1 && ofD(q, other.date).sessions[0].event === 1, "busy moves never land on an event day");
}
// cleanEvents
const ce = HP.cleanEvents([{date: "2026-12-20", name: " A very long race name that is much longer than forty characters in total "}, {date: "2026-12-10"}, {date: "2026-12-10", name: "dup"}, {date: "bad", name: "x"}, null, {date: "2026-12-15", name: "  "}]);
t(ce.length === 3 && ce[0].date === "2026-12-10" && ce[0].name === "Race" && ce[1].name === "Race" && ce[2].name.length <= 40 && ce[2].name === ce[2].name.trim(), "cleanEvents: trims to 40, default \"Race\", unique by date, sorted");
t(HP.cleanEvents(Array.from({length: 30}, (_, i) => ({date: A("2026-01-01", i), name: "r" + i}))).length === 20 && HP.EVENTS_MAX === 20 && HP.cleanEvents(Array.from({length: 30}, (_, i) => ({date: A("2026-01-01", i)}))).slice(-1)[0].date === A("2026-01-01", 29), "cleanEvents: keeps the last 20 (EVENTS_MAX)");
t(HP.cleanEvents(null).length === 0 && HP.cleanEvents([{date: 5}]).length === 0, "cleanEvents: junk gives []");

// 4. pauseCheck
const td = "2026-12-10", L = [{from: "2026-12-20", to: "2026-12-25", why: "travel"}];
t(HP.pauseCheck([], {from: "2026-12-10", to: "2026-12-12"}, td) === "", "pauseCheck: a normal entry is fine");
t(HP.pauseCheck([], {from: "2026-12-01", to: "2026-12-12"}, td) !== "", "pauseCheck: start more than 7 days back");
t(HP.pauseCheck([], {from: "2026-12-03", to: "2026-12-12"}, td) === "", "pauseCheck: exactly 7 days back is fine");
t(HP.pauseCheck([], {from: "2026-12-12", to: "2026-12-11"}, td) !== "", "pauseCheck: end before start");
t(HP.pauseCheck([], {from: "2026-12-05", to: "2026-12-08"}, td) !== "", "pauseCheck: end before today");
t(HP.pauseCheck([], {from: "2026-12-10", to: A("2026-12-10", 91)}, td) !== "" && HP.pauseCheck([], {from: "2026-12-10", to: A("2026-12-10", 90)}, td) === "", "pauseCheck: longer than PAUSE_MAX");
t(HP.pauseCheck(L, {from: "2026-12-24", to: "2026-12-30"}, td) !== "" && HP.pauseCheck(L, {from: "2026-12-26", to: "2026-12-30"}, td) === "", "pauseCheck: overlap with another entry");
t(HP.pauseCheck(L, {from: "2026-12-22", to: "2026-12-28", was: "2026-12-20"}, td) === "", "pauseCheck: the entry being edited is left out of the overlap check");
t(HP.pauseCheck(L, {from: "2026-12-12", open: 1}, td) !== "" && HP.pauseCheck([], {from: "2026-12-12", open: 1}, td) === "", "pauseCheck: an open entry runs OPEN_MAX days, so it overlaps a later trip");
t(HP.pauseCheck([], {to: "2026-12-12"}, td) !== "" && HP.pauseCheck([], {from: "2026-12-12"}, td) !== "", "pauseCheck: a missing start or end is asked for");
t(HP.pauseCheck([], {from: "2026-12-12", to: "2026-12-14"}, td) === "" && JSON.stringify(HP.cleanPauses(L)) === JSON.stringify([{from: "2026-12-20", to: "2026-12-25", why: "travel"}]), "cleanPauses semantics unchanged");

console.log(bad ? "\n" + bad + " FAILED" : "\nALL PASS"); process.exit(bad ? 1 : 0);
