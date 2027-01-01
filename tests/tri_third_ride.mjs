// New 70.3 and full-distance plans start at three rides a week for a member who trains 12+ hours on six days (Dec 25, 2026; Boss: "Yes, build it"). Checks:
//   1. plan.js: who gets it and who doesn't. The third ride adds time only while the hours leave room, a taper week never gets longer, every
//      ride is worth doing, nothing goes missing, two workouts a day at most, long days stay put; with strength and classes too
//   2. a plan already under way never changes: not when it's opened, edited or upgraded. A new race is a new plan. Picked numbers win
//   3. the switch: held with the rest of Build 13 (Dec 30; before, for the update after it)
//   4. the page: a member starting a 70.3 gets the third ride when it's open and not when it's held; a member already on one keeps two
// Mocks the API in the browser (no live data). Run: node tests/tri_third_ride.mjs (PLAN_ONLY=1 for parts 1 to 3, SHOTS=<folder> for pictures)
import "../units.js"; import "../plan.js";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import {build13, BUILD13} from "../api/build13.mjs";
const HP = globalThis.HP, J = JSON.stringify, root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), SHOTS = process.env.SHOTS;
let bad = 0; const t = (ok, name, x) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || x == null ? "" : "\n     " + (typeof x === "string" ? x : J(x)))); if (!ok) bad++; };
const MON = "2027-01-11", at = n => HP.addDays(MON, n), DN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], SIX = [0, 1, 2, 3, 5, 6];
const base = {name: "Alex", weight: 165, heightIn: 70, age: 29, sex: "m", pv: HP.PLAN_V, rwFit: 1, built: MON, start: MON, prDist: "10k", prSec: 3000, liftExp: "Some", goal: "tri_half", raceDate: at(118), hours: 14, weekly: 18, longest: 8, swimLevel: "ok", longRide: 35, noLift: true, days: SIX, longDay: 6};
const S = w => w.days.flatMap(d => d.sessions), brick = s => /^Brick/.test(s.title), sp = s => ["swim", "bike", "lift"].includes(s.type) ? s.type : s.type === "cardio" || s.type === "hyrox" ? "other" : "run";
const count = (w, k) => S(w).filter(s => sp(s) === k && !brick(s)).length, mins = w => S(w).reduce((a, s) => a + (s.min || 0), 0), line = w => w.days.map((d, i) => DN[i] + " " + (d.sessions.map(s => s.title).join(" + ") || "-")).join(" | ");
const weeks = p => HP.buildPlan(p, MON).weeks, inPlay = w => !/Race/.test(w.phase);
let seed = 11; const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return Math.floor(seed / 0x7fffffff * n) % n; };
const report = (name, wrong) => t(!Object.keys(wrong).length, name, Object.entries(wrong).map(([k, v]) => k + ": " + v.length + "\n       " + v.slice(0, 2).join("\n       ")).join("\n     "));

