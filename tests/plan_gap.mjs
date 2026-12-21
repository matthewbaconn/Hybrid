// Base weeks before a far-off race (Dec 11, 2026). A member who signed up Dec 7 for a Sep 1, 2027 marathon at about
// 15 mi a week saw "Your plan starts Monday, Mar 22" and an empty Today for 15 weeks: the builder moved the start to 24
// weeks before the race. Now the gap from the start day is filled with base weeks and the race block is unchanged.
//   node tests/plan_gap.mjs   (also run by tests/plan_features.mjs in the PR checks)
import "../plan.js";
const HP = globalThis.HP; let bad = 0;
const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const today = "2026-12-11";
const base = {goal: "marathon", raceDate: "2027-09-01", weekly: 15, longest: 5, days: [1, 3, 4, 5, 6], longDay: 6, lifts: 2, liftExp: "Some", start: "2026-12-07", built: "2026-12-07", pv: 3};
const mi = w => w.days.reduce((a, d) => a + d.sessions.reduce((b, s) => b + (s.mi || 0), 0), 0);
const sess = w => w.days.flatMap(d => d.sessions);
const strip = w => JSON.stringify(w.days.map(d => d.sessions.map(s => [s.type, s.title, s.mi])));

for (const [label, p] of [["v3 running plan", base], ["older running plan (pv 2)", {...base, pv: 2}], ["HYROX plan", {...base, goal: "hyrox", hours: 6}], ["triathlon plan", {...base, goal: "tri_olympic", hours: 7}]]){
  const pl = HP.buildPlan(p, today);
  t(pl.start === "2026-12-07", label + ": plan starts on the member's start week, not 24 weeks before the race (" + pl.start + ")");
  const d = HP.dayOf(pl, today), wk = pl.weeks[HP.weekIdx(pl, today)];
  t(!!d && !!wk && sess(wk).length > 0, label + ": today's week has workouts");
  t(pl.raceStart && pl.raceStart > today, label + ": the race block starts later (" + pl.raceStart + ")");
  const k = pl.weeks.findIndex(w => w.start === pl.raceStart), gap = pl.weeks.slice(0, k);
  t(k > 0 && gap.every(w => /^Base/.test(w.phase) && w.gap), label + ": every week before the race block is a base week (" + k + ")");
  t(gap.every(w => !sess(w).some(s => s.type === "race")), label + ": no race in the base weeks");
  t(pl.weeks.every((w, i) => w.n === i + 1), label + ": weeks are numbered 1 to " + pl.weeks.length);
  t(pl.weeks.every((w, i) => w.start === HP.addDays(pl.start, i * 7)), label + ": weeks follow on with no hole");
  t(gap.flatMap(w => w.days).every(x => x.date < HP.GAP_FROM ? x.pre && !x.sessions.length : true), label + ": days before the fix stay empty and marked pre (nothing missed)");
  t(gap.every(w => sess(w).every(s => !s.o || s.o.startsWith(w.days.find(x => x.sessions.includes(s)).date))), label + ": each base session's key is its own day");
  // the race block is exactly what it was before
  const old = HP.buildPlan({...p, start: pl.raceStart}, today), blk = pl.weeks.slice(k);
  t(blk.length === old.weeks.length && blk.every((w, i) => strip(w) === strip(old.weeks[i])), label + ": the race block itself is unchanged");
  const lifts = sess(pl.weeks[k]).filter(s => s.type === "lift").length;
  t(gap.slice(1).every(w => sess(w).filter(s => s.type === "lift").length === lifts), label + ": base weeks keep the lifts of the plan's first week (" + lifts + ")");
}

// gentle: no base week over 115% of current volume; every 4th lighter; nothing over the race block's first long run by more than 1 mi
{
  const pl = HP.buildPlan(base, today), k = pl.weeks.findIndex(w => w.start === pl.raceStart), gap = pl.weeks.slice(0, k);
  const first = pl.weeks[k], firstMi = mi(first);
  t(gap.slice(1).every(w => mi(w) <= firstMi * 1.15 + .5), "base weeks stay near current volume (max " + Math.max(...gap.map(mi)) + " vs " + firstMi + ")");
  t(gap.filter((w, i) => i % 4 === 3).every(w => /lighter/.test(w.phase) && mi(w) < firstMi), "every 4th base week is lighter");
  const L = w => Math.max(0, ...sess(w).filter(s => s.type === "long").map(s => s.mi));
  t(gap.every(w => L(w) <= L(first) + 1), "long runs in base weeks stay within 1 mi of the race block's first long run");
  t(gap.every(w => sess(w).filter(s => s.type === "easy" || s.type === "long").every(s => !/· [\d.]+ mi$/.test(s.title) || s.title.endsWith("· " + s.mi + " mi"))), "run titles match their miles");
  t(gap.every(w => Math.abs(w.miles - Math.round(mi(w) * 2) / 2) < .01), "week totals match the sessions");
}

