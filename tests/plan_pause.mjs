// Pause my plan (gap radar Nov 27, 2026: Runna reviewers ask for a pause / report-injury option).
// Plan logic only: paused days rest, a race day stays, the 7 days after ease back in, bad entries are ignored.
//   node tests/plan_pause.mjs            (the app side is checked with a browser: PAUSE_UI=1 SITE=<local copy>)
import "../plan.js";
const HP = globalThis.HP; let bad = 0;
const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const today = "2026-11-30";   // a Monday
const base = {goal: "half", raceDate: "2027-03-07", days: [0, 1, 3, 5, 6], longDay: 6, weekly: 25, longest: 10, age: 30, lifts: 2, liftExp: "Some"};
const plain = HP.buildPlan(base, today);
const from = HP.addDays(plain.start, 14), to = HP.addDays(from, 4);   // a 5-day pause in week 3
const pl = HP.buildPlan({...base, pauses: [{from, to}]}, today);
const days = pl.weeks.flatMap(w => w.days), plainDays = plain.weeks.flatMap(w => w.days), at = d => days.find(x => x.date === d), atP = d => plainDays.find(x => x.date === d);
let allRest = true; for (let d = from; d <= to; d = HP.addDays(d, 1)) if (at(d).sessions.length || !at(d).paused) allRest = false;
t(allRest, "every paused day is a rest day marked paused");
t(!at(HP.addDays(from, -1)).paused && at(HP.addDays(from, -1)).sessions.length === atP(HP.addDays(from, -1)).sessions.length, "the day before the pause is untouched");
const backDays = []; for (let k = 1; k <= 7; k++) backDays.push(HP.addDays(to, k));
const backRuns = backDays.flatMap(d => at(d).sessions.filter(s => s.mi > 0));
t(backRuns.length > 0 && backRuns.every(s => (s.type === "easy" || s.type === "long") && s.back === 1 && (s.k === "E" || s.k === "L")), "the week back: every run is easy and marked back");
t(backDays.every(d => { const a = at(d).sessions.filter(s => s.mi > 0).reduce((x, s) => x + s.mi, 0), b = atP(d).sessions.filter(s => s.mi > 0).reduce((x, s) => x + s.mi, 0); return a <= b; }), "the week back: no day has more miles than planned");
t(backDays.some(d => atP(d).sessions.some(s => s.type === "workout")) ? backDays.every(d => !at(d).sessions.some(s => s.type === "workout")) : true, "the week back: no hard workout");
t(at(backDays[0]).sessions.filter(s => s.mi > 0).every(s => /Easing back in/.test(s.why) && s.was), "a run in the week back says why and keeps the planned title");
const after = HP.addDays(to, 8);
t(JSON.stringify(at(after).sessions.map(s => s.title)) === JSON.stringify(atP(after).sessions.map(s => s.title)), "8 days after the pause the plan is back to normal");
const wi = pl.weeks.findIndex(w => from >= w.start && from <= HP.addDays(w.start, 6));
t(pl.weeks[wi].miles < plain.weeks[wi].miles, "the paused week's miles are re-added (" + plain.weeks[wi].miles + " -> " + pl.weeks[wi].miles + ")");
// a race inside a pause stays
const rp = HP.buildPlan({...base, raceDate: HP.addDays(today, 30), pauses: [{from: HP.addDays(today, 28), to: HP.addDays(today, 31)}]}, today);
const rd = rp.weeks.flatMap(w => w.days).find(d => d.date === HP.addDays(today, 30));
t(rd.sessions.length === 1 && rd.sessions[0].type === "race" && !rd.paused, "a race day inside a pause keeps the race");
// the member's own workout in the week back stays as they picked it
const own = backDays.find(d => atP(d).sessions.some(s => s.mi > 0));
const ci = atP(own).sessions.findIndex(s => s.mi > 0);
const cu = HP.buildPlan({...base, pauses: [{from, to}], custom: {[own + "-" + ci]: {type: "easy", title: "My trail run", mi: 5, steps: [["Trails, easy", 5, "E"]]}}}, today);
t(cu.weeks.flatMap(w => w.days).find(d => d.date === own).sessions[ci].title === "My trail run", "a workout the member changed is left alone in the week back");
// bad entries never break a plan
for (const junk of [null, "x", [{from: "nope", to: "2026-12-01"}], [{from: "2026-12-05", to: "2026-12-01"}], [{from: "2026-12-01", to: "2027-04-01"}], [{from: 1, to: 2}]]){
  const j = HP.buildPlan({...base, pauses: junk}, today);
  t(JSON.stringify(j.weeks.map(w => w.miles)) === JSON.stringify(plain.weeks.map(w => w.miles)), "ignored: " + JSON.stringify(junk));
}
t(HP.pauseOn(pl, from) && HP.pauseOn(pl, from).to === to && !HP.pauseOn(pl, HP.addDays(to, 1)), "pauseOn finds the pause");
t(HP.backFrom(pl, HP.addDays(to, 1)) && !HP.backFrom(pl, HP.addDays(to, 8)), "backFrom finds the week back");
// multisport plan: paused days rest, the week back keeps sessions with an easier note
const hy = HP.buildPlan({goal: "hyrox", raceDate: "2027-03-07", days: [0, 1, 3, 5, 6], longDay: 6, weekly: 15, longest: 6, hours: 5}, today);
const hf = HP.addDays(hy.start, 14), hyp = HP.buildPlan({goal: "hyrox", raceDate: "2027-03-07", days: [0, 1, 3, 5, 6], longDay: 6, weekly: 15, longest: 6, hours: 5, pauses: [{from: hf, to: HP.addDays(hf, 2)}]}, today);
const hd = hyp.weeks.flatMap(w => w.days), hb = hd.filter(d => d.date > HP.addDays(hf, 2) && d.date <= HP.addDays(hf, 9)).flatMap(d => d.sessions);
t(hd.filter(d => d.date >= hf && d.date <= HP.addDays(hf, 2)).every(d => d.paused && !d.sessions.length), "HYROX: paused days rest");
t(hb.length && hb.every(s => s.back === 1 && /Easing back in/.test(s.why)), "HYROX: every session in the week back is marked easier");
// 1-day and 2-day absences adjust paused day(s), short ramp back, and week totals
const d1 = HP.addDays(plain.start, 14), p1 = HP.buildPlan({...base, pauses: [{from: d1, to: d1, why: "travel"}]}, today);
const p1Days = p1.weeks.flatMap(w => w.days), at1 = d => p1Days.find(x => x.date === d);
t(at1(d1).paused && !at1(d1).sessions.length, "1-day pause: paused day rests");
const r1Days = [1, 2].map(k => HP.addDays(d1, k)).filter(d => at1(d).sessions.length);
t(r1Days.length > 0 && r1Days.every(d => at1(d).back === 1) && !at1(HP.addDays(d1, 3)).back, "1-day pause: ramp days with sessions ease back, day 3 is back to normal");
t(JSON.stringify(at1(HP.addDays(d1, 3)).sessions.map(s => s.title)) === JSON.stringify(atP(HP.addDays(d1, 3)).sessions.map(s => s.title)), "1-day pause: day 3 matches plain plan");
t(p1.weeks[2].miles < plain.weeks[2].miles, "1-day pause: week miles adjusted (" + plain.weeks[2].miles + " -> " + p1.weeks[2].miles + ")");