/* 1. the plan */
{ const off = [], on = [], pick = {tri_half: 1, tri_full: 1}; let n = 0;
  for (const goal of ["tri_sprint", "tri_olympic", "tri_half", "tri_full", "half", "hyrox", "bike", "swim", "everyday"]) for (const days of [[1, 3, 5, 6], [1, 2, 3, 5, 6], SIX, [0, 1, 2, 3, 4, 5, 6]]) for (const hours of [null, 0, 6, 10, 11.5, 12, 14.5, 20, 40]){
    const p = {...base, goal, days, hours, ...(goal === "bike" ? {bikeEvent: "62"} : goal === "swim" ? {swimEvent: "1500"} : {})}, a = weeks(p), b = weeks({...p, ride3: 1}), want = !!pick[goal] && days.length >= 6 && hours >= 12; n++;
    if (!want && J(a) !== J(b)) off.push(goal + " " + days.length + "d " + hours + "h changed"); if (want && !b.filter(inPlay).every(w => count(w, "bike") === 3)) on.push(goal + " " + days.length + "d " + hours + "h");
    if (a.filter(inPlay).some(w => /^tri/.test(goal) && count(w, "bike") !== 2)) off.push(goal + " without the stamp isn't at two rides"); }
  t(!off.length, n + " plans: sprint, Olympic, under 12 hours, under six days and every other sport stay exactly as they were", off.slice(0, 4)); t(!on.length, "70.3 and full at 12+ hours and six days: three rides in every week before race week", on.slice(0, 4)); }
{ const wrong = {}, say = (k, x) => { (wrong[k] = wrong[k] || []).push(x); }; let n = 0, wn = 0, added = 0, shared = 0;
  for (let i = 0; i < 4000; i++){
    const goal = rnd(2) ? "tri_half" : "tri_full", hours = 12 + rnd(17) / 2, days = rnd(4) ? [0, 1, 2, 3, 4, 5, 6].filter((d, k, a) => d !== rnd(7) || a.length < 7).slice(0, 7) : SIX; if (days.length < 6) continue;
    const longDay = days[rnd(days.length)], rest = days.filter(d => d !== longDay), lifts = rnd(3), p = {...base, goal, hours, days, longDay, weekly: 8 + rnd(32), longest: 3 + rnd(12), longRide: 10 + rnd(60), swimLevel: ["new", "ok", "strong"][rnd(3)], age: 18 + rnd(50), raceDate: at(7 * (6 + rnd(18)) + rnd(7)), ...(rnd(3) ? {} : {longRunDay: rest[rnd(rest.length)]}), ...(lifts ? {lifts, noLift: undefined, ...(rnd(2) ? {liftDays: rest.slice(0, lifts)} : {})} : {})};
    const a = weeks(p), b = weeks({...p, ride3: 1}); n++;
    if (!HP.ride3On({...p, ride3: 1})){ say("should have three rides", J(p)); continue; }
    b.forEach((w, k) => { const o = a[k], id = goal + " " + hours + "h " + days + " long " + longDay + " lifts " + lifts + " wk " + w.n + " " + w.phase + ": " + line(w) + "\n         was " + line(o); if (!inPlay(w)){ if (J(w) !== J(o)) say("race week changed", id); return; } wn++;
      const R = w.days.flatMap(d => d.sessions).filter(s => s.type === "bike"), L = R.find(s => s.long), O = S(o).filter(s => s.type === "bike"), more = mins(w) - mins(o), iv = R.find(s => !s.long && !/^Easy ride/.test(s.title)), was = O.find(s => !s.long);
      if (R.length !== 3) say("not three rides", id); if (["swim", "run", "lift"].some(k => count(w, k) < count(o, k))) say("a workout went missing", id); if (w.days.some(d => d.sessions.length > 2)) say("three workouts in a day", id);
      if (w.days.some(d => { const k = d.sessions.filter(s => !brick(s)).map(sp); return new Set(k).size < k.length; })) say("a sport twice in a day", id);
      if (!w.days[longDay].sessions.some(s => s.type === "bike" && s.long)) say("the long ride moved", id); if (p.longRunDay != null && !w.days[p.longRunDay].sessions.some(s => s.type === "long")) say("the long run moved", id);
      if (L && O.find(s => s.long) && L.min !== O.find(s => s.long).min) say("the long ride's length changed", id); if (R.some(s => s.min < Math.min(30, L.min))) say("a ride too short to be worth it", id); if (iv && was && iv.min < Math.min(45, was.min)) say("the second ride went under 45 min", id);
      if (iv && iv.min !== was.min && more > 5 && mins(w) > hours * 60 + 5) say("shortened and still over their hours", id); if (more > 45) say("more than 45 min added", id); if (more > 5 && mins(w) > Math.max(hours * 60, mins(o)) + 5) say("goes over the hours they gave", id);
      if (/Taper/.test(w.phase) && more > 0) say("a taper week got longer", id); if (more > 0) added++; else shared++;
      if (k && inPlay(b[k - 1]) && !/lighter/.test(b[k - 1].phase) && mins(w) / mins(b[k - 1]) > Math.max(1.26, mins(o) / mins(a[k - 1]) + .04)) say("a bigger jump from the week before than the plan had", id); }); }
  report(n + " made-up members, " + wn + " weeks (" + added + " longer, " + shared + " the same length): three rides, nothing missing, no week past their hours because of it", wrong); }
{ const wrong = {}, say = (k, x) => { (wrong[k] = wrong[k] || []).push(x); }; let n = 0, on = 0;
  for (let i = 0; i < 4000; i++){ const lifts = rnd(3), c = [{sport: ["swim", "bike", "run", "lift", "other"][rnd(5)], name: "Yoga", days: [[0, 1, 2, 3, 5][rnd(5)]], min: 60}]; if (rnd(2)){ const d = [0, 1, 2, 3, 5][rnd(5)]; if (d !== c[0].days[0]) c.push({sport: ["swim", "bike", "run"][rnd(3)], days: [d], min: 45}); }
    const p = {...base, goal: rnd(2) ? "tri_half" : "tri_full", hours: 12 + rnd(8), classes: c, ride3: 1, ...(lifts ? {lifts, noLift: undefined} : {})}; n++; if (!HP.ride3On(p)){ if (J(weeks(p)) !== J(weeks({...p, ride3: undefined}))) say("not on, but changed", J(p)); continue; } on++;
    weeks(p).filter(inPlay).forEach(w => { const id = J(c) + " lifts " + lifts + " wk " + w.n + " " + line(w); if (w.start > at(118 - 10)) return;
      if (count(w, "bike") !== 3) say("not three rides", id); if (w.days.some(d => d.sessions.filter(s => !brick(s)).length > 2)) say("three workouts in a day", id); if (S(w).filter(s => s.cls).length !== c.reduce((a, x) => a + x.days.length, 0)) say("a class went missing", id);
      if (w.days.some(d => { const k = d.sessions.filter(s => !brick(s)).map(sp); return new Set(k).size < k.length; })) say("a sport twice in a day", id); }); }
  report(n + " plans with classes (" + on + " at three rides): a ride class counts as one of the three, and every class is there", wrong); }

