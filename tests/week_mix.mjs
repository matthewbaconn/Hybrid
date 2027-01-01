// How many swims, rides and runs a triathlon plan has each week (Dec 24, 2026; Boss picked version A: its own "Each week" row). Checks:
//   1. plan.js: nothing picked is exactly the plan it was. Picked, every number that fits is really in every week: all four distances,
//      every week of 3 to 6 days, 0 to 2 lifts, with a long run day of their own or not. Two workouts a day at most, no sport twice in a
//      day, both long workouts on their days, nothing under 20 minutes. Then the same with classes. Numbers that stop fitting come down
//   2. Training plan page: held for Build 13 nobody sees the row; then the row, the three wheels, too many, light for the race, hours,
//      Cancel, saving, Plan, unticking a day, classes, strength. Dark and light, 393 and 320 wide
// Mocks the API in the browser (no live data). Run: node tests/week_mix.mjs (PLAN_ONLY=1 for part 1, SHOTS=<folder> for pictures)
import "../units.js"; import "../plan.js";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const HP = globalThis.HP, J = JSON.stringify, root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), SHOTS = process.env.SHOTS;
let bad = 0; const t = (ok, name, x) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || x == null ? "" : "\n     " + (typeof x === "string" ? x : J(x)))); if (!ok) bad++; };
const MON = "2027-01-11", at = n => HP.addDays(MON, n), D = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], HOURS = {tri_sprint: 4, tri_olympic: 6, tri_half: 8, tri_full: 10};
const base = {name: "Alex", weight: 165, heightIn: 70, age: 29, sex: "m", pv: 4, rwFit: 1, built: MON, start: MON, prDist: "10k", prSec: 3000, liftExp: "Some", goal: "tri_half", raceDate: at(118), hours: 8, weekly: 18, longest: 8, swimLevel: "ok", longRide: 35, noLift: true};
const brick = s => /^Brick/.test(s.title), sp = s => ["swim", "bike", "lift"].includes(s.type) ? s.type : s.type === "cardio" ? "class" : "run", wk = w => w.days.map((d, i) => D[i] + " " + (d.sessions.map(s => s.title).join(" + ") || "-")).join(" | ");
const count = (w, k) => w.days.reduce((n, d) => n + d.sessions.filter(s => sp(s) === k && !brick(s)).length, 0), sets = k => [0, 1, 2, 3, 4, 5, 6].reduce((a, d) => a.concat(a.map(x => x.concat(d))), [[]]).filter(x => x.length === k);
let seed = 7; const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return Math.floor(seed / 0x7fffffff * n) % n; };
const report = (name, wrong) => t(!Object.keys(wrong).length, name, Object.entries(wrong).map(([k, v]) => k + ": " + v.length + "\n       " + v.slice(0, 2).join("\n       ")).join("\n     "));
// what every week of a picked plan has to keep
function check(p, say, cls){
  const m = p.weekMix, ride = p.longDay, run = p.longRunDay; let n = 0;
  HP.buildPlan(p, MON).weeks.forEach(w => { if (/Race/.test(w.phase)) return; n++; const id = p.goal + " " + p.days + " " + J(m) + " lifts " + (p.lifts || 0) + " " + J(p.classes || []) + " week " + w.n + ": " + wk(w);
    if (count(w, "swim") !== m.swim || count(w, "bike") !== m.bike || count(w, "run") !== m.run) say("not the numbers they picked", id);
    const lc = (p.classes || []).filter(c => c.sport === "lift").reduce((a, c) => a + c.days.length, 0); if (count(w, "lift") !== Math.max(p.lifts || 0, lc)) say("a lift went missing", id); if (w.days.some(d => d.sessions.length > 2)) say("three workouts in a day", id);
    if (w.days.some(d => { const k = d.sessions.filter(s => !brick(s)).map(sp); return new Set(k).size < k.length; })) say("a sport twice in a day", id);
    if (!w.days[ride].sessions.some(s => s.type === "bike" && s.long)) say("the long ride moved", id); if (run != null && !w.days[run].sessions.some(s => s.type === "long")) say("the long run moved", id);
    const all = w.days.flatMap(d => d.sessions), L = all.find(s => s.type === "bike" && s.long); if (all.some(s => s.min < 20 && !brick(s))) say("under 20 minutes", id); if (all.some(s => /^Easy ride/.test(s.title) && s.min > L.min)) say("an easy ride longer than the long ride", id); });
  return n;
}

