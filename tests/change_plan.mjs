// Change my plan and What's next (Jan 1, 2027; held as `easyplan`). Checks:
//   - off: the old "Adjust plan" button, the old page, and no word about the plan ending
//   - Change my plan: day circles for run, strength, each other sport and rest; a change is saved; Undo sits in the page and covers nothing
//   - a triathlete who never gave hours or miles can still change days
//   - last week: one question, the new week before anything is saved, this week untouched, and the next plan takes over on its first day
//   - rides added one by one become weekly rides; one-off and stopped ones don't; miles never come from Strava
//   - after the end: the same three choices, and the new plan starts at once
//   - the three choices for every kind of plan, and no sideways overflow at 320, 393 and 430 wide
// Mocks the API in the browser (no live data). Run: node tests/change_plan.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import "../units.js"; import "../plan.js";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), HP = globalThis.HP;
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8097);
let bad = 0; const J = JSON.stringify, t = (ok, name, x) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || x == null ? "" : "\n     " + (typeof x === "string" ? x : J(x)))); if (!ok) bad++; };
const A = HP.addDays, real = new Date(), SUN = real.getDay() === 0, now = SUN ? new Date(real - 864e5) : real, T = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(x => String(x).padStart(2, "0")).join("-"), MON = HP.mondayOf(T), NEXT = A(MON, 7);
const body = {miAsked: T, weight: 185, heightIn: 70, age: 31, sex: "m", daily: "some", name: "Alex", pv: 7, rwFit: 1, built: A(T, -7), prDist: "none", liftExp: "Some"};
const FIT = {...body, goal: "fitness", weekly: 15, longest: 6, easyPace: 600, days: [0, 1, 3, 6], longDay: 6, lifts: 2, liftDays: [1, 4], ownWeek: 1, classes: [{sport: "bike", days: [2, 5], min: 60}]};
const TRI = {...body, goal: "tri_olympic", hours: 7, weekly: 12, longest: 5, swimLevel: "ok", longRide: 25, days: [0, 1, 2, 3, 5, 6], longDay: 6, lifts: 1};
const sun = A(MON, 6), last = p => ({...p, start: A(MON, -77)}), over = p => ({...p, start: A(MON, -84)});
const LAST = {fitness: last(FIT), marathon: last({...FIT, goal: "marathon", raceDate: sun, longRunDay: undefined}), triathlon: last({...TRI, raceDate: sun}), hyrox: last({...TRI, goal: "hyrox", raceDate: sun, days: [0, 1, 3, 5], longDay: 5, lifts: 2}),
  ride: last({...TRI, goal: "bike", bikeEvent: "62", raceDate: sun, days: [1, 3, 5, 6]}), swim: last({...TRI, goal: "swim", swimEvent: "1500", raceDate: sun, days: [0, 2, 4], longDay: 4}), everyday: {...FIT, goal: "everyday", bodyGoal: "maintain", fitLevel: "some", cardio: "walk", cardioDays: [0, 2, 3], start: A(MON, -51 * 7)}};
const ride = (d, min, f, n) => Array.from({length: n}, (_, i) => ({id: "r" + d + "-" + f + "-" + i, date: A(MON, (f + i) * 7 + d), kind: "bike", title: "Easy ride · " + min + " min", min}));