{ const wrong = [], tap = [], hi = []; let n = 0, tp = 0;   // the gentle start for someone who barely runs, and the lighter weeks before race day (plan version 6)
  for (const goal of ["tri_half", "tri_full"]) for (const hours of [12, 14, 18]) for (const wk of [6, 8, 12, 17, 24]) for (const lifts of [0, 2]) for (const weekly of [undefined, 0, 3, 5, 7.5, 8, 12, 30]){
    const p = {...base, goal, hours, weekly, longest: weekly ? weekly / 2.5 : 0, raceDate: at(wk * 7 - 1), ...(lifts ? {lifts, noLift: undefined} : {})}, a = weeks(p), b = weeks({...p, ride3: 1}), id = goal + " " + hours + "h " + weekly + " mi " + wk + " weeks"; n++;
    if (!(weekly >= 8)){ if (J(a) !== J(b) || HP.ride3On({...p, ride3: 1})) wrong.push(id); } else if (!HP.ride3On({...p, ride3: 1})) hi.push(id);
    b.forEach((w, k) => { if (/Taper|Race/.test(w.phase)){ tp++; if (mins(w) > mins(a[k])) tap.push(id + " week " + w.n + ": " + mins(a[k]) + " to " + mins(w)); } }); }
  t(!wrong.length, n + " plans: under 8 miles a week the gentle start is exactly the plan it was, with no third ride", wrong.slice(0, 4)); t(!hi.length, "from 8 miles a week they get it", hi.slice(0, 4)); t(!tap.length, tp + " lighter weeks before a race: none gets longer", tap.slice(0, 4)); }

/* 2. who is a new plan */
{ const st = (p, old, on = true) => HP.startRide3({...p}, old, on, MON).ride3 === 1, half = {...base}, had3 = {...base, ride3: 1};
  t(st(half, null) && st(half, {...base, sample: true}), "a first plan is new"); t(!st(half, null, false) && !st({...half, ride3: 1}, null, false), "held: no plan gets it, even with a stray stamp");
  t(!st(half, base) && !st({...half, days: [0, 1, 2, 3, 4, 6], hours: 16, raceDate: at(140)}, base), "a plan already under way: editing days, hours or the race's date never adds a ride"); t(!st({...half, ride3: 1}, base), "nor does a stray stamp");
  t(st({...half, hours: 13}, had3, false), "a plan that started with it keeps it through an edit"); t(st(half, {...base, goal: "half"}) && st({...base, goal: "tri_full"}, base), "a new kind of race is a new plan"); t(st(half, {...base, raceDate: at(-3)}), "so is the next 70.3 once the last one is over");
  t(!st({...base, goal: "tri_olympic"}, had3) && !st({...base, goal: "marathon"}, null), "other races never carry it");
  const o = HP.planOffer({...base, pv: 3}, MON); t(!o || o.p.ride3 !== 1, "\"We've improved your plan\" never adds it"); }
{ const m = {...base, ride3: 1}, q = m2 => weeks({...m, weekMix: m2}).filter(inPlay); t(q({swim: 3, bike: 2, run: 3}).every(w => count(w, "bike") === 2) && q({swim: 2, bike: 4, run: 3}).every(w => count(w, "bike") === 4), "their own number of rides wins over the start");
  t(J(weeks({...m, weekMix: {swim: 3, bike: 2, run: 3}})) === J(weeks({...base, weekMix: {swim: 3, bike: 2, run: 3}})), "and the plan is exactly the one those numbers always made");
  const a = weeks(m)[4], b = q({swim: 2, bike: 3, run: 3})[4], r = w => S(w).filter(s => s.type === "bike").map(s => s.min).sort((x, y) => x - y).join(); t(r(a) === r(b), "dropping a swim leaves the three rides their length", [r(a), r(b)]); t(J(HP.usualMix(HP.buildPlan(m, MON))) === J({swim: 3, bike: 3, run: 3}), "Each week shows 3 rides"); }