/* 1. the plan */
{ const wrong = {}, say = (k, x) => { (wrong[k] = wrong[k] || []).push(x); }; let n = 0, weeks = 0;
  for (const goal of Object.keys(HOURS)) for (const k of [3, 4, 5, 6]) for (const days of sets(k)) for (const lifts of [0, 1, 2]) for (let s = 1; s < k; s++) for (let b = 1; b <= k; b++) for (let r = 1; r < k; r++){
    if (s + b + r + lifts > 2 * k - 1 || rnd(4)) continue; const ride = days[rnd(k)], rest = days.filter(d => d !== ride);
    const p = {...base, goal, hours: HOURS[goal] * (rnd(2) ? 1 : 1.5), days, longDay: ride, ...(rnd(2) ? {longRunDay: rest[rnd(k - 1)]} : {}), ...(lifts ? {lifts, noLift: undefined} : {}), weekMix: {swim: s, bike: b, run: r}}; n++;
    if (J(HP.weekMixOf(p)) !== J(p.weekMix)) say("numbers that fit were changed", J([days, p.weekMix])); weeks += check(p, say); }
  report(n + " triathlon plans, " + weeks + " weeks: every number that fits is in every week, two a day at most, long days where they were", wrong); }
{ const wrong = {}, say = (k, x) => { (wrong[k] = wrong[k] || []).push(x); }; let n = 0, weeks = 0;
  for (let i = 0; i < 6000; i++){ const goal = Object.keys(HOURS)[rnd(4)], k = 4 + rnd(3), all = sets(k), days = all[rnd(all.length)], ride = days[rnd(k)], rest = days.filter(d => d !== ride), run = rest[rnd(k - 1)];
    const free = rest.filter(d => d !== run), lifts = rnd(3) ? 0 : 1, c = [{sport: ["swim", "bike", "run", "other", "lift"][rnd(5)], name: "Yoga", days: [free[rnd(free.length)]], min: 60}]; if (rnd(2)){ const d2 = free[rnd(free.length)], s2 = ["swim", "bike", "run"][rnd(3)]; if (d2 !== c[0].days[0]) c.push({sport: s2, days: [d2], min: 45}); }
    const p = {...base, goal, hours: HOURS[goal], days, longDay: ride, longRunDay: run, classes: c, ...(lifts ? {lifts, noLift: undefined} : {})}, r = HP.mixRoom(p), m = {}; ["swim", "bike", "run"].forEach(x => { m[x] = r.min[x] + rnd(r.max[x] - r.min[x] + 1); }); if (HP.mixSum(m) > r.total) continue; n++; p.weekMix = m; weeks += check(p, say, 1); }
  report(n + " plans with classes and their own long days, " + weeks + " weeks: a class counts as one, and the numbers hold", wrong); }
{ const off = []; let n = 0; for (const goal of [...Object.keys(HOURS), "half", "hyrox", "bike", "swim", "everyday"]) for (const days of sets(5).concat(sets(3)).filter((x, i) => i % 3 === 0)){ const p = {...base, goal, days, longDay: days[days.length - 1], ...(goal === "bike" ? {bikeEvent: "62"} : goal === "swim" ? {swimEvent: "1500"} : goal === "everyday" ? {cardio: "run", bodyGoal: "lose", raceDate: null} : {})}, a = J(HP.buildPlan(p, MON).weeks); n++;
    for (const w of [null, undefined, {}, {swim: 2}, "3", {swim: "3", bike: 2, run: 2}].concat(HOURS[goal] ? [] : [{swim: 1, bike: 1, run: 1}])) if (a !== J(HP.buildPlan({...p, weekMix: w}, MON).weeks)) off.push(goal + " " + days + " " + J(w)); }
  t(!off.length, n + " plans with nothing picked, a broken value, or another sport: exactly the plan they had", off.slice(0, 3)); }
{ const p = {...base, days: [1, 2, 3, 6], longDay: 6, weekMix: {swim: 4, bike: 2, run: 3}}, m = HP.weekMixOf(p); t(HP.mixSum(m) === 7 && m.bike === 2 && J(HP.weekMixOf({...p, days: [1, 2, 3, 5, 6]})) === J(p.weekMix), "a dropped day brings the biggest numbers down, and they come back with the day", m);
  const q = {...base, days: [1, 2, 3, 5, 6], longDay: 6, classes: [{sport: "swim", days: [1, 3], min: 60}], weekMix: {swim: 1, bike: 2, run: 2}}; t(HP.weekMixOf(q).swim === 2, "two swim classes: never under two swims", HP.weekMixOf(q));
  const big = {...base, days: [6], longDay: 6, weekMix: {swim: 99, bike: -4, run: 1e9}}; let ok = 1; try { HP.buildPlan(big, MON); HP.buildPlan({...big, days: [2, 6]}, MON); } catch(e){ ok = String(e); } t(ok === 1, "one training day or silly numbers never break the plan", ok); }
