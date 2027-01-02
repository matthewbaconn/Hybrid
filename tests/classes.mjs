// Fixed classes (Dec 23, 2026; Boss picked version A, "Build A"): a member marks a class or practice on set days (Adjust plan > Classes)
// and the plan counts it and builds the week around it. Checks:
//   1. plan.js, over many plans of every goal: no classes = exactly the plan it was; every class is on its day, at its length; the long
//      session stays on its day; no hard workout ends up next to another hard one that wasn't before; nothing is dropped; no HYROX class
//      in race week and no class in the 3 days before the race
//   2. running and triathlon weeks a person would read: a swim class counts as a swim, a run club as an easy run, never doubled
//   3. a class is one timer on Garmin and Apple Watch, and easing or adapting the plan leaves it alone
//   4. the page: no row while it's held for Build 13 (api/build13.mjs), then the row, the sheet, two classes, change, remove, and what Today and the session page say
// Mocks the API in the browser (no live data). Run: node tests/classes.mjs  (serves this folder itself)
import "../units.js"; import "../plan.js";
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const HP = globalThis.HP, J = JSON.stringify, root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
let bad = 0; const t = (ok, name, x) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || x == null ? "" : "\n     " + (typeof x === "string" ? x : J(x)))); if (!ok) bad++; };
const MON = "2027-01-11", at = n => HP.addDays(MON, n), wk = w => w.days.map(d => d.sessions.map(s => s.title).join(" + ") || "-").join(" | ");
const body = {name: "Alex", weight: 165, heightIn: 70, age: 29, sex: "m", pv: 4, rwFit: 1, built: MON, start: MON, prDist: "10k", prSec: 3000, liftExp: "Some"};

/* 1. every goal */
{ let seed = 11; const R = () => (seed = seed * 16807 % 2147483647) / 2147483647, pick = a => a[Math.floor(R() * a.length)], days = n => { const s = new Set(); while (s.size < n) s.add(Math.floor(R() * 7)); return [...s].sort(); };
  const hard = d => d.sessions.some(s => !s.cls && ((s.type === "workout" && !s.base) || s.type === "long" || s.type === "race" || s.long)), pairs = w => [0, 1, 2, 3, 4, 5].filter(k => hard(w.days[k]) && hard(w.days[k + 1])).length;
  const wrong = [], say = (n, q, w, a) => { if (wrong.length < 8) wrong.push(n + ": " + J(q) + "\n       was " + (a ? wk(a) : "") + "\n       now " + wk(w)); else wrong.push(n); }; let N = 0;
  for (; N < 500; N++){
    const goal = pick(["5k", "10k", "half", "marathon", "50k", "fitness", "tri_sprint", "tri_olympic", "tri_half", "tri_full", "hyrox", "swim", "bike", "everyday"]), d = days(3 + Math.floor(R() * 4));
    const p = {...body, goal, days: d, longDay: pick(d), lifts: Math.floor(R() * 4), weekly: 5 + Math.floor(R() * 45), longest: 3 + Math.floor(R() * 10), hours: 2 + Math.floor(R() * 9), longRide: 20, swimLevel: pick(["new", "ok", "strong"]), fitLevel: pick(["new", "some", "regular"])};
    if (!["fitness", "everyday"].includes(goal)) p.raceDate = at(20 + Math.floor(R() * 150)); if (goal === "swim") p.swimEvent = "1500"; if (goal === "bike") p.bikeEvent = "62";
    if (goal === "everyday") Object.assign(p, {cardio: pick(["walk", "run", "bike", "mix", "own"]), otherSport: "Soccer", bodyGoal: pick(["lose", "maintain", "gain"])}); else if (R() < .5 && HP.isRun3(p)) Object.assign(p, {ownWeek: 1, liftDays: days(2)});
    const a = HP.buildPlan(p, MON); if (J(a.weeks) !== J(HP.buildPlan({...p, classes: []}, MON).weeks)) say("an empty list changed the plan", p, a.weeks[0]);
    const classes = [{sport: pick(["swim", "bike", "run", "lift", "hyrox", "other"]), name: "Yoga", days: days(1 + Math.floor(R() * 3)), min: pick([30, 45, 60, 90])}], q = {...p, classes}, b = HP.buildPlan(q, MON);
    b.weeks.forEach((w, i) => { const A = a.weeks[i], long = x => x.sessions.filter(s => !s.cls && (s.type === "long" || s.long || s.type === "race")).map(s => s.title).join();
      w.days.forEach((x, k) => { const c = classes[0], want = c.days.includes(k) && !(p.raceDate && x.date >= HP.addDays(p.raceDate, c.sport === "hyrox" ? -6 : -3)), got = x.sessions.filter(s => s.cls);
        if (got.length !== (want ? 1 : 0) || (want && got[0].min !== c.min)) say("class missing or on the wrong day", q, w, A); if (long(x) !== long(A.days[k])) say("the long session moved", q, w, A); });
      if (pairs(w) > pairs(A)) say("more hard days in a row", q, w, A);
      const n = W => W.days.reduce((s, x) => s + x.sessions.length, 0); if (n(w) < n(A) && !/Race/.test(w.phase)) say("a workout went missing", q, w, A); }); }
  t(!wrong.length, N + " plans of every goal: classes on their days, the long session where it was, no new back to back hard days, nothing lost", wrong.length + " wrong\n     " + wrong.join("\n     ")); }

