// Week view states + time off (Dec 10, 2026): sessCat, dayBlocks (done/missed/planned/skipped/away/none), pause cleaning,
// the ramp back (rampOf / rampShare / applyPause), pauseOn, pauseNext and the worker's quiet pushes. Plan logic only, no browser.
//   node tests/week_states.mjs
import "../plan.js";
const HP = globalThis.HP; let bad = 0;
const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const today = "2026-11-30";   // a Monday
const base = {goal: "half", raceDate: "2027-03-07", days: [0, 1, 3, 5, 6], longDay: 6, weekly: 25, longest: 10, age: 30, lifts: 2, liftExp: "Some", built: "2026-11-02"};
const A = (d, n) => HP.addDays(d, n), mi = s => s.mi > 0 ? s.mi : 0;
const flat = pl => pl.weeks.flatMap(w => w.days), sum = d => d.sessions.reduce((a, s) => a + mi(s), 0);

// 1. sessCat
const cat = {race: "race", long: "long", workout: "tempo", easy: "easy", lift: "strength", bike: "cross", swim: "cross", cardio: "cross", walk: "cross", hyrox: "cross"};
t(Object.entries(cat).every(([ty, c]) => HP.sessCat({type: ty}) === c), "sessCat maps every type");
t(HP.sessCat({type: "easy", long: true}) === "long" && HP.sessCat(null) === null, "sessCat: s.long wins, null -> null");

// 2. dayBlocks
const plain = HP.buildPlan(base, today), pd = flat(plain), now = A(today, 14);   // the plan is built on `today`; the week view reads it two weeks later
const firstRun = pd.find(d => d.date < now && d.sessions.length > 1) || pd.find(d => d.date < now && d.sessions.length);
const past = firstRun.date, fut = pd.find(d => d.date > now && d.sessions.length).date, tod = pd.find(d => d.date >= now && d.sessions.length).date;
const st = (pl, d, dn, td = now) => HP.dayBlocks(pl, d, dn, td).map(b => b.state);
t(st(plain, past, []).every(s => s === "missed") && st(plain, past, [1]).join() === ["done", ...st(plain, past, []).slice(1)].join(), "past: not done = missed, done[0] = done");
t(st(plain, fut, []).every(s => s === "planned") && st(plain, tod, []).every(s => s === "planned"), "today and future not done = planned");
t(st(plain, tod, [1, 1, 1], tod).every((s, i) => i >= plain.weeks.flatMap(w => w.days).find(d => d.date === tod).sessions.length || s === "done"), "today done = done");
const sk = HP.buildPlan({...base, skips: [past + "-0"]}, today);
t(st(sk, past, [])[0] === "skipped" && !st(sk, past, []).includes("missed") === (firstRun.sessions.length === 1), "past skipped session is skipped, not missed");
const pz = HP.buildPlan({...base, pauses: [{from: A(today, 2), to: A(today, 5), why: "sick"}]}, today);
const pb = HP.dayBlocks(pz, A(today, 3), [], now);
t(pb.length === 1 && pb[0].cat === "away" && pb[0].state === "away" && pb[0].why === "sick", "paused day: one away block with why");
t(HP.dayBlocks(pz, A(today, 3), [], now).every(b => b.state !== "missed"), "paused past day is never missed");
const old = HP.buildPlan({...base, built: now}, today);
t(st(old, past, []).every(s => s === "none"), "past date before built = none");
t(HP.dayBlocks(plain, pd.find(d => !d.sessions.length).date, [], now).length === 0, "rest day = no blocks");
const so = A(today, 14), sp = HP.buildPlan({...base, start: HP.mondayOf(so), startOn: so}, today);
t(HP.dayBlocks(sp, A(so, -1), [], today).length === 0 && HP.dayBlocks(sp, so, [], today).length === HP.dayOf(sp, so).sessions.length, "before startOn = no blocks");
t(pd.filter(d => d.date >= today).slice(0, 14).every(d => HP.dayBlocks(plain, d.date, [], today).map(b => b.cat).join() === d.sessions.map(HP.sessCat).join()), "block cats match sessCat of the sessions");

// 3. pause cleaning
const OM = HP.OPEN_MAX, f0 = "2026-12-10";
const o = HP.cleanPauses([{from: f0, open: 1, why: "injured"}])[0];
t(o.to === A(f0, OM - 1) && o.open === 1 && o.why === "injured", "open pause cleans to from + OPEN_MAX-1, keeps open and why");
t(HP.cleanPauses([{from: f0, to: A(f0, 3), why: "bogus"}])[0].why === undefined, "unknown why is dropped");
t(HP.cleanPauses([{from: f0, to: A(f0, 90)}]).length === 1 && HP.cleanPauses([{from: f0, to: A(f0, 91)}]).length === 0, "dated pause < PAUSE_MAX kept, longer dropped");
t(HP.cleanPauses([{from: f0, to: A(f0, 4)}])[0].to === A(f0, 4), "old {from,to} entries still work");

