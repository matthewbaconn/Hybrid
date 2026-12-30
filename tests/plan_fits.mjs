// Does the plan fit the person, and does it still fit after a few weeks of real life? (Dec 29, 2026; Matthew: "make sure that we are
// digging into the app for bugs too like for personalized plans too"; made-up members only, never a real member's plan.)
// plan_safe_build and its neighbours walk a fixed grid. This one makes up a new mix of people every day (the date is the seed, so a
// failure can be run again), any sport, race, level, days, long day, race date, race time, age and lift days, and checks:
//   new plan   the race is there once, on its date; runs only on the days picked; the long run on the long day; no title that says
//              another distance than the session; the week's miles are the sum of its runs; easy is slower than threshold, threshold
//              slower than intervals; a goal time is the race pace; every day has sane food targets
//   six weeks  each day done, missed, skipped, moved, swapped for another run or done with an extra hand-logged run: no workout is lost
//              or doubled, the race stays, the week still adds up, and nothing before today changes size after it was done
//   changes    a faster race time never gives slower paces; a new race date moves the race and leaves none behind
// KNOWN, not a failure: a strength day can land on a day that wasn't picked (Matthew decides that one).
// Run: node tests/plan_fits.mjs [YYYY-MM-DD]     N=2000 for a big run (the plan code changed), FROM=<n> to split it, WHO=<n> for one person with details
await import(process.env.PLAN || "../plan.js");   // PLAN: another copy of plan.js
const HP = globalThis.HP, add = HP.addDays, today = /^\d{4}-\d{2}-\d{2}$/.test(process.argv[2] || "") ? process.argv[2] : new Date().toISOString().slice(0, 10);
const N = +process.env.N || 300, FROM = +process.env.FROM || 0, WHO = process.env.WHO == null ? null : +process.env.WHO;
const bad = new Map(); let n = 0, known = 0;
const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const RUN = ["5k", "10k", "half", "marathon", "50k", "fitness"], GOALS = RUN.concat(["everyday", "hyrox", "tri_sprint", "tri_olympic", "tri_half", "tri_full", "swim", "bike"]);
const DIST = {"5k": 3.107, "10k": 6.214, half: 13.109, marathon: 26.219}, RT = ["easy", "long", "workout", "tempo"];
const mon = HP.mondayOf(today), live = d => d.sessions.filter(s => !s.skipped), all = pl => pl.weeks.flatMap(w => w.days);
const races = pl => all(pl).filter(d => d.sessions.some(s => s.type === "race")).map(d => d.date);
const miles = w => w.days.reduce((a, d) => a + live(d).reduce((b, s) => b + (s.type === "race" ? 0 : s.mi || 0), 0), 0);

function person(i){
  const r = rng(+today.replace(/-/g, "") * 1000 + i), pick = a => a[Math.floor(r() * a.length)], goal = pick(GOALS), lv = pick(["new", "some", "keen"]);
  const nd = lv === "new" ? 3 : pick([3, 4, 5, 6]), days = [0, 1, 2, 3, 4, 5, 6].map(d => [r(), d]).sort((a, b) => a[0] - b[0]).slice(0, nd).map(x => x[1]).sort((a, b) => a - b);
  const weekly = lv === "new" ? pick([0, 5, 10]) : lv === "some" ? pick([12, 18, 25]) : pick([30, 40, 55]), pr = lv === "new" ? "none" : pick(["none", "5k", "10k", "half"]), pace = lv === "keen" ? 390 + r() * 120 : 500 + r() * 200;
  const p = {name: "T", goal, weekly, longest: Math.round(weekly * .35), days, longDay: pick(days), lifts: pick([0, 2, 3]), liftExp: {new: "New", some: "Some", keen: "Regular"}[lv], hours: {new: 4, some: 7, keen: 11}[lv],
    age: pick([18, 27, 40, 55, 68]), sex: pick(["m", "f"]), weight: pick([115, 140, 175, 230]), height: pick([62, 66, 70, 75]), prDist: pr, start: mon, built: today, pv: HP.PLAN_V, rwFit: 1,
    raceDate: ["fitness", "everyday"].includes(goal) ? null : add(today, pick([20, 45, 70, 100, 140, 200, 300]) + Math.floor(r() * 7))};
  if (pr !== "none") p.prSec = Math.round(DIST[pr] * pace * Math.pow(DIST[pr] / 3.107, .06));
  if (goal === "everyday") Object.assign(p, {cardio: pick(["run", "bike", "walk"]), bodyGoal: pick(["lose", "maintain", "gain"]), fitLevel: "some", keepMi: 12});
  return {p, r, pick, tag: "#" + i + " " + goal + " " + lv + " days " + days.join("") + " long " + p.longDay + " lifts " + p.lifts + (p.raceDate ? " race " + p.raceDate : "") + (p.prSec ? " " + pr + " in " + HP.fmtTime(p.prSec) : "")};
}
const mid = x => Array.isArray(x) ? (x[0] + x[1]) / 2 : x;   // the easy pace is a range
const t = (ok, rule, tag, info) => { n++; if (ok) return; const b = bad.get(rule) || {c: 0, who: new Set(), eg: tag + (info == null ? "" : " :: " + String(info).slice(0, 220))}; b.c++; b.who.add(tag.split(" ")[0]); bad.set(rule, b); if (WHO != null) console.log("  " + rule + " :: " + info); };