/* the two pieces in plan.js */
{ const adds = [...ride(0, 60, -3, 4), ...ride(4, 60, -3, 4), ...ride(2, 75, -3, 4), ...ride(5, 90, 0, 1), ...ride(6, 50, -9, 4)], w = HP.weeklyFromAdds({adds}, T), b = w.classes;
  t(b.length === 2 && b[0].min === 60 && J(b[0].days) === "[0,4]" && b[1].min === 75 && J(b[1].days) === "[2]", "rides added every week become weekly rides; a one-off and one that stopped don't", b);
  t(w.drop.length === 12, "only the rides they stand for are replaced", w.drop.length);
  t(!HP.weeklyFromAdds({adds, classes: [{sport: "bike", days: [0], min: 45}]}, T).classes.some(c => c.min === 60 && c.days.includes(0)), "a day that already has a weekly ride isn't doubled");
  t(HP.weeklyFromAdds({adds: [0, 1, 2, 3, 4, 5].flatMap(d => ride(d, 30 + d * 15, -3, 4))}, T).classes.length === 4, "six different lengths still fit in four rows, no day lost");
  t(new Set(HP.weeklyFromAdds({adds: [0, 1, 2, 3, 4, 5].flatMap(d => ride(d, 30 + d * 15, -3, 4))}, T).classes.flatMap(c => c.days)).size === 6, "and every ride day is kept");
  { const four = ["swim", "lift", "hyrox", "other"].map(s => ({sport: s, days: [5], min: 30})), y = HP.weeklyFromAdds({adds, classes: four}, T); t(y.classes.length === 4 && !y.drop.length, "with no row left, the rides stay as added workouts and none is lost", y); }
  { const y = HP.weeklyFromAdds({easyPace: 600, adds: ride(1, 0, -3, 4).map(x => ({...x, kind: "easy", min: undefined, mi: 4}))}, T); t(y.classes.length === 1 && y.classes[0].sport === "run" && y.classes[0].min === 40, "a repeated run saved in miles carries over too", y.classes); }
  { const keep = {id: "late", date: A(NEXT, 2), kind: "swim", min: 30}, old = {id: "old", date: T, kind: "swim", min: 30}, y = HP.turnPlan({...LAST.fitness, adds: [old, keep, adds[3]], next: {start: NEXT, set: {start: NEXT}, drop: [], off: []}}, NEXT); t(J(y.adds) === J([keep]), "a workout added after the pick is still there", y.adds); }
  t(HP.turnPlan({next: {start: "2020-01-01", set: {}, off: []}}).next, "without the member's own date, nothing turns");
  const q = {...LAST.fitness, swaps: [1], next: {start: NEXT, set: {start: NEXT, weekly: 20}, off: ["swaps"]}};
  t(HP.turnPlan(q, A(NEXT, -1)) === q, "the day before, the old plan runs"); const r = HP.turnPlan(q, NEXT); t(r.start === NEXT && r.weekly === 20 && !r.swaps && !r.next, "on its first day the next plan takes over", r);
  t(HP.buildPlan(q, NEXT).weeks[0].start === NEXT, "and buildPlan, which the watch and coach use too, builds it");
  for (const x of [null, {}, {start: "soon"}, {start: NEXT, set: 3, off: 4}]) { let ok = true; try { HP.buildPlan({...LAST.fitness, next: x}, NEXT); } catch(e){ ok = false; } t(ok, "a broken next plan never breaks the plan: " + J(x)); } }