// 4. ramp
const R = (n, why) => HP.rampOf({from: f0, to: A(f0, n - 1), why});
t(R(1).days === 2 && R(2).days === 3 && R(6).days === 7 && R(7).days === 14 && R(20).days === 14, "ramp days: 2 after 1d, 3 after 2d, 7 under a week, 14 from a week");
const f = [1, 3, 5, 10, 20, 40].map(n => R(n).f0);
t(f.every((x, i) => i === 0 || x < f[i - 1]), "f0 falls the longer the time off: " + f);
t(R(1, "injured").f0 < R(1, "sick").f0 && R(2, "injured").f0 < R(2, "sick").f0, "1 and 2 day injured pauses start lower");
t(!HP.pauseCheck([], {from: A(today, -10), to: today, was: A(today, -10)}, today), "pauseCheck allows editing an ongoing pause started >7 days ago when start stays the same");
t(R(10, "injured").f0 < R(10, "sick").f0 && R(10, "surgery").f0 < R(10, "sick").f0 && R(10, "travel").f0 > R(10, "sick").f0, "injured/surgery lower, travel higher");
t(R(3, "travel").f0 <= .85 && R(40, "surgery").f0 >= .3, "f0 clamped to [0.3, 0.85]");
const pp = {from: f0, to: A(f0, 19)}, sh = Array.from({length: 16}, (_, k) => HP.rampShare(pp, A(pp.to, 1 + k)));
t(sh.every((x, i) => i === 0 || x >= sh[i - 1]) && sh[14] === 1 && sh[0] === HP.rampOf(pp).f0 && sh[0] < 1, "rampShare climbs, is 1 the day after the ramp");

const from = A(plain.start, 21), to = A(from, 19), why = "sick";
const pl = HP.buildPlan({...base, pauses: [{from, to, why}]}, today), days = flat(pl), at = d => days.find(x => x.date === d), atP = d => pd.find(x => x.date === d);
const ramp = Array.from({length: 14}, (_, k) => A(to, k + 1)), rd = ramp.filter(d => at(d).sessions.length);
const rruns = ramp.flatMap(d => at(d).sessions.filter(s => s.mi > 0));
t(rruns.length > 0 && rruns.every(s => (s.type === "easy" || s.type === "long") && (s.k === "E" || s.k === "L") && s.back === 1), "ramp runs are easy/long, k E/L, back:1");
t(ramp.every(d => sum(at(d)) <= sum(atP(d)) + 1e-9) && !ramp.some(d => at(d).sessions.some(s => s.type === "workout")), "ramp: no day above plan miles, no workout");
const tot = ds => ds.reduce((a, d) => a + sum(at(d)), 0), totP = ds => ds.reduce((a, d) => a + sum(atP(d)), 0);
t(tot(ramp) < totP(ramp) * .85, "ramp miles clearly below plain (" + tot(ramp).toFixed(1) + " vs " + totP(ramp).toFixed(1) + ")");
const d15 = A(to, 15);
t(JSON.stringify(at(d15).sessions.map(s => s.title)) === JSON.stringify(atP(d15).sessions.map(s => s.title)), "day 15 after matches the plain plan");
t(ramp.every(d => HP.dayBlocks(pl, d, [], A(to, 30)).every(b => b.back === 1)) && HP.dayBlocks(pl, d15, [], A(to, 30)).every(b => b.back === 0), "dayBlocks back:1 on ramp days only");
let none = true; for (let d = from; d <= to; d = A(d, 1)) if (at(d).sessions.length) none = false;
t(none, "no sessions on paused days (none put back)");
t(ramp.every(d => at(d).sessions.length <= atP(d).sessions.length) && ramp.every(d => at(d).sessions.length > 0 || atP(d).sessions.length === 0), "ramp adds no sessions, drops none");
// longer pause starts lower
const s40 = HP.rampShare({from, to: A(from, 39)}, A(from, 40)), s5 = HP.rampShare({from, to: A(from, 4)}, A(from, 5));
t(s40 < s5, "40-day pause starts lower than 5-day (" + s40 + " < " + s5 + ")");
// an open pause ended early ramps from its real length
const early = HP.buildPlan({...base, pauses: [{from, to: A(from, 9), why: "injured"}]}, today);   // the app drops `open` and stores to = yesterday when it is ended
t(HP.pauseOn(early, A(from, 9)) && !HP.pauseOn(early, A(from, 10)) && HP.backFrom(early, A(from, 10)) && HP.rampOf(HP.pauseOn(early, from)).out === 10 && HP.rampOf(HP.pauseOn(early, from)).days === 14, "ended-early open pause ramps from its real 10 days");

// 5. pauseOn / pauseNext / quiet pushes
t(!!HP.pauseOn(pl, from) && !HP.pauseOn(plain, today) && !HP.pauseOn(pl, ramp[0]), "pauseOn: true on a paused day, false on a normal day and on ramp days");
{ const src = (await import("node:fs")).readFileSync(new URL("../api/worker.js", import.meta.url), "utf8");
  t((src.match(/HP\.pauseOn\(/g) || []).length >= 5, "worker keeps wake, morning, bedtime, weekly and stress pushes quiet on time off");
  t(/HP\.pauseOn\(u\.plan, tm\)/.test(src), "bedtime push checks tomorrow for time off"); }
t(HP.pauseNext(pl, from).from === from && HP.pauseNext(pl, A(from, -30)).from === from && HP.pauseNext(pl, A(to, 1)) === null && HP.pauseNext(plain, today) === null, "pauseNext: current, upcoming, else null");
console.log(bad ? bad + " failed" : "ALL PASS"); process.exit(bad ? 1 : 0);