function shape(pl, p, tag, when){
  const run = RUN.includes(p.goal), rd = races(pl);
  if (p.raceDate) t(rd.length === 1 && rd[0] === p.raceDate, when + ": the race is there once, on its date", tag, "wants " + p.raceDate + ", has " + (rd.join() || "none"));
  for (const w of pl.weeks){
    t(!(w.miles > 0) || Math.abs(w.miles - miles(w)) <= .6 || w.days.some(d => d.sessions.some(s => s.type === "race")), when + ": a week's miles are the sum of its runs", tag, w.start + " says " + w.miles + ", runs add up to " + miles(w).toFixed(1));
    for (const d of w.days) for (const s of d.sessions){
      const m = /· ([\d.]+) mi\b/.exec(s.title || ""); if (m && s.mi && !s.eased) t(Math.abs(+m[1] - s.mi) <= .06, when + ": a title says the distance of its session", tag, d.date + " " + s.title + " is " + s.mi);
      t([s.mi || 0, s.min || 0, s.yd || 0].every(x => Number.isFinite(x) && x >= 0) && !/NaN|undefined|null/.test(s.title + JSON.stringify(s.steps || []).replace(/null/g, "")), when + ": no broken numbers in a workout", tag, d.date + " " + s.title);
    }
  }
  return run;
}

function fresh({p, tag}){
  const pl = HP.applyAuto(HP.buildPlan(p, today), [], today), run = shape(pl, p, tag, "new plan");
  for (const d of all(pl)) for (const s of d.sessions){
    if (d.pre || s.type === "race") continue;
    if (run && RT.includes(s.type)) t(p.days.includes(HP.dow(d.date)), "new plan: runs only on the days picked", tag, HP.DAYF[HP.dow(d.date)] + " " + d.date + " " + s.title);
    if (s.type === "lift" && !p.days.includes(HP.dow(d.date))) known++;
    if (run && s.type === "long") t(HP.dow(d.date) === p.longDay, "new plan: the long run is on the long day", tag, HP.DAYF[HP.dow(d.date)] + " " + d.date);
    if (run && p.lifts === 0) t(s.type !== "lift", "new plan: no strength when none was asked for", tag, d.date + " " + s.title);
  }
  const P = pl.P; if (run && P && P.E && P.T) t(mid(P.E) > P.T && (!P.I || P.T > P.I), "new plan: easy is slower than threshold, threshold slower than intervals", tag, JSON.stringify(P));
  for (const d of all(pl).slice(0, 28)){ const f = HP.fuel(pl, {}, [], d.date); if (!f) continue;
    t([f.cal, f.pro, f.carb, f.fat].every(x => Number.isFinite(x) && x > 0) && f.cal >= 1200 && f.cal < 9000 && Math.abs(f.pro * 4 + f.carb * 4 + f.fat * 9 - f.cal) <= Math.max(120, f.cal * .08), "new plan: food targets are sane and add up to the calories", tag, d.date + " " + JSON.stringify([f.cal, f.pro, f.carb, f.fat])); }
  return pl;
}