if (process.env.PLAN_ONLY){ console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0); }

/* 2. the page */
const {chromium} = await import("playwright");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8435);
if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true}); const br = await chromium.launch();
const guard = (name, f) => f().catch(e => t(false, name + " crashed", String(e.message || e).slice(0, 500)));
const NEW = {classes: true, simple: true, raceplan: true, effort: true, nextmeal: true, weekreview: true, eatplan: true, weekswap: true, dragday: true, longdays: true, weekmix: true};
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
  s.done = () => s.tap('.back:not(.out) [data-act="gp-done"]', 500); s.row = () => s.tx('[data-act="gp-mix"]'); s.train = () => p.evaluate(() => [...document.querySelectorAll('.ed-d.run[aria-pressed="true"]')].map(e => +e.dataset.v).join());
  s.note = () => s.tx("#eds-n"); s.err = () => s.tx("#eds-e"); s.shot = async n => { if (SHOTS){ await p.waitForTimeout(250); await p.screenshot({path: SHOTS + "/" + n + ".jpg", type: "jpeg", quality: 92}); } };
  s.wide = () => p.evaluate(() => [...document.querySelectorAll(".ed *, .back:not(.out) .eds *")].filter(e => { const q = e.getBoundingClientRect(); return q.width && !e.closest(".wh") && (q.right > innerWidth + .6 || q.left < -.6); }).length);
  await p.goto("http://localhost:8435/#plan"); await p.waitForSelector("#tabbar:not([hidden])", {timeout: 20000}); await s.tap('[data-act="adjust"]', 600); return s; }
const me = {...base, start: at(-14), built: at(-14), days: [1, 2, 3, 5, 6], longDay: 6, classes: [{sport: "swim", days: [1, 3], min: 60, from: at(-14)}]}, OPEN = '[data-act="gp-mix"]';
const wheelTo = async (s, a, b, c) => { await s.wheel(0, String(a)); await s.wheel(1, String(b)); await s.wheel(2, String(c)); };
const thisWeek = async s => s.p.evaluate(() => [0, 1, 2, 3, 4, 5, 6].map(i => { const d = document.getElementById("d-" + new Date(Date.UTC(2027, 0, 11 + i)).toISOString().slice(0, 10)); return d ? d.innerText.replace(/\s+/g, " ") : ""; }));
await guard("held", async () => { const s = await open(me, {off: true}); t(!await s.p.$(OPEN), "held for Build 13: a member sees no new row"); await s.ctx.close(); });
for (const [theme, w] of [["dark", 0], ["light", 0], ["light", 320]]) await guard(theme + (w || ""), async () => {
  const s = await open(me, {theme, w}), n = theme + (w ? " " + w + " wide" : ""), f = (w || "") + theme;
  const had = await s.row(), o = HP.usualMix(HP.buildPlan(me, MON)); t(had === "Each week " + o.swim + " swim, " + o.bike + " ride, " + o.run + " run" && !await s.wide(), n + ": the row says what a usual week holds now", [had, o, await s.wide()]); await s.shot("1-row-" + f);
  await s.tap(OPEN, 600); t(/^This is a usual week in your plan\./.test(await s.note()) && !await s.err(), n + ": the sheet opens on it and says so", await s.note());
  const first = await s.p.evaluate(() => [...document.querySelectorAll(".back:not(.out) .eds .wh")].map(e => e.textContent)); t(first.join(" ") === "234 12345 1234", n + ": two swim classes, so swims start at two", first);
  await wheelTo(s, 4, 2, 2); t(await s.note() === "8 workouts on 5 days. Your hours stay about the same, so each swim is shorter." && !await s.wide(), n + ": four swims: how many workouts, and shorter swims", [await s.note(), await s.wide()]); await s.shot("2-pick-" + f);
  await wheelTo(s, 4, 3, 3); t(await s.err() === "That's 10 workouts. 5 days fit up to 9. Take one off, or add a training day." && !await s.wide(), n + ": too many says so at once", await s.err()); await s.shot("3-too-many-" + f); await s.done(); t(!!await s.p.$(".back:not(.out) .eds"), n + ": and Done keeps the sheet open");
  await wheelTo(s, 3, 3, 1); t(await s.note() === "One run a week is light for a 70.3. You can still pick it." && !await s.err(), n + ": one run says it's light for the race, and can be picked", [await s.note(), await s.err()]); await s.shot("4-light-" + f);
  await s.tap('.back:not(.out) [data-act="close"]', 500); t(await s.row() === had, n + ": Cancel changes nothing");
  await s.tap(OPEN, 600); await wheelTo(s, 4, 2, 3); await s.done(); t(await s.row() === "Each week 4 swim, 2 ride, 3 run", n + ": Done puts the numbers in the row", await s.row()); await s.shot("5-after-" + f);
  await s.tap('[data-act="gp-day"][data-k="run"][data-v="5"]'); const down = await s.row(); t(/^Each week 3 swim, 2 ride, 2 run$|^Each week 2 swim, 2 ride, 3 run$/.test(down), n + ": a day unticked brings the numbers down to what fits", down);
  t(/^4 days fit up to 7 workouts, so each week is now /.test(await s.p.evaluate(() => (document.querySelector(".toast,#toast") || {innerText: ""}).innerText.trim())), n + ": and says so", await s.p.evaluate(() => (document.querySelector(".toast,#toast") || {innerText: ""}).innerText));
  await s.tap('[data-act="gp-day"][data-k="run"][data-v="5"]'); t(await s.row() === "Each week 4 swim, 2 ride, 3 run", n + ": they come back with the day", await s.row());
  await s.tap('[data-act="gp-save"]', 2500); t(s.saved && J(s.saved.weekMix) === J({swim: 4, bike: 2, run: 3}) && s.saved.longDay === 6, n + ": saved with the plan", s.saved && s.saved.weekMix);
  await s.p.goto("http://localhost:8435/?r=1#plan"); await s.p.waitForSelector("#d-" + at(5)); await s.p.waitForFunction(() => !document.getElementById("splash"), null, {timeout: 15000}); await s.p.waitForTimeout(900);
  const card = await s.p.evaluate(() => document.body.innerText.replace(/\s+/g, " ")); t(/3 runs/.test(card) && /2 rides/.test(card) && /4 swims/.test(card), n + ": Plan's week has 4 swims, 2 rides and 3 runs", (await thisWeek(s)).join(" | ")); await s.shot("6-plan-" + f);
  if (!w){ await s.p.evaluate(d => document.getElementById("d-" + d).scrollIntoView({block: "end"}), at(6)); await s.p.evaluate(() => window.scrollBy(0, 140)); await s.shot("7-week-" + f); }
  await s.ctx.close(); });
