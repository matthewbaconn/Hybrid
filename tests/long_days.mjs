// Long ride day and long run day, picked apart (Dec 24, 2026; Boss picked version B: one "Long days" row, one sheet). Checks:
//   1. plan.js: a plan without its own long run day is exactly the plan it was; with one, every triathlon distance, every week of 3 to 6
//      days and every pair of days has the long ride and the long run on the days picked, no second run on the long run's day, and no
//      workout lost. Classes too. Other plans never read it
//   2. Training plan page: held for Build 13 (api/build13.mjs) nobody sees the row; then the row, the two wheels, a day they don't train,
//      the same day twice, a class that day, Cancel, unticking the day, and what's saved and shown on Plan. Dark and light, 393 and 320 wide
//   3. sign-up says "Long ride day" and where the long run goes, once it's open to everyone, and that's where the plan puts it
// Mocks the API in the browser (no live data). Run: node tests/long_days.mjs (PLAN_ONLY=1 for part 1, SHOTS=<folder> for pictures)
import "../units.js"; import "../plan.js";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const HP = globalThis.HP, J = JSON.stringify, root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), SHOTS = process.env.SHOTS;
let bad = 0; const t = (ok, name, x) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || x == null ? "" : "\n     " + (typeof x === "string" ? x : J(x)))); if (!ok) bad++; };
const MON = "2027-01-11", at = n => HP.addDays(MON, n), D = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], TRI = ["tri_sprint", "tri_olympic", "tri_half", "tri_full"];
const base = {name: "Alex", weight: 165, heightIn: 70, age: 29, sex: "m", pv: 4, rwFit: 1, built: MON, start: MON, prDist: "10k", prSec: 3000, liftExp: "Some", goal: "tri_half", raceDate: at(118), hours: 8, weekly: 18, longest: 8, swimLevel: "ok", longRide: 35, lifts: 0, noLift: true};
const wk = w => w.days.map((d, i) => D[i] + " " + (d.sessions.map(s => s.title.split(" · ")[0]).join(" + ") || "-")).join(" | "), count = w => w.days.reduce((n, d) => n + d.sessions.length, 0);
const rideDay = w => w.days.findIndex(d => d.sessions.some(s => s.type === "bike" && s.long)), runDay = w => w.days.findIndex(d => d.sessions.some(s => s.type === "long"));
const sets = k => [0, 1, 2, 3, 4, 5, 6].reduce((a, d) => a.concat(a.map(x => x.concat(d))), [[]]).filter(x => x.length === k);