/* 2. weeks a person would read */
const tri = {...body, goal: "tri_olympic", raceDate: at(104), days: [0, 1, 3, 5, 6], longDay: 5, lifts: 1, liftDays: [0], hours: 6, weekly: 15, longest: 6, swimLevel: "ok", longRide: 25};
const run = {...body, goal: "half", raceDate: at(90), days: [1, 2, 4, 6], longDay: 6, lifts: 2, liftDays: [0, 4], ownWeek: 1, weekly: 18, longest: 7};
{ const c = [{sport: "swim", days: [1, 3], min: 60}], a = HP.buildPlan(tri, MON), b = HP.buildPlan({...tri, classes: c}, MON), mid = b.weeks.slice(0, -1), sw = w => w.days.flatMap(d => d.sessions).filter(s => s.type === "swim");
  t(mid.every((w, i) => sw(w).length <= Math.max(2, sw(a.weeks[i]).length)) && mid.every(w => sw(w).filter(s => s.cls).length === 2), "triathlon, swim class Tue and Thu: the classes are the week's swims, not on top of them", mid.map(wk).slice(0, 4).join("\n     "));
  const far = mid.filter(w => { const L = w.days.findIndex(d => d.sessions.some(s => s.type === "long" || s.long)); return w.days[L].sessions.some(s => s.type === "workout"); });
  t(!far.length, "triathlon: no tempo run on the long day", far.map(wk).join("\n     ")); }
{ const b = HP.buildPlan({...run, classes: [{sport: "run", days: [2], min: 60}]}, MON), a = HP.buildPlan(run, MON), mid = b.weeks.slice(0, -1), runs = w => w.days.reduce((n, d) => n + d.sessions.filter(s => s.mi > 0).length, 0);
  t(mid.every((w, i) => runs(w) === runs(a.weeks[i])), "running plan, run club on Wednesday: it counts as one of the week's runs", mid.map(wk).slice(0, 4).join("\n     "));
  t(mid.every(w => w.days.every(d => d.sessions.filter(s => s.mi > 0).length < 2)), "running plan: never two runs in one day because of the club", mid.map(wk).join("\n     "));
  const m = HP.buildPlan({...run, classes: [{sport: "swim", days: [1, 3], min: 45}]}, MON); t(m.weeks.slice(0, -1).every((w, i) => runs(w) === runs(a.weeks[i]) && Math.abs(w.miles - a.weeks[i].miles) < .6), "running plan, swim class: extra workouts, the running stays the same"); }
{ const c = {sport: "other", name: "yoga", days: [2], min: 45, from: at(3)}, b = HP.buildPlan({...run, classes: [c]}, MON); t(!b.weeks[0].days[2].sessions.some(s => s.cls) && b.weeks[1].days[2].sessions.some(s => s.title === "Yoga class · 45 min"), "a class added on Thursday starts next Wednesday, not last Wednesday");
  t(HP.classTitle({sport: "other", name: "run club"}) === "Run club" && HP.classTitle({sport: "other", name: "soccer"}) === "Soccer practice" && HP.classTitle({sport: "swim"}) === "Swim class", "class names read like a person wrote them");
  t(J(HP.cleanClasses([{sport: "x", days: [1]}, {sport: "swim", days: []}, {sport: "swim", days: ["3", 1, 9, 1], min: 9999}, {sport: "other", name: "<b>Judo</b>", days: [0], min: 60}, null])) === J([{sport: "swim", days: [1, 3], min: 240}, {sport: "other", days: [0], min: 60, name: "bJudo/b"}]), "bad saved values are cleaned up", HP.cleanClasses([{sport: "other", name: "<b>Judo</b>", days: [0], min: 60}])); }