// unchanged cases
{
  const near = HP.buildPlan({...base, raceDate: "2027-04-04"}, today);
  t(near.start === "2026-12-07" && !near.raceStart && !near.weeks.some(w => w.gap), "a race under 24 weeks away: plan exactly as before");
  const on = HP.buildPlan({...base, start: "2026-06-01", raceDate: "2027-03-01"}, today);
  t(!on.raceStart && !on.weeks.some(w => w.gap) && on.start === "2026-09-21", "a member already on their race block (started before the fix): plan exactly as before");
  const fit = HP.buildPlan({...base, goal: "fitness", raceDate: null}, today);
  t(!fit.raceStart && fit.start === "2026-12-07", "no race: plan exactly as before");
  const later = HP.buildPlan({...base, start: "2027-01-04", startOn: "2027-01-04"}, today);
  t(later.start === "2027-01-04" && later.weeks[0].gap && HP.dayOf(later, "2027-01-05").sessions.length > 0, "a start day in January: base weeks from that day");
  // Dec 12: a Saturday start day with a race under 24 weeks away must not grow an extra week (iPhone screen test caught it)
  for (const pv of [2, 3]){
    const sat = HP.buildPlan({...base, pv, start: "2026-12-12", raceDate: "2027-04-20"}, "2026-12-12");
    t(!sat.raceStart && !sat.weeks.some(w => w.gap) && sat.start <= "2026-12-12", "pv " + pv + ": a Saturday start day with a near race: no base week added (" + sat.start + ")");
    const far = HP.buildPlan({...base, pv, start: "2026-12-12"}, "2026-12-12"), d0 = far.weeks[0].days;
    t(far.raceStart && far.weeks[0].gap && d0.every(x => x.date < "2026-12-12" ? x.pre && !x.sessions.length : true) && far.weeks.every((w, i) => w.start === HP.addDays(far.start, i * 7)), "pv " + pv + ": a Saturday start day with a far race: base weeks line up with the race block, days before the start stay empty");
    t(HP.dayOf(far, "2026-12-12") && HP.addDays(far.start, 13) >= "2026-12-12", "pv " + pv + ": the first base week holds the start day");
  }
  const fut = HP.buildPlan(base, "2027-01-20"), wk = fut.weeks[HP.weekIdx(fut, "2027-01-20")];
  t(fut.start === "2026-12-07" && sess(wk).length > 0, "built again later in the gap: same start, this week still has workouts");
}

// Dec 21: a plan built from SAFE21 on builds over up to 40 weeks itself, so a race 39 weeks out climbs from week 1 with no
// flat gap weeks; one built before keeps its gap weeks exactly as above (the app rebuilds from the saved profile on load)
{
  const nw = {...base, start: "2026-12-21", built: "2026-12-21"}, pl = HP.buildPlan(nw, "2026-12-21");
  t(pl.start === "2026-12-21" && !pl.raceStart && pl.weeks.every(w => !w.gap), "built from Dec 21, race 37 weeks out: one plan from the start week, no flat gap weeks");
  t(Math.max(...pl.weeks.slice(4, 8).map(w => w.miles)) > pl.weeks[0].miles + 1, "built from Dec 21: climbs in the first 8 weeks (" + pl.weeks.slice(0, 8).map(w => w.miles).join(" ") + ")");
  const far = HP.buildPlan({...nw, raceDate: "2027-11-28"}, "2026-12-21");
  t(!far.raceStart && far.weeks.every(w => !w.gap), "built from Dec 21, race 50 weeks out: one 50-week plan, no flat gap weeks");
  t(Math.max(...far.weeks.slice(4, 8).map(w => w.miles)) > far.weeks[0].miles + 1, "built from Dec 21, race 50 weeks out: climbs in the first 8 weeks");
  const yr = HP.buildPlan({...nw, raceDate: "2028-01-30"}, "2026-12-21");
  t(yr.raceStart && yr.weeks.filter(w => w.gap).length === 6, "built from Dec 21, race 58 weeks out: 52-week plan, 6 base weeks before it");
}

console.log(bad ? bad + " FAILED" : "ALL PASS");
export default bad;
if (process.argv[1] && process.argv[1].endsWith("plan_gap.mjs")) process.exit(bad ? 1 : 0);