/* 1. the plan */
{ const wrong = {}, say = (k, x) => { (wrong[k] = wrong[k] || []).push(x); }; let n = 0, weeks = 0;
  for (const goal of TRI) for (const k of [3, 4, 5, 6]) for (const days of sets(k)) for (const ride of days){
    const lift = n % 3 === 0 ? {lifts: 1, noLift: undefined, ...(n % 2 ? {liftDays: [days[0]]} : {})} : {}, p = {...base, ...lift, goal, days, longDay: ride, raceDate: at(118 + n % 7)}, a = HP.buildPlan(p, MON);
    if (J(a.weeks) !== J(HP.buildPlan({...p, longRunDay: null}, MON).weeks) || J(a.weeks) !== J(HP.buildPlan({...p, longRunDay: ride}, MON).weeks)) say("no pick, or the ride's own day, changed the plan", {goal, days, ride});
    const out = [0, 1, 2, 3, 4, 5, 6].find(d => !days.includes(d)); if (J(a.weeks) !== J(HP.buildPlan({...p, longRunDay: out}, MON).weeks)) say("a day they don't train changed the plan", {goal, days, ride, out});
    if (a.weeks.some(w => !/Race/.test(w.phase) && runDay(w) !== HP.longRunDayOf(p))) say("longRunDayOf isn't where the plan has it", {goal, days, ride});
    for (const run of days){ if (run === ride) continue; n++; const b = HP.buildPlan({...p, longRunDay: run}, MON);
      if (HP.longRunDayOf({...p, longRunDay: run}) !== run) say("the row would name another day", {goal, days, ride, run});
      b.weeks.forEach((w, i) => { if (/Race/.test(w.phase)) return; weeks++; const id = goal + " " + days + " ride " + D[ride] + " run " + D[run] + " week " + (i + 1) + ": " + wk(w);
        if (rideDay(w) !== ride || runDay(w) !== run) say("on another day", id); if (w.days[run].sessions.filter(s => s.mi > 0).length > 1) say("two runs on the long run's day", id);
        if (count(w) < count(a.weeks[i])) say("a workout went missing", id); if (w.days.some(d => d.sessions.length > (d === w.days[ride] ? 3 : 2))) say("three workouts in a day", id); }); } }
  t(!Object.keys(wrong).length, n + " triathlon plans, " + weeks + " weeks: both long workouts on the days picked, one run on the long run's day, nothing lost, and no pick means the same plan", Object.entries(wrong).map(([k, v]) => k + ": " + v.length + "\n       " + v.slice(0, 2).map(x => typeof x === "string" ? x : J(x)).join("\n       ")).join("\n     ")); }
{ const c = {...base, days: [1, 2, 3, 5, 6], longDay: 6, longRunDay: 5}, off = [];
  for (const sport of ["swim", "bike", "run", "lift", "other"]) for (const d of [1, 3, 5, 6]) HP.buildPlan({...c, classes: [{sport, name: "Yoga", days: [d], min: 60}]}, MON).weeks.forEach(w => { if (!/Race/.test(w.phase) && (rideDay(w) !== 6 || runDay(w) !== 5)) off.push(sport + " class " + D[d] + ": " + wk(w)); });
  t(!off.length, "a class on any day never moves the long ride or the long run", off.slice(0, 3)); }
{ const same = [["half", {}], ["marathon", {}], ["hyrox", {}], ["bike", {bikeEvent: "62"}], ["swim", {swimEvent: "1500"}], ["everyday", {cardio: "run", bodyGoal: "lose", raceDate: null}]].filter(([goal, x]) => { const p = {...base, goal, ...x, days: [0, 1, 3, 5, 6], longDay: 6}; return HP.hasLongRun2(p) || J(HP.buildPlan(p, MON).weeks) !== J(HP.buildPlan({...p, longRunDay: 3}, MON).weeks); });
  t(!same.length, "running, HYROX, cycling, swimming and everyday plans never read it", same); }
if (process.env.PLAN_ONLY){ console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0); }