/* 3. the switch */
{ const B = build13({ownerId: async () => "own"}), env = o => ({BUILD13_OPEN: o, DB: {prepare: () => ({all: async () => ({results: [{user_id: "rev"}]})})}}); t(BUILD13.includes("ride3") && !B.open(env(""), "ride3") && !B.open(env("weekmix"), "ride3") && B.open(env("ride3"), "ride3") && B.open(env("all"), "ride3"), "held with Build 13: closed until its name or all is opened");
  const f = async (o, id) => (await B.features(env(o), id)).ride3; t(await f("weekmix", "x") === false && await f("all,ride3", "x") === true && await f("", "own") === true && await f("", "rev") === true, "members wait, Boss and Apple's reviewer can try it"); }
if (process.env.PLAN_ONLY){ console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0); }

/* 4. the page */
const {chromium} = await import("playwright");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8436);
if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true}); const br = await chromium.launch();
const guard = (name, f) => f().catch(e => t(false, name + " crashed", String(e.message || e).slice(0, 1500)));
const FEAT = {...Object.fromEntries(BUILD13.map(k => [k, true])), clean: false};
async function open(prof, {ride3 = true, theme = "dark", w = 393} = {}){
  const ctx = await br.newContext({viewport: {width: w, height: w < 393 ? 720 : 852}, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true, timezoneId: "America/New_York", reducedMotion: "reduce", serviceWorkers: "block"}), p = await ctx.newPage(), s = {p, ctx, prof};
  await p.clock.setFixedTime(new Date(MON + "T09:41:00-05:00")); p.on("pageerror", e => t(false, "page error", e.stack.slice(0, 300)));
  await p.route(/fonts\.g|tile\.|open-meteo|posthog|facebook|googletag/, r => r.abort());
  await p.route(/workers\.dev|api\.milesetapp/, r => { const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "g1", name: "Alex", email: "g@t.test", terms_at: "2026-11-18T10:00:00Z", created: at(-30)}, profile: s.prof, activities: [], done: [], features: {...FEAT, ride3}, strava: {}, garmin: {}, push: {}, settings: {tips: ["today", "plan", "food", "training", "activities", "moved"]}}});   // they have seen the first-look guides (tests/calm_start.mjs), which would sit over the page
    if (r.request().method() === "PUT" && u.pathname === "/api/profile") s.prof = s.saved = JSON.parse(r.request().postData()).profile; return r.fulfill({json: {ok: true}}); });
  await ctx.addInitScript(th => { localStorage.setItem("hp-token", "x"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-theme", th); }, theme);
  s.tap = async (q, ms = 420) => { await p.click(q); await p.waitForTimeout(ms); }; s.row = () => p.evaluate(() => document.querySelector('[data-act="gp-mix"]').innerText.replace(/\s+/g, " ").trim());   // found and read in one go: a page drawn again in between leaves a loose row, whose text has no spaces
  s.shot = async n => { if (SHOTS){ await p.waitForTimeout(250); await p.screenshot({path: SHOTS + "/" + n + ".jpg", type: "jpeg", quality: 92}); } };
  await p.goto("http://localhost:8436/#plan"); await p.waitForSelector("#tabbar:not([hidden])", {timeout: 20000}); await s.tap('[data-act="adjust"]', 600); return s; }
const old = {...base, start: at(-14), built: at(-14)};
await guard("keeps two", async () => { const s = await open(old); t(await s.row() === "Each week 3 swim, 2 ride, 3 run", "a member already on a 70.3 still has two rides with it open", await s.row()); await s.tap('[data-act="gp-day"][data-k="run"][data-v="5"]'); await s.tap('[data-act="gp-day"][data-k="run"][data-v="4"]'); await s.tap('[data-act="gp-save"]', 2500);
  t(s.saved && s.saved.ride3 === undefined && s.saved.days.includes(4), "and after changing a day and saving", s.saved && [s.saved.ride3, s.saved.days]); await s.ctx.close(); });
for (const [theme, w] of [["dark", 393], ["light", 393], ["light", 320]]) await guard("new plan " + theme + w, async () => { const s = await open({...old, ride3: 1}, {theme, w}), f = theme + w; t(await s.row() === "Each week 3 swim, 3 ride, 3 run", f + ": a plan that started with three rides says so", await s.row()); await s.shot("1-row-" + f);
  await s.tap('[data-act="gp-mix"]', 600); const n = await s.p.$eval("#eds-n", e => e.innerText.trim()); t(/^This is a usual week in your plan\./.test(n), f + ": the sheet opens on it with no complaint", n); await s.shot("2-sheet-" + f); await s.tap('.back:not(.out) [data-act="close"]', 500);
  await s.p.goto("http://localhost:8436/?r=1#plan"); await s.p.waitForSelector("#d-" + at(5)); await s.p.waitForFunction(() => !document.getElementById("splash"), null, {timeout: 15000}); await s.p.waitForTimeout(900); const x = await s.p.evaluate(() => document.body.innerText.replace(/\s+/g, " ")); t(/3 rides/.test(x) && /easy ride/i.test(x), f + ": Plan's week has three rides, one of them easy", x.slice(0, 900));
  const wide = await s.p.evaluate(() => document.documentElement.scrollWidth - innerWidth); t(wide <= 0, f + ": nothing runs off the side", wide); await s.p.evaluate(d => document.getElementById("d-" + d).scrollIntoView({block: "start"}), at(0)); await s.shot("3-week-" + f); await s.p.evaluate(d => document.getElementById("d-" + d).scrollIntoView({block: "end"}), at(6)); await s.p.evaluate(() => window.scrollBy(0, 140)); await s.shot("4-week-end-" + f); await s.ctx.close(); });
// the same week on a plan that was already under way, for the before picture
for (const theme of ["dark", "light"]) await guard("before " + theme, async () => { const s = await open(old, {theme}); await s.p.goto("http://localhost:8436/?r=1#plan"); await s.p.waitForSelector("#d-" + at(5)); await s.p.waitForFunction(() => !document.getElementById("splash"), null, {timeout: 15000}); await s.p.waitForTimeout(900);
  const x = await s.p.evaluate(() => document.body.innerText.replace(/\s+/g, " ")); t(/2 rides/.test(x) && !/easy ride/i.test(x), theme + ": a plan already under way shows two rides"); await s.p.evaluate(d => document.getElementById("d-" + d).scrollIntoView({block: "start"}), at(0)); await s.shot("0-before-" + theme); await s.ctx.close(); });
// the way a member gets there: Goals, Change, 70.3 triathlon, then Training plan
for (const ride3 of [true, false]) await guard("switching race, " + (ride3 ? "open" : "held"), async () => { const s = await open({...old, goal: "tri_olympic"}, {ride3}); t(await s.row() === "Each week 3 swim, 2 ride, 2 run", "an Olympic plan has two rides", await s.row());
  await s.p.evaluate(() => { const x = document.createElement("button"); x.dataset.act = "edit"; document.body.append(x); x.click(); x.remove(); }); await s.p.waitForSelector('.ed[data-ed="goals"]'); await s.p.waitForTimeout(600); await s.tap('[data-act="gp-main"]', 600); await s.tap('.back:not(.out) [data-act="gp-pick"][data-v="tri_half"]', 600); await s.tap('[data-act="gp-next"]', 900);
  const row = await s.row(); t(row === "Each week 3 swim, " + (ride3 ? 3 : 2) + " ride, 3 run", ride3 ? "open: a member who switches to a 70.3 sees three rides before saving" : "held: two", row); await s.tap('[data-act="gp-save"]', 2500); t(s.saved && (s.saved.ride3 === 1) === ride3 && s.saved.goal === "tri_half", ride3 ? "and saves them" : "and nothing is stamped", s.saved && [s.saved.goal, s.saved.ride3]); await s.ctx.close(); });
await br.close(); srv.close(); console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