/* 3. watches, easing, grading */
{ const pl = HP.buildPlan({...run, classes: [{sport: "run", days: [2], min: 60}]}, MON), fast = [{id: "a", type: "run", date: at(2), mi: 8, minutes: 52, source: "garmin"}], F = HP.feedback(pl, fast, at(4)), i = pl.weeks[0].days[2].sessions.findIndex(s => s.cls);
  t(!!HP.dayMatches(pl, fast, at(2))[i] && !F.assess[at(2) + "-" + i], "a fast run club checks off the class and is never graded too fast");
  if (HP.weekReview){ const v = HP.weekReview(pl, fast, MON, () => true, {today: at(7), assess: {[at(2) + "-" + i]: {verdict: "hard"}, [at(4) + "-0"]: {verdict: "hard"}}, paceKnown: true}); t(!!v && !/too fast|slow down|easier/i.test(J(v.work || "")), "the week in review doesn't tell them to slow down in class", v && v.work); } }
for (const [sport, want] of [["swim", "LAP_SWIMMING"], ["run", "RUNNING"], ["lift", "STRENGTH_TRAINING"], ["bike", "CYCLING"], ["hyrox", "CARDIO_TRAINING"], ["other", "CARDIO_TRAINING"]]){
  const pl = HP.buildPlan({...run, classes: [{sport, name: "Yoga", days: [2], min: 45}]}, MON), s = pl.weeks[2].days[2].sessions.find(x => x.cls), g = HP.garminWorkout(pl, s, {}, null, pl.weeks[2].days[2].date), st = g && g.segments[0].steps, ap = HP.appleWorkout(pl, s, {}, null, pl.weeks[2].days[2].date);
  t(g && g.sport === want && st.length === 1 && st[0].durationType === "TIME" && st[0].durationValue === 2700 && !!ap, sport + " class on the watch: one 45 minute timer", g && {sport: g.sport, st}); }