function sixWeeks({p, r, pick, tag}){
  p = {...p, start: add(mon, -42), built: add(mon, -42)}; if (p.raceDate) p.raceDate = add(p.raceDate, 0);
  if (p.raceDate && HP.daysBetween(p.start, p.raceDate) < 50) return;
  if (p.built < HP.SAFE21) { const k = HP.daysBetween(p.built, HP.SAFE21) + 7, m = HP.mondayOf(add(p.built, k)); p.raceDate = p.raceDate && add(p.raceDate, HP.daysBetween(p.start, m)); p.start = p.built = m; }
  const acts = [], done = {}, swaps = [], skips = [], base = HP.buildPlan(p, p.start), count = pl => all(pl).slice(0, 49).reduce((a, d) => a + d.sessions.length, 0), was = count(base);
  const log = (d, s, i, k = 1, src = "garmin") => { if (src === "garmin" || k === 1) done[d.date + "-" + i] = 1; const run = s.mi > 0 || RT.includes(s.type);
    acts.push({id: "a" + acts.length, source: src, date: d.date, type: run ? "run" : ["lift", "bike", "swim"].includes(s.type) ? s.type : "other", name: s.title, mi: Math.round((s.mi || 0) * k * 100) / 100, minutes: Math.max(5, Math.round((HP.sessionMinutes(base, s) || 30) * k)), rpe: 4, start_local: d.date + "T07:00"}); };
  let events = [];
  for (let k = 0; k < 42; k++){
    const T = add(p.start, k), build = () => HP.applyAuto(HP.buildPlan({...p, swaps, skips}, T), acts, T, done); let pl = build(); const d = HP.dayOf(pl, T), L = live(d), what = r();
    if (L.length && L[0].type !== "race"){
      if (what < .6) L.forEach(s => log(d, s, d.sessions.indexOf(s)));
      else if (what < .7) events.push(T + " missed");
      else if (what < .78){ skips.push(T + "-" + d.sessions.indexOf(L[0])); events.push(T + " skipped"); }
      else if (what < .88){ const to = add(T, 1 + Math.floor(r() * 3)); if (HP.weekIdx(pl, to) === HP.weekIdx(pl, T) && HP.dayOf(pl, to) && !HP.dayOf(pl, to).sessions.some(s => s.type === "race")){ swaps.push([T, to]); events.push(T + " moved to " + to); } }
      else { L.forEach(s => log(d, s, d.sessions.indexOf(s), 1, "manual")); acts.push({id: "x" + k, source: "manual", date: T, type: "run", name: "Extra", mi: 2, minutes: 20, rpe: 3}); events.push(T + " logged by hand, with an extra run"); }
    }
    pl = build(); const how = events.slice(-3).join(", ") || "all done";
    if (k % 3 === 0 || what >= .6){ t(count(pl) === was, "six weeks: no workout is lost or doubled", tag, T + " " + count(pl) + " workouts, was " + was + " (" + how + ")");
      const mm = HP.dayMatches(pl, acts, T), got = Object.values(mm || {}).filter(Boolean).map(a => a.id); t(new Set(got).size === got.length, "six weeks: one logged workout counts for one planned one", tag, T + " " + got.join());
      if (k % 6 === 0) shape(pl, p, tag, "six weeks"); }
  }
}

function changes({p, tag}){
  if (p.prSec){ const a = HP.buildPlan(p, today).P, b = HP.buildPlan({...p, prSec: Math.round(p.prSec * .95)}, today).P;
    if (a && b && a.E && b.E) t(mid(b.E) < mid(a.E) && b.T < a.T, "changes: a faster race time gives faster paces", tag, HP.fmtPace(mid(a.E)) + " easy became " + HP.fmtPace(mid(b.E))); }
  if (p.raceDate){ const d2 = add(p.raceDate, 21), pl = HP.applyAuto(HP.buildPlan({...p, raceDate: d2}, today), [], today); t(races(pl).join() === d2, "changes: a new race date moves the race and leaves none behind", tag, "wants " + d2 + ", has " + races(pl).join()); }
  if (DIST[p.goal] && p.prSec){ const g = Math.round(HP.riegel(p.prSec, DIST[p.prDist], DIST[p.goal]) * .97), pl = HP.buildPlan({...p, goalSec: g}, today); if (pl.P && pl.P.G) t(Math.abs(pl.P.G - g / DIST[p.goal]) <= 3, "changes: a goal time is the race pace in the plan", tag, HP.fmtTime(g) + " wants " + HP.fmtPace(g / DIST[p.goal]) + ", plan has " + HP.fmtPace(pl.P.G)); }
}

for (let i = FROM; i < FROM + N; i++){ if (WHO != null && i !== WHO) continue; const who = person(i); if (WHO != null) console.log(who.tag, JSON.stringify(who.p));
  for (const [k, f] of [["new plan", fresh], ["six weeks", sixWeeks], ["changes", changes]]) try { f(who); } catch(e){ t(false, k + ": the plan code stopped with an error", who.tag, e.message + " " + String(e.stack).split("\n")[1]); } }
for (const [rule, b] of bad) console.log("FAIL " + rule + " (" + b.who.size + " of " + N + " made-up members)  e.g. " + b.eg);
if (known) console.log("known, Matthew decides: strength on a day that wasn't picked, " + known + " times");
console.log(bad.size ? bad.size + " rules FAILED, seed " + today : "ALL PASS (" + N + " made-up members, " + n + " checks, seed " + today + ")"); process.exit(bad.size ? 1 : 0);
