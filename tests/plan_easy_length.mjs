// Run with node tests/plan_easy_length.mjs. Version 4 is the saved Build 12 plan.
// This checks the version 5 rule. Version 6 changes 5K, 10K and first-marathon plans on purpose: its easy runs are checked in plan_four_fixes.mjs.
import assert from "node:assert/strict";
import "../plan.js";
const p = {goal:"half", raceDate:"2027-04-18", goalSec:6300, prDist:"10k", prSec:2940,
  weekly:22, longest:9, days:[1,3,5,6], longDay:6, lifts:2, liftDays:[0,4], liftExp:"Some",
  start:"2026-12-28", built:"2026-12-23", pv:5, rwFit:1};
const runs = opts => HP.buildPlan({...p, ...opts}, p.built).weeks.map(w =>
  w.days.flatMap(d => d.sessions).filter(s => s.mi));
const miles = week => week.map(s => s.mi);
const totals = weeks => weeks.map(w => miles(w).reduce((a,b) => a+b, 0));
const saved = runs({pv:4}), fresh = runs({});
console.log("Saved", miles(saved[5]), totals(saved));
console.log("New", miles(fresh[5]), totals(fresh));
assert.deepEqual(miles(saved[5]), [4.5,5.5,10,10]);
assert.deepEqual(miles(fresh[5]), [6.5,6.5,7,10]);
assert.deepEqual(totals(fresh), totals(saved));
assert.deepEqual(fresh.at(-1), saved.at(-1));
assert.equal(runs({shortDays:[{d:5, mi:9}]})[5].find(s => s.type === "easy").mi, 7);
assert.equal(HP.planOffer({...p, pv:4}, p.built), null);

const exceptions = [];
let checked = 0, shorter = 0, maxDrop = 0;
for (const days of [[1,3,6], p.days]){
  for (const goal of ["5k","10k","half","marathon"]){
    for (let weekly = 10; weekly <= 40; weekly++){
      const opts = {days, goal, weekly, longest:Math.round(weekly * .4), goalSec:null};
      const weeks = HP.buildPlan({...p, ...opts}, p.built).weeks;
      const old = HP.buildPlan({...p, ...opts, pv:4}, p.built).weeks;
      for (const [i,w] of weeks.entries()){
        const sessions = w.days.flatMap(d => d.sessions);
        if (sessions.some(s => s.type === "race")) continue;
        const long = sessions.find(s => s.type === "long").mi;
        assert.equal(long, old[i].days.flatMap(d => d.sessions).find(s => s.type === "long").mi);
        w.days.forEach((d,k) => assert.ok(d.sessions.filter(s => s.mi).length <= old[i].days[k].sessions.filter(s => s.mi).length));
        if (w.miles < old[i].miles) shorter++;
        maxDrop = Math.max(maxDrop, old[i].miles - w.miles);
        const min = w.target < 12 ? 1.5 : w.target < 25 ? 2.5 : 3;
        for (const s of sessions.filter(s => s.type === "easy")){
          assert.ok(s.mi <= Math.max(min, HP.half(long * .7)));
          if (s.mi >= long){
            assert.equal(s.mi, min);
            exceptions.push([days.length,goal,weekly,i+1,s.mi,long]);
          }
        }
        checked++;
      }
    }
  }
}
console.log({checked, shorter, maxDrop, exceptions});
for (const days of [[0,1,3,5,6],[0,1,2,3,5,6]]){
  const opts = {days, weekly:65, longest:14, peak:75};
  const weeks = runs(opts);
  assert.deepEqual(weeks, runs({...opts, pv:4}));
  assert.ok(weeks.flat().some(s => s.title.startsWith("Medium-long")));
}