/* 2. the page */
const {chromium} = await import("playwright");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8434);
if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true}); const br = await chromium.launch();
const guard = (name, f) => f().catch(e => t(false, name + " crashed", String(e.message || e).slice(0, 500)));
const NEW = {classes: true, simple: true, raceplan: true, effort: true, nextmeal: true, weekreview: true, eatplan: true, weekswap: true, dragday: true, longdays: true};
async function open(prof, o = {}){
  const ctx = await br.newContext({viewport: {width: o.w || 393, height: o.w ? 720 : 852}, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true, timezoneId: "America/New_York", reducedMotion: "reduce", serviceWorkers: "block"}), p = await ctx.newPage(), s = {p, ctx, prof: JSON.parse(J(prof)), saved: null};
  await p.clock.setFixedTime(new Date(MON + "T09:41:00-05:00")); p.on("pageerror", e => t(false, "page error", e.stack.slice(0, 300)));
  await p.route(/fonts\.g|tile\.|open-meteo|posthog|facebook|googletag/, r => r.abort());
  await p.route(/workers\.dev|api\.milesetapp/, r => { const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "g1", name: "Alex", email: "g@t.test", terms_at: "2026-11-18T10:00:00Z", created: at(-30)}, profile: s.prof, activities: [], done: [], features: o.off ? {} : NEW, strava: {}, garmin: {}, push: {}, settings: {}}});
    if (r.request().method() === "PUT" && u.pathname === "/api/profile") s.prof = s.saved = JSON.parse(r.request().postData()).profile; return r.fulfill({json: {ok: true}}); });
  await ctx.addInitScript(th => { localStorage.setItem("hp-token", "x"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-theme", th); }, o.theme || "dark");
  s.tap = async (q, ms = 420) => { await p.click(q); await p.waitForTimeout(ms); }; s.tx = q => p.$eval(q, e => e.innerText.replace(/\s+/g, " ").trim());
  s.wheel = async (n, d) => { await p.evaluate(([n, d]) => { const w = document.querySelectorAll(".back:not(.out) .eds .wh")[n], i = [...w.children].findIndex(e => e.textContent === d); if (i < 0) throw Error("no " + d + " on the wheel"); w.scrollTop = i * 36; }, [n, d]); await p.waitForTimeout(250); };
  s.done = () => s.tap('.back:not(.out) [data-act="gp-done"]', 500); s.row = () => s.tx('[data-act="gp-lds"]'); s.train = () => p.evaluate(() => [...document.querySelectorAll('.ed-d.run[aria-pressed="true"]')].map(e => +e.dataset.v).join());
  s.note = () => s.tx("#eds-n"); s.err = () => s.tx("#eds-e"); s.shot = async n => { if (SHOTS){ await p.waitForTimeout(250); await p.screenshot({path: SHOTS + "/" + n + ".jpg", type: "jpeg", quality: 92}); } };
  s.wide = () => p.evaluate(() => [...document.querySelectorAll(".ed *, .back:not(.out) .eds *")].filter(e => { const q = e.getBoundingClientRect(); return q.width && !e.closest(".wh") && (q.right > innerWidth + .6 || q.left < -.6); }).length);
  await p.goto("http://localhost:8434/#plan"); await p.waitForSelector("#tabbar:not([hidden])", {timeout: 20000}); await s.tap('[data-act="adjust"]', 600); return s; }
const me = {...base, start: at(-14), built: at(-14), days: [0, 1, 2, 3, 6], longDay: 6, classes: [{sport: "swim", days: [1, 3], min: 60, from: at(-14)}]};
await guard("held", async () => { const s = await open(me, {off: true}); t(!await s.p.$('[data-act="gp-lds"]') && /Longer session day Sunday/.test(await s.tx('[data-act="gp-long"]')), "held for Build 13: a member sees the row they always had"); await s.ctx.close(); });
for (const [theme, w] of [["dark", 0], ["light", 0], ["light", 320]]) await guard(theme + (w || ""), async () => {
  const n = theme + (w ? " " + w + " wide" : ""), s = await open(me, {theme, w}), f = (w || "") + theme, plan0 = s.prof;
  t(await s.row() === "Long days Ride Sun, run Mon" && !await s.p.$('[data-act="gp-long"]'), n + ": one row says both days, as the plan has them now", await s.row()); await s.shot("1-row-" + f);
  await s.tap('[data-act="gp-lds"]', 600); t(await s.note() === "The rest of your week is planned around them." && !await s.err(), n + ": the sheet opens on today's days", await s.note());
  await s.wheel(1, "Saturday"); t(await s.note() === "Saturday isn't a training day yet. Monday moves there, so you still train 5 days." && !await s.wide(), n + ": a day they don't train says what moves, and nothing runs off the screen", [await s.note(), await s.wide()]); await s.shot("2-pick-" + f);
  await s.wheel(1, "Sunday"); t(await s.err() === "Pick two different days.", n + ": the same day twice says so at once", await s.err()); await s.shot("3-same-day-" + f); await s.done(); t(!!await s.p.$(".back:not(.out) .eds"), n + ": and Done keeps the sheet open");
  await s.wheel(1, "Thursday"); t(await s.note() === "Swim class is on Thursday too. Your plan keeps both." && !await s.err(), n + ": a class that day says both stay", await s.note()); await s.shot("4-class-" + f);
  await s.tap('.back:not(.out) [data-act="close"]', 500); t(await s.row() === "Long days Ride Sun, run Mon", n + ": Cancel changes nothing");
  await s.tap('[data-act="gp-lds"]', 600); await s.wheel(1, "Saturday"); await s.done(); t(await s.row() === "Long days Ride Sun, run Sat" && await s.train() === "1,2,3,5,6", n + ": Done moves the run to Saturday, still 5 training days", [await s.row(), await s.train()]); await s.shot("5-after-" + f);
  await s.tap('[data-act="gp-lds"]', 600); await s.wheel(0, "Saturday"); await s.wheel(1, "Sunday"); await s.done(); t(await s.row() === "Long days Ride Sat, run Sun" && await s.train() === "1,2,3,5,6", n + ": the two can trade", await s.row());
  await s.tap('[data-act="gp-lds"]', 600); await s.wheel(0, "Sunday"); await s.wheel(1, "Monday"); await s.done(); t(await s.row() === "Long days Ride Sun, run Mon" && await s.train() === "0,1,2,3,6", n + ": and going back to Monday puts the week back", [await s.row(), await s.train()]);
  await s.tap('[data-act="gp-lds"]', 600); await s.wheel(1, "Saturday"); await s.done(); await s.tap('[data-act="gp-save"]', 2500);
  t(s.saved && s.saved.longDay === 6 && s.saved.longRunDay === 5 && s.saved.days.join() === "1,2,3,5,6" && J(s.saved.classes) === J(plan0.classes), n + ": saved with the plan", s.saved && {long: s.saved.longDay, run: s.saved.longRunDay, days: s.saved.days});
  await s.p.goto("http://localhost:8434/?r=1#plan"); await s.p.waitForSelector("#d-" + at(5)); await s.p.waitForFunction(() => !document.getElementById("splash"), null, {timeout: 15000}); await s.p.waitForTimeout(900); const sat = await s.tx("#d-" + at(5)), sun = await s.tx("#d-" + at(6));
  t(/Long run/.test(sat) && /Long ride/.test(sun), n + ": Plan has the long run on Saturday and the long ride on Sunday", [sat, sun]); await s.shot("6-plan-" + f);
  if (!w){ await s.p.evaluate(d => document.getElementById("d-" + d).scrollIntoView({block: "end"}), at(6)); await s.p.evaluate(() => window.scrollBy(0, 140)); await s.shot("7-weekend-" + f); }
  await s.ctx.close(); });
await guard("unticked", async () => { const s = await open({...me, days: [1, 2, 3, 5, 6], longRunDay: 5});
  await s.tap('[data-act="gp-day"][data-k="run"][data-v="5"]'); t(await s.row() === "Long days Ride Sun, run Wed", "unticking the long run's day: the plan picks its day again, two or more days from the ride", await s.row()); await s.ctx.close(); });
await guard("ride's day unticked", async () => { const s = await open({...me, days: [1, 2, 3, 5, 6], longRunDay: 5});
  await s.tap('[data-act="gp-day"][data-k="run"][data-v="6"]'); const r = await s.row(); t(/run Sat$/.test(r) && !/Ride Sat/.test(r), "unticking the ride's day: the run stays on the day picked and the ride goes to another", r); await s.ctx.close(); });
await guard("same sport class", async () => { const s = await open({...me, days: [1, 2, 3, 5, 6], longRunDay: 5, classes: [{sport: "run", days: [5], min: 45}]}); await s.tap('[data-act="gp-lds"]', 600); t(await s.note() === "Run class is on Saturday too. That makes two runs that day.", "a run class on the long run's day says it's two runs", await s.note()); await s.ctx.close(); });
await guard("two days off", async () => { const s = await open({...me, days: [0, 1, 2, 3], longDay: 1}); await s.tap('[data-act="gp-lds"]', 600); await s.wheel(0, "Sunday"); await s.wheel(1, "Saturday"); const n = await s.note(); await s.done();
  t(/^Sunday and Saturday aren't training days yet\. .* move there, so you still train 4 days\.$/.test(n) && await s.row() === "Long days Ride Sun, run Sat" && (await s.train()).split(",").length === 4, "both on days they don't train: both move, still 4 days", [n, await s.row(), await s.train()]); await s.ctx.close(); });
await guard("other plans", async () => { for (const goal of ["half", "hyrox", "bike"]){ const s = await open({...me, goal, bikeEvent: "62"}); t(!await s.p.$('[data-act="gp-lds"]') && !!await s.p.$('[data-act="gp-long"]'), goal + ": the row they have now, no Long days"); await s.ctx.close(); } });

/* 3. sign-up */
for (const theme of ["dark", "light"]) await guard("sign-up", async () => {
  const ctx = await br.newContext({viewport: {width: 393, height: 852}, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true}), p = await ctx.newPage(); p.on("pageerror", e => t(false, "page error", e.message));
  await p.route(/fonts\.|tile\.|open-meteo/, r => r.abort()); await p.route(/workers\.dev|api\.milesetapp/, r => r.fulfill({json: /founding/.test(r.request().url()) ? {left: 12, max: 100, members: 88, longdays: true} : {ok: true}}));
  await ctx.addInitScript(th => { localStorage.setItem("hp-intro-seen", "1"); sessionStorage.setItem("hp-intro-seen", "1"); localStorage.setItem("hy-theme", th); }, theme);
  await p.goto("http://localhost:8434/?go=plan"); await p.waitForTimeout(1500); if (!(await p.$('[data-act="gpick"][data-k="pick"]'))) await p.click('[data-act="d1"]'); await p.waitForTimeout(500);
  await p.click('[data-act="gpick"][data-k="pick"][data-v="tri"]');
  for (let i = 0; i < 6 && !(await p.$('[data-act="gopen"][data-v="days"]')); i++){ if (await p.$('[data-act="gpick"][data-k="goal"][data-v="tri_half"]')) await p.click('[data-act="gpick"][data-k="goal"][data-v="tri_half"]'); await p.click('.obg:not(.ob-still) [data-act="gnext"]'); await p.waitForTimeout(700); }
  await p.click('[data-act="gopen"][data-v="days"]'); for (const d of [1, 5]) await p.click('[data-act="gpick"][data-k="days"][data-v="' + d + '"]');
  await p.click('[data-act="gopen"][data-v="long"]'); await p.waitForTimeout(300); const all = (await p.innerText(".ob-about")).replace(/\s+/g, " "), ds = await p.$eval('[data-act="gopen"][data-v="days"] em', e => e.innerText.split(", "));
  const days = ds.map(d => D.indexOf(d)), ride = D.indexOf((/Long ride day (\w{3})/.exec(all) || [])[1]), want = HP.longRunDayOf({goal: "tri_half", days, longDay: ride}), said = (/Your long run goes on (\w{3})/.exec(all) || [])[1];
  t(ride >= 0 && said === D[want], "sign-up, " + theme + ": asks the long ride day and says where the long run goes", all);
  const w = HP.buildPlan({...base, days, longDay: ride}, MON).weeks[1]; t(D[runDay(w)] === said, "sign-up, " + theme + ": and the plan has it there", wk(w));
  if (SHOTS) await p.evaluate(() => [document.scrollingElement, ...document.querySelectorAll("*")].forEach(e => { if (e.scrollTop) e.scrollTop = 0; }));
  if (SHOTS) await p.screenshot({path: SHOTS + "/8-signup-" + theme + ".jpg", type: "jpeg", quality: 92}); await ctx.close(); });
await br.close(); srv.close(); console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
