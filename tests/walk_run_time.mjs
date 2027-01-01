// Walk-runs: the time in the title is what the steps take (Jan 1, 2027). "Walk-run · 21 min" listed 5 min walk, 4 × (1 min run, 3 min walk)
// and 5 min walk, which is 26 minutes. New plans (p.pv 8) only; made-up members. Saved plans keep what they show until they're rebuilt.
// Run: node tests/walk_run_time.mjs [path to another plan.js]
const file = process.argv[2] || "jan1/plan.js"; await import(new URL(file, "file://" + process.cwd() + "/").href);
const HP = globalThis.HP; let bad = 0; const t = (ok, name, info) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || info == null ? "" : " :: " + String(info).slice(0, 400))); if (!ok) bad++; };
const sum = s => { const x = s.steps.map(l => Array.isArray(l) ? l[0] : l).join("|"), m = /^Warm up: (\d+) min .*\|(\d+) × \(run (\d+) min easy, walk (\d+) min\)\|Cool down: (\d+) min/.exec(x); return m ? +m[1] + m[2] * (+m[3] + +m[4]) + +m[5] : NaN; };
const titleMin = x => { const m = / · (?:(\d+) h)?\s*(?:(\d+) min)?$/.exec(x); return m && (m[1] || m[2]) ? (+m[1] || 0) * 60 + (+m[2] || 0) : NaN; };
const walks = (o) => HP.buildPlan({start0: "2027-01-11", built: "2027-01-10", pv: HP.PLAN_V, goal: "everyday", bodyGoal: "maintain", cardio: "run", fitLevel: "new", raceDate: null, days: [1, 3, 5], longDay: 5, weekly: 0, longest: 0, lifts: 0, ...o}, "2027-01-11")
  .weeks.flatMap(w => w.days.flatMap(d => d.sessions)).filter(s => /^Walk-run/.test(s.title));
const all = pv => { const r = []; for (const bodyGoal of ["lose", "gain", "maintain"]) for (const fitLevel of ["new", "some"]) for (const days of [[1, 3], [1, 3, 5], [0, 2, 4, 5], [0, 1, 2, 3, 4, 5]]) for (const lifts of [0, 2]) for (const h of [0, 2, 5]) for (const cardio of ["run", "mix"])
  r.push(...walks({pv, bodyGoal, fitLevel, days, lifts, cardio, ...(h ? {hours: h} : {})})); return r; };
const now = all(HP.PLAN_V), wrong = now.filter(s => sum(s) !== s.min || titleMin(s.title) !== s.min);
t(HP.PLAN_V >= 8 && now.length > 1000, now.length + " walk-runs looked at");
t(!wrong.length, "every walk-run's title and minutes are what its steps add up to", wrong.length + " wrong, first: " + (wrong[0] && wrong[0].title + " = " + wrong[0].steps.map(x => x[0]).join(" | ")));
const a = walks({})[0], b = walks({pv: 7})[0];
t(a.title === "Walk-run · 26 min" && a.min === 26, "a beginner's first Thursday says 26 min", a.title);
t(b.title === "Walk-run · 20 min" && b.min === 21, "a saved plan keeps what it shows until it's rebuilt", b.title);
const old = all(7); t(old.length === now.length && old.every((s, i) => JSON.stringify(s.steps) === JSON.stringify(now[i].steps)), "the workouts themselves are the same as before");
console.log(bad ? bad + " FAILED" : "walk-run times: all passed"); process.exit(bad ? 1 : 0);