const d2Start = HP.addDays(plain.start, 17), d2End = HP.addDays(d2Start, 1);   // Thu-Fri: followed by Sat, Sun, Mon (all session days)
const p2 = HP.buildPlan({...base, pauses: [{from: d2Start, to: d2End, why: "sick"}]}, today);
const p2Days = p2.weeks.flatMap(w => w.days), at2 = d => p2Days.find(x => x.date === d);
t(at2(d2Start).paused && at2(d2End).paused && !at2(d2Start).sessions.length && !at2(d2End).sessions.length, "2-day pause: both paused days rest");
const r2Days = [1, 2, 3].map(k => HP.addDays(d2End, k)).filter(d => at2(d).sessions.length);
t(r2Days.length >= 2 && r2Days.every(d => at2(d).back === 1) && !at2(HP.addDays(d2End, 4)).back, "2-day pause: 3-day ramp eases back session days, day 4 is back to normal");
t(JSON.stringify(at2(HP.addDays(d2End, 4)).sessions.map(s => s.title)) === JSON.stringify(atP(HP.addDays(d2End, 4)).sessions.map(s => s.title)), "2-day pause: day 4 matches plain plan");
t(p2.weeks[2].miles < plain.weeks[2].miles, "2-day pause: week miles adjusted (" + plain.weeks[2].miles + " -> " + p2.weeks[2].miles + ")");

console.log(bad ? bad + " failed" : "ALL PASS"); process.exit(bad ? 1 : 0);
