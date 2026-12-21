// One workout of every kind, straight from the plan engine, for the test app. node gen.mjs > App/items.json
import "../../units.js"; import "../../plan.js";
const HP = globalThis.HP, all = [], seen = new Set();
for (const goal of ["5k", "marathon", "hyrox", "tri_olympic", "swim", "bike", "everyday"]) for (const lv of ["New", "Some"]){
  const p = {name: "C", goal, raceDate: "2027-04-04", weekly: lv === "New" ? 0 : 20, longest: lv === "New" ? 0 : 8, prDist: "5k", prTime: 1500, days: [0, 1, 2, 3, 4, 5, 6], longDay: 6, lifts: 2, liftExp: lv, weight: 170,
    start: "2026-12-14", built: "2026-12-14", pv: 4, hours: 8, fitLevel: lv.toLowerCase(), swimLevel: "ok", longRide: 25, cardio: 3};
  const P = HP.buildPlan(p, "2026-12-21");
  for (const w of P.weeks) for (const d of w.days) d.sessions.forEach(s => {
    const k = s.type + "|" + s.title.replace(/[\d.]+/g, "#"); if (seen.has(k)) return; seen.add(k);
    const x = HP.appleWorkout(P, s, {}, null, d.date); if (x) all.push({type: s.type, title: s.title, w: x});
  });
}
// a walk is only ever a swap the member picks, so no plan has one of its own
{ const s = {type: "walk", title: "Brisk walk · 30 min", min: 30, why: "Keeps you moving.", steps: [["Brisk walk for 30 min", null, null]]}, P = HP.buildPlan({name: "C", goal: "5k", raceDate: "2027-04-04", weekly: 10, longest: 4, prDist: "none", days: [0, 2, 4], longDay: 6, start: "2026-12-14", built: "2026-12-14", pv: 4}, "2026-12-21");
  all.push({type: s.type, title: s.title, w: HP.appleWorkout(P, s, {}, null, "2026-12-22")}); }
// the ones scheduled and photographed: [what it is, how to find it], best match = most steps
const size = x => x.w.blocks.reduce((a, b) => a + b.steps.length, 0), KIND = [["easy-run", x => x.type === "easy" && x.w.act === "running"], ["interval-run", x => x.type === "workout" && x.w.blocks.some(b => b.n > 3)],
  ["long-run", x => x.type === "long"], ["lift", x => x.type === "lift"], ["ride", x => x.type === "bike" && x.w.blocks.some(b => b.n > 1)], ["swim", x => x.type === "swim" && x.w.blocks.some(b => b.n > 1)],
  ["brick-run", x => /brick/i.test(x.title) && x.w.act === "running"], ["brick-ride", x => /^Long ride/.test(x.title)], ["hyrox", x => x.type === "hyrox"], ["race-day", x => x.type === "race"],
  ["circuit", x => x.type === "cardio"], ["walk", x => x.type === "walk"]];
const pick = KIND.map(([kind, f]) => { const c = all.filter(f).sort((a, b) => size(b) - size(a))[0]; return c ? {kind, ...c} : {kind, missing: true}; });
console.error(all.length + " different workouts; " + pick.map(x => x.kind + (x.missing ? " MISSING" : " (" + x.title + ")")).join(", "));
console.log(JSON.stringify({pick: pick.filter(x => !x.missing), all}));