await guard("strength", async () => { const s = await open({...me, classes: [], lifts: 1, liftDays: [2], noLift: undefined}); await s.tap(OPEN, 600); await wheelTo(s, 3, 3, 3); t(await s.err() === "That's 10 workouts with strength. 5 days fit up to 9. Take one off, or add a training day.", "strength counts toward the total", await s.err());
  await wheelTo(s, 1, 2, 1); t(await s.note() === "One swim and one run a week is light for a 70.3. You can still pick it.", "two of them at one", await s.note()); await wheelTo(s, 2, 1, 2); t(await s.note() === "One ride a week is light for a 70.3. You can still pick it.", "one ride", await s.note()); await s.ctx.close(); });
await guard("three days", async () => { const s = await open({...me, classes: [], days: [2, 5, 6]}); await s.tap(OPEN, 600); t(!await s.err(), "a three day plan opens with no complaint about the week it has", await s.err()); await s.tap('.back:not(.out) [data-act="gp-done"]', 500); t(!await s.p.$(".back:not(.out) .eds"), "and Done with nothing changed just closes it");
  await s.tap('[data-act="gp-lds"]', 600); await s.tap('.back:not(.out) [data-act="close"]', 500); await s.ctx.close(); });
await guard("fewer hours", async () => { const s = await open({...me, classes: []}); await s.tap(OPEN, 600); await wheelTo(s, 2, 2, 2); const a = await s.note(); await wheelTo(s, 3, 4, 2); const b = await s.note(); t(/^6 workouts on 5 days\. Your (hours stay about the same|week gets about .* shorter)\.$/.test(a) && /^9 workouts on 5 days\. Your /.test(b), "fewer and more workouts say what happens to the hours", [a, b]); await s.ctx.close(); });
await guard("other plans", async () => { for (const goal of ["half", "hyrox", "bike"]){ const s = await open({...me, goal, bikeEvent: "62"}); t(!await s.p.$(OPEN), goal + ": no such row"); await s.ctx.close(); } });
await br.close(); srv.close(); console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