/* own: 1 (Jan 1, 2027): a sport they do by themselves. The same plan as a class, in words that never say class or coach */
{ const bare = pl => J(pl.weeks.map(w => ({...w, days: w.days.map(d => ({...d, sessions: d.sessions.map(({title, label, steps, why, solo, ...s}) => s.cls ? {...s, n: steps.length} : {...s, title, label, steps, why})}))})));
  const want = {swim: "Swim", bike: "Ride", run: "Run", lift: "Strength", hyrox: "HYROX", other: "Yoga"}, bad = [];
  for (const P of [tri, run]) for (const sport of Object.keys(want)){ const c = {sport, days: [2, 4], min: 45, ...(sport === "other" ? {name: "yoga"} : {})}, a = HP.buildPlan({...P, classes: [c]}, MON), b = HP.buildPlan({...P, classes: [{...c, own: 1}]}, MON);
    const S = b.weeks.flatMap(w => w.days.flatMap(d => d.sessions.filter(s => s.cls).map(s => ({s, d: d.date}))));
    if (bare(a) !== bare(b)) bad.push(P.goal + " " + sport + ": a different plan");
    if (!S.length || S.some(({s, d}) => s.title !== want[sport] + " · 45 min" || !s.solo || /class|coach|(?<!race )practice/i.test(J([s.title, s.label, s.steps, s.why, HP.garminWorkout(b, s, {}, null, d), HP.appleWorkout(b, s, {}, null, d)])))) bad.push(P.goal + " " + sport + ": " + J(S[0]));
    for (const own of [0, 2, true, "1", null]) if (J(HP.buildPlan({...P, classes: [{...c, own}]}, MON).weeks) !== J(a.weeks) || "own" in HP.cleanClasses([{...c, own}])[0]) bad.push(sport + " own " + J(own) + " isn't a class");
    if (a.weeks.some(w => w.days.some(d => d.sessions.some(s => s.solo || s.cls && s.label !== "Your class")))) bad.push(sport + ": a class lost its words"); }
  t(!bad.length, "a sport on your own is the same plan as a class, and reads Ride, never class or coach, on the watch too", bad.slice(0, 4));
  const s = HP.buildPlan({...run, goal: "tri_olympic", classes: [{sport: "bike", days: [1], min: 60, own: 1}]}, MON).weeks[1].days[1].sessions.find(x => x.cls); t(/^Your ride (counts as one of this week's rides|is on top)/.test(s.why) && s.steps[0][0] === "Go by feel", "a ride on your own says why in plain words", s); }

{ const w = fs.readFileSync(path.join(root, "api/worker.js"), "utf8").split("\n").filter(l => /^import /.test(l)), names = w.flatMap(l => (/\{([^}]*)\}/.exec(l) || ["", ""])[1].split(",").map(x => x.trim().split(" as ").pop()).filter(Boolean)), twice = names.filter((n, i) => names.indexOf(n) !== i);
  t(w.length > 5 && !twice.length, "the server file imports each name once (joining Build 13 branches can double one, and then the server doesn't start)", twice); }

/* 4. the page */
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8421);
const br = await chromium.launch();
for (const [name, prof, sp, dd, theme, W] of [["triathlon", tri, "swim", [1, 3], "dark", 393], ["running", run, "run", [2], "light", 320]]){
  const ctx = await br.newContext({viewport: {width: W, height: 800}, timezoneId: "America/New_York", reducedMotion: "reduce", serviceWorkers: "block"}), pg = await ctx.newPage(), S = {prof: {...prof, start: at(-14), built: at(-14)}, on: false}, errs = []; let saved = null;
  await pg.clock.setFixedTime(new Date(MON + "T09:41:00-05:00")); pg.on("pageerror", e => errs.push(e.message));
  await pg.route(/fonts\.g|tile\.|open-meteo|posthog|facebook|googletag/, r => r.abort());
  await pg.route(/workers\.dev|api\.milesetapp/, r => { const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "g1", name: "Alex", email: "g@t.test", terms_at: "2026-11-18T10:00:00Z", created: at(-30)}, profile: S.prof, activities: [], done: [], features: S.on ? {classes: true, ...(name === "running" ? {simple: true, raceplan: true, effort: true, nextmeal: true, weekreview: true} : {})} : {classes: false}, strava: {}, garmin: {}, push: {}, settings: {}}});
    if (r.request().method() === "PUT" && u.pathname === "/api/profile"){ saved = JSON.parse(r.request().postData()).profile; S.prof = saved; } return r.fulfill({json: {ok: true}}); });
  await ctx.addInitScript(th => { localStorage.setItem("hp-token", "x"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-theme", th); }, theme);
  await pg.goto("http://localhost:8421/#plan"); await pg.waitForSelector("#tabbar:not([hidden])", {timeout: 20000});
  const tap = async (q, ms = 250) => { await pg.click(q); await pg.waitForTimeout(ms); }, tx = q => pg.$eval(q, e => e.innerText.replace(/\s+/g, " ").trim()), done = () => tap('.back:not(.out) [data-act="gp-done"]', 500), row = () => tx('[data-act="gp-cls"]');
  const wide = () => pg.evaluate(() => [...document.querySelectorAll(".eds button:not([hidden]), .eds input:not([hidden]), .ed-r")].filter(e => e.offsetParent && e.getBoundingClientRect().right > innerWidth + 1).length + (document.documentElement.scrollWidth > innerWidth ? 1 : 0));
  await tap('[data-act="adjust"]', 500); t(!await pg.$('[data-act="gp-cls"]') && !!await pg.$('[data-act="gp-long"]'), name + ": held for Build 13, a member doesn't see the row");
  S.on = true; await pg.goto("http://localhost:8421/?r=0#plan"); await pg.waitForSelector('[data-act="adjust"]'); await tap('[data-act="adjust"]', 500); t(await row() === "Classes Add", name + ": the Classes row starts as Add", await row());
  await tap('[data-act="gp-cls"]'); await done(); t(/sport/.test(await tx("#eds-e")), name + ": Done with nothing picked says what's missing");
  await tap('[data-act="gp-csport"][data-v="' + sp + '"]'); await done(); t(/at least one day/.test(await tx("#eds-e")), name + ": and that a day is missing");
  for (const d of dd) await tap('[data-act="gp-cday"][data-v="' + d + '"]', 80);
  t(/^Your plan counts/.test(await tx("#eds-n")) && !await wide(), name + ": the sheet says the plan counts it, and nothing runs off a " + W + " px screen", await tx("#eds-n")); await done();
  t(await row() === (sp === "swim" ? "Classes Swim, Tue and Thu" : "Classes Run, Wed"), name + ": the row shows the class", await row());
  await tap('[data-act="gp-cls"]'); await tap('[data-act="gp-more"]', 500); await tap('[data-act="gp-csport"][data-v="other"]'); await tap('[data-act="gp-cday"][data-v="4"]'); await done(); t(/what your class is/.test(await tx("#eds-e")), name + ": Other asks what it is");
  await pg.fill("#eds-t", "yoga"); t(/no sessions like this of its own/.test(await tx("#eds-n")), name + ": an extra class says it's extra", await tx("#eds-n")); await done(); t(/ and yoga$/.test(await row()), name + ": two classes on the row", await row());
  await tap('[data-act="gp-cls"]'); t(await pg.$$eval('.eds [data-act="gp-pick"]', x => x.length) === 3, name + ": two classes open as a list"); await tap('[data-act="gp-pick"][data-v="1"]', 500); await tap('[data-act="gp-rm"]', 500);
  t(!/yoga/.test(await row()), name + ": Remove takes it out", await row());
  await tap('[data-act="gp-save"]', 2200);
  t(saved && J(saved.classes) === J([{sport: sp, days: dd, min: 60, from: MON}]) && J(saved.liftDays) === J(prof.liftDays), name + ": saved with the plan, lifting days untouched", saved && saved.classes);
  await pg.clock.setFixedTime(new Date(at(dd[0]) + "T09:41:00-05:00")); await pg.goto("http://localhost:8421/?r=1#today"); await pg.waitForSelector(".t6hero");
  const card = await pg.$$eval(".t6hero", x => x.map(e => e.innerText.replace(/\s+/g, " ")).find(v => /Your class/i.test(v)) || ""); t(/(Swim|Run) class 1 h/.test(card) && !/ Start /.test(card) && /Done/.test(card), name + ": Today shows the class with Done and Details, no Start", card);
  S.prof = {...S.prof, classes: [{sport: "bike", days: dd, min: 60, from: MON, own: 1}]}; await pg.goto("http://localhost:8421/?r=2#today"); await pg.waitForSelector(".t6hero");
  const mine = await pg.$$eval(".t6hero", x => x.map(e => e.innerText.replace(/\s+/g, " ")).find(v => /\bRide\b/i.test(v)) || ""), all = await pg.$eval("main, #app, body", e => e.innerText); t(/^(Also today · )?Ride\b.* 1 h/i.test(mine) && !/class/i.test(mine) && !/your class|ride class/i.test(all), name + ": a ride on your own says Ride on Today", mine);
  t(!errs.length, name + ": no script errors", errs); await ctx.close(); }
await br.close(); srv.close();
console.log(bad ? bad + " FAILED" : "All good"); process.exit(bad ? 1 : 0);