const b = await chromium.launch();
async function open(prof, o = {}){
  const ctx = await b.newContext({viewport: {width: o.w || 393, height: 852}, isMobile: true, hasTouch: true}), p = await ctx.newPage(), s = {p, ctx, saved: null, prof: JSON.parse(J(prof))};
  p.on("pageerror", e => t(false, "page error", e.stack.slice(0, 300))); await p.route(/fonts\.|tile\.|open-meteo/, r => r.abort());
  await p.route(/workers\.dev|api\.milesetapp/, r => { const u = new URL(r.request().url()), m = r.request().method();
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "g1", name: "Alex", email: "g@t.test", terms_at: "2026-11-18T10:00:00Z", created: A(T, -90)}, profile: s.prof, activities: o.acts || [{id: "y1", type: "bike", name: "Ride", date: A(T, -1), miles: 15, seconds: 3600, source: "manual"}], done: [], features: {liftdays: true, classes: true, clean: true, nav: true, simple: true, easyplan: !o.off}, strava: {}, garmin: {}, push: {}}});
    if (m === "PUT" && u.pathname === "/api/profile"){ s.saved = JSON.parse(r.request().postData()).profile; s.prof = s.saved; }
    return r.fulfill({json: {ok: true}}); });
  if (SUN) await ctx.clock.install({time: now});   // on a Sunday the race in these plans is today, and race day asks nothing: test it as Saturday
  await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "x"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-tips", JSON.stringify({id: "g1", t: ["today", "plan", "food", "progress", "activities"]})); } catch(e){} });
  await p.goto("http://localhost:8097/#" + (o.tab || "plan")); await p.waitForSelector("#tabbar:not([hidden])", {timeout: 20000}); await p.waitForTimeout(700);
  p.setDefaultTimeout(8000); if (await p.locator(".back.nvk").count()){ await p.locator(".back.nvk button").last().click(); await p.waitForTimeout(500); }   // "Your buttons moved", shown once to earlier members
  s.tap = async (sel, ms = 500) => { await p.locator(sel + ":visible").first().click(); await p.waitForTimeout(ms); await p.waitForFunction(() => !document.querySelector(".nav-old,#app.pushing"), null, {timeout: 5000}).catch(() => {}); };
  s.save = async () => { s.saved = null; await p.click('[data-act="gp-save"]'); for (let i = 0; i < 40 && !s.saved; i++) await p.waitForTimeout(100); await p.waitForTimeout(1300); return s.saved; };
  s.has = sel => p.locator(sel + ":visible").count().then(n => n > 0); s.text = (sel = "#app") => p.innerText(sel);
  s.on = (act, k) => p.evaluate(([act, k]) => [...document.querySelectorAll('.ed-d[data-act="' + act + '"]' + (k == null ? "" : '[data-k="' + k + '"]') + '[aria-pressed="true"]')].map(e => +e.dataset.v).join(), [act, k]);
  return s;
}
const wide = p => p.evaluate(() => [...document.querySelectorAll(".ed *, .nuc *, .pl-said *, .pv6-top *")].filter(e => { const q = e.getBoundingClientRect(); return q.width && !e.classList.contains("sr") && (q.right > innerWidth + .6 || q.left < -.6); }).map(e => e.className || e.tagName).slice(0, 5));
const covers = p => p.evaluate(() => { const e = document.querySelector(".pl-said"); return !e ? "missing" : getComputedStyle(e).position + (document.querySelector(".toast") ? " + toast" : ""); });
const guard = (name, f) => f().catch(e => t(false, name + " crashed", String(e.message || e).slice(0, 400)));
let jobs = [
  () => guard("off", async () => { const s = await open(LAST.fitness, {off: 1}); t(/Adjust plan/.test(await s.text()) && !/Change my plan|Your plan ends/.test(await s.text()), "off: Plan is as before"); await s.tap('[data-act="adjust"]'); t(await s.has('[data-act="gp-cls"]') && !await s.has('[data-act="gp-rest"]'), "off: the old page, with Classes"); await s.ctx.close(); }),
  () => guard("change", async () => { const s = await open({...FIT, start: A(MON, -14)}), p = s.p; await s.tap('[data-act="adjust"]');
    t(await s.on("gp-day", "run") === "0,1,3,6" && await s.on("gp-day", "lift") === "1,4" && await s.on("gp-oday") === "2,5" && await s.on("gp-rest") === "", "each sport and rest show their days");
    await s.tap('[data-act="gp-rest"][data-v="2"]'); t(await s.on("gp-rest") === "2" && await s.on("gp-oday") === "5", "one tap on Rest clears that day"); t((await wide(p)).length === 0, "nothing runs off the side");
    const x = await s.save(); t(x && J(x.classes[0].days) === "[5]" && J(x.days) === "[0,1,3,6]", "the change is saved", x && x.classes); t(await covers(p) === "static", "the message sits in the page and covers nothing", await covers(p));
    await s.tap('[data-act="plansaid"]'); t(J(s.saved.classes[0].days) === "[2,5]", "Undo puts the plan back"); await s.tap('#tabbar [data-tab="today"]'); await s.tap('#tabbar [data-tab="plan"]'); t(!await s.has(".pl-said"), "the message goes once they leave Plan"); await s.ctx.close(); }),
  () => guard("tri days", async () => { const s = await open({...TRI, hours: undefined, weekly: undefined, raceDate: A(MON, 62), start: A(MON, -14)}); await s.tap('[data-act="adjust"]'); await s.tap('.ed-d[data-act="gp-day"][data-k="run"][data-v="1"]'); const x = await s.save(); t(x && !x.days.includes(1), "a triathlete who never gave hours can change days", await s.text(".ed").catch(() => "")); await s.ctx.close(); }),
  () => guard("not yet", async () => { const s = await open({...FIT, start: A(MON, -70)}); t(!/Your plan ends/.test(await s.text()), "the week before the last says nothing"); await s.ctx.close(); }),
  () => guard("today", async () => { const s = await open(LAST.fitness, {tab: "today"}); t(/Your plan ends/.test(await s.text()), "last week: Today says when the plan ends"); await s.tap('[data-act="nu"]'); await s.tap('[data-act="gp-back"]'); t(!s.saved, "looking saves nothing"); await s.ctx.close(); }),
  ...Object.entries(LAST).map(([name, prof]) => () => guard(name, async () => { const s = await open(prof), p = s.p; await p.waitForTimeout(1200); prof = s.prof; s.saved = null;   /* the app may have moved a missed workout by itself on opening */ await s.tap('[data-act="nu"]'); const pick = await p.getAttribute('.nu-o[aria-pressed="true"]', "data-k");
    t(pick === (/marathon|triathlon/.test(name) ? "easy" : "keep"), name + ": the usual choice is picked", pick); await s.tap('[data-k="keep"]'); t(!s.saved && await p.locator(".nu-wk > div").count() === 7, name + ": the new week shows before anything is saved", {saved: s.saved, rows: await p.locator(".nu-wk > div").allInnerTexts()}); t((await wide(p)).length === 0, name + ": fits");
    const x = await s.save(), q = x && HP.turnPlan(x, NEXT), keep = o => J([o.days, o.liftDays || null, (o.classes || []).map(c => [c.sport, c.days, c.min]), o.longDay, o.cardioDays || null]);
    t(x && x.next && x.start === prof.start && x.goal === prof.goal && J(HP.buildPlan(x, T).weeks.at(-1)) === J(HP.buildPlan(prof, T).weeks.at(-1)), name + ": this week stays exactly as it is", x && Object.keys({...x, ...prof}).filter(k => J(x[k]) !== J(prof[k]))); t(q && keep(q) === keep(prof) && !q.raceDate, name + ": every day, sport and length carries over", q && keep(q) + " / " + keep(prof));
    t(q && q.start === NEXT && HP.buildPlan(q, NEXT).weeks.length >= 12, name + ": the next plan starts on Monday"); t(await covers(p) === "static", name + ": the message covers nothing"); await s.tap('[data-act="plansaid"]'); t(s.saved && !s.saved.next, name + ": Undo drops the next plan"); await s.ctx.close(); })),
  () => guard("easy", async () => { const s = await open(LAST.fitness); await s.tap('[data-act="nu"]'); await s.tap('[data-k="easy"]'); const x = await s.save(), pl = HP.buildPlan(x, NEXT), k = HP.buildPlan({...HP.turnPlan(x, NEXT), hurt: []}, NEXT), mi = (y, i) => y.weeks[i].days.flatMap(d => d.sessions).reduce((a, z) => a + (z.skipped ? 0 : z.mi || 0), 0);
    t([0, 1, 2].every(i => mi(pl, i) > 0 && mi(pl, i) < mi(k, i)), "easier: the first three weeks are lighter", [0, 1, 2, 3].map(i => [mi(pl, i), mi(k, i)])); t(mi(pl, 5) > mi(pl, 0), "then it builds again"); await s.ctx.close(); }),
  () => guard("rides and miles", async () => { const adds = [...ride(2, 75, -3, 4), ...ride(5, 60, -3, 4)], run = (src, mi) => Array.from({length: 20}, (_, i) => ({id: src + i, source: src, date: A(T, -i - 1), type: "run", name: "Run", mi, minutes: mi * 10, cal: 0, avg_hr: 0}));
    let s = await open({...LAST.fitness, classes: undefined, adds}, {acts: run("garmin", 5)}); await s.tap('[data-act="nu"]'); let q = HP.turnPlan(await s.save(), NEXT); t(q.classes && q.classes.length === 2 && !q.adds, "rides added one by one carry over as weekly rides", q.classes); t(q.weekly === 25, "miles start from the last 4 weeks", q.weekly); await s.ctx.close();
    s = await open(LAST.fitness, {acts: run("strava", 9)}); await s.tap('[data-act="nu"]'); q = HP.turnPlan(await s.save(), NEXT); t(q.weekly === 15, "Strava runs never set a saved number", q.weekly); await s.ctx.close(); }),
  () => guard("goal", async () => { const s = await open(LAST.fitness), p = s.p; await s.tap('[data-act="nu"]'); await s.tap('[data-k="goal"]'); await s.tap('.ed-foot [data-act="gp-back"]'); t(await p.getAttribute('.nu-o[aria-pressed="true"]', "data-k") === "keep", "Goals and back without a change keeps the choice");
    await s.tap('[data-k="goal"]'); await s.tap('[data-act="gp-main"]'); await s.tap('[data-act="gp-pick"][data-v="10k"]', 800); await s.tap('[data-act="gp-done"]', 800); await s.tap('.ed-foot [data-act="gp-back"]'); const q = HP.turnPlan(await s.save(), NEXT); t(q.goal === "10k" && q.raceDate > NEXT && J(q.days) === J(FIT.days) && q.classes.length === 1, "a new race keeps the days and rides", q); await s.ctx.close(); }),
  () => guard("after", async () => { const s = await open(over(FIT), {tab: "today"}); await s.tap('[data-act="nu"][data-v="keep"]'); const x = await s.save(); t(x && !x.next && x.start === MON && x.built === T && x.classes.length === 1, "after the end, Start begins the new plan now", x); t(!/Your plan is done/.test(await s.text()), "and Plan shows it"); await s.ctx.close(); }),
  () => guard("race day", async () => { const race = {...FIT, goal: "marathon", longRunDay: undefined}, q = async (d, tab) => { const s = await open(last({...race, raceDate: d}), {tab}), x = [await s.has(".nuc"), /race/i.test(await s.text())]; await s.ctx.close(); return x; };
    for (const tab of ["today", "plan"]) { const x = await q(T, tab); t(!x[0] && x[1], "on race day " + tab + " doesn't ask what's next", x); } t((await q(sun, "today"))[0], "before race day it does"); }),
  () => guard("no date", async () => { const s = await open({...TRI, noRace: 1, start: A(MON, -7)}); await s.tap('[data-act="adjust"]'); await s.tap('.ed-d[data-act="gp-day"][data-k="run"][data-v="1"]'); const x = await s.save(); t(x && x.goal === "tri_olympic" && !x.raceDate, "a triathlete with no new date can still change the plan"); await s.ctx.close(); }),
  ...[320, 430].map(w => () => guard("w" + w, async () => { const s = await open(LAST.fitness, {w}), p = s.p; let o = await wide(p); await s.tap('[data-act="nu"]'); o = o.concat(await wide(p)); await s.tap('[data-act="gp-nue"]'); o = o.concat(await wide(p)); t(!o.length, "fits at " + w + " wide", o); await s.ctx.close(); }))];
if (process.env.ONLY) jobs = jobs.filter(f => String(f).includes(process.env.ONLY) || process.env.ONLY === "last" && String(f).includes("guard(name"));
await Promise.all([0, 1, 2, 3].map(async () => { while (jobs.length) await jobs.shift()(); }));
await b.close(); srv.close(); console.log(bad ? "\n" + bad + " failed" : "\nAll passed"); process.exit(bad ? 1 : 0);
