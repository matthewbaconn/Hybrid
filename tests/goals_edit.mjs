// Goals and Training plan pages (Dec 22, 2026; Boss picked version C). A member with a plan edits it on two pages. Checks:
//   - opening and pressing Update without a change saves the same choices, for every kind of plan
//   - one main goal with strength, a weight goal and other races beside it, all saved
//   - everything the old steps could change is still here (names listed in ROWS)
//   - a race after the main one is kept and said out loud, on the page and on the calendar
//   - a plan that places fewer lifts than asked says so, and new picks stop at what the plan can hold
//   - switching the main goal keeps what still applies and asks for what's missing
//   - leaving without Update changes nothing, and offers Undo
//   - no sideways overflow at 320, 393 and 430 wide, and at 1.75x text
// Mocks the API in the browser (no live data). Run: node tests/goals_edit.mjs  (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8093);
let bad = 0; const t = (ok, name, x) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || x == null ? "" : "\n     " + (typeof x === "string" ? x : JSON.stringify(x)))); if (!ok) bad++; };
const iso = d => d.toISOString().slice(0, 10), T0 = new Date(), add = n => iso(new Date(+T0 + n * 864e5)), J = JSON.stringify;
const body = {weight: 185, goalWeight: null, heightIn: 70, age: 31, sex: "m", daily: "some", name: "Alex", pv: 4, built: iso(T0), start: add(-14)};
const RUN = {...body, goal: "marathon", raceDate: add(130), goalSec: 13500, weekly: 22, longest: 9, prDist: "half", prSec: 6300, days: [0, 1, 3, 5, 6], longDay: 6, lifts: 2, liftDays: [1, 4], ownWeek: 1, liftExp: "Some", peak: 40};
const P = {
  marathon: RUN,
  "marathon, no lift days picked": (({liftDays, ownWeek, peak, ...x}) => x)(RUN),
  "half with weight goal, events and short day": {...RUN, goal: "half", goalSec: 6300, goalWeight: 175, bodyGoal: "lose", trackWeight: true, events: [{date: add(40), name: "City 10K"}, {date: add(150), name: "Trail race"}], shortDays: [{d: 1, mi: 3}]},
  "run fitter, no lifting": {...RUN, goal: "fitness", raceDate: null, goalSec: null, lifts: 0, noLift: true, liftDays: undefined, ownWeek: undefined, prDist: "none", prSec: null, easyPace: 600},
  hyrox: {...body, goal: "hyrox", raceDate: add(90), hours: 6, weekly: 15, longest: 6, prDist: "none", days: [0, 1, 3, 5], longDay: 5, lifts: 2, liftExp: "Some"},
  "70.3, 4 lifts asked": {...body, goal: "tri_half", raceDate: add(120), hours: 8, weekly: 15, longest: 7, swimLevel: "ok", longRide: 30, prDist: "none", days: [0, 1, 3, 5, 6], longDay: 6, lifts: 4, liftExp: "Some"},
  "swim, no lifting": {...body, goal: "swim", swimEvent: "5000", raceDate: add(80), hours: 4, swimLevel: "strong", days: [0, 2, 4], longDay: 4, lifts: 0, noLift: true},
  bike: {...body, goal: "bike", bikeEvent: "100", raceDate: add(100), hours: 6, longRide: 40, days: [1, 3, 5, 6], longDay: 6, lifts: 1, liftExp: "New"},
  "everyday, lose weight": {...body, goal: "everyday", bodyGoal: "lose", goalWeight: 170, raceDate: null, goalSec: null, fitLevel: "some", cardio: "walk", prDist: "none", prSec: null, hours: null, days: [0, 1, 3, 5], longDay: 5, lifts: 3, liftExp: "New"},
  "everyday, own week and kept miles": {...body, goal: "everyday", bodyGoal: "maintain", raceDate: null, goalSec: null, fitLevel: "regular", cardio: "run", keepMi: 25, weekly: 25, longest: 8, prDist: "none", prSec: null, hours: null, days: [0, 1, 2, 3, 4, 5], ownWeek: 1, liftDays: [0, 1, 2, 3, 4], cardioDays: [0, 1, 2, 3, 5], longDay: 5, lifts: 5, liftExp: "Lots"}
};
const b = await chromium.launch();
async function open(prof, o = {}){
  const ctx = await b.newContext({viewport: {width: o.w || 393, height: 852}, isMobile: true, hasTouch: true}), p = await ctx.newPage(), s = {p, ctx, saved: null, prof: JSON.parse(J(prof)), fail: false};
  p.on("pageerror", e => t(false, "page error", e.stack.slice(0, 300)));
  await p.route(/fonts\.|tile\.|open-meteo/, r => r.abort());
  await p.route(/workers\.dev|api\.milesetapp/, r => { const u = new URL(r.request().url()), m = r.request().method();
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "g1", name: "Alex", email: "g@t.test", terms_at: "2026-11-18T10:00:00Z", created: add(-30)}, profile: s.prof, activities: [], done: [], features: {liftdays: true}, strava: {}, garmin: {}, push: {}, settings: {}}});
    if (m === "PUT" && u.pathname === "/api/profile"){ if (s.fail) return r.fulfill({status: 500, json: {error: "Could not save right now."}}); s.saved = JSON.parse(r.request().postData()).profile; }
    return r.fulfill({json: {ok: true}}); });
  await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "x"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); } catch(e){} });
  await p.goto("http://localhost:8093/#plan"); await p.waitForSelector("#tabbar:not([hidden])", {timeout: 20000}); await p.waitForTimeout(500);
  if (o.fs) await p.addStyleTag({content: "html{font-size:" + o.fs * 100 + "%!important}"});
  s.tap = async (sel, ms = 420) => { await p.click(sel); await p.waitForTimeout(ms); await p.waitForFunction(() => !document.querySelector(".nav-old,#app.pushing"), null, {timeout: 5000}).catch(() => {}); };   // the pages slide now (Dec 23): measure once they have landed
  s.edit = async () => { await p.evaluate(() => { const x = document.createElement("button"); x.dataset.act = "edit"; document.body.append(x); x.click(); x.remove(); }); await p.waitForSelector('.ed[data-ed="goals"]'); };
  s.text = () => p.innerText(".ed"); s.sheet = () => p.innerText(".back:not(.out) .eds");
  s.wheel = async (n, txt) => { await p.evaluate(([n, txt]) => { const w = document.querySelectorAll(".back:not(.out) .eds .wh")[n], i = [...w.children].findIndex(e => e.textContent === txt); if (i < 0) throw Error("no " + txt); w.scrollTop = i * 36; }, [n, txt]); await p.waitForTimeout(180); };
  s.done = () => s.tap('.back:not(.out) [data-act="gp-done"]'); s.pick = v => s.tap('.back:not(.out) [data-act="gp-pick"][data-v="' + v + '"]'); s.close = () => s.tap('.back:not(.out) [data-act="close"]');
  s.next = () => s.tap('[data-act="gp-next"]'); s.on = k => p.evaluate(k => [...document.querySelectorAll(".ed-d." + k + '[aria-pressed="true"]')].map(e => +e.dataset.v).join(), k);
  s.save = async () => { s.saved = null; await p.click('[data-act="gp-save"]'); for (let i = 0; i < 40 && !s.saved; i++) await p.waitForTimeout(100); await p.waitForTimeout(1100); return s.saved; };
  await s.edit(); return s;
}
const over = p => p.evaluate(() => [...document.querySelectorAll(".ed *,.back:not(.out) .eds *")].filter(e => { const q = e.getBoundingClientRect(); return q.width && !e.closest(".wh") && !e.classList.contains("sr") && (q.right > innerWidth + .6 || q.left < -.6); }).map(e => e.className + "|" + e.textContent.slice(0, 30)).slice(0, 4));
const guard = (name, f) => f().catch(e => t(false, name + " crashed", String(e.message || e).slice(0, 400)));

const jobs = Object.entries(P).map(([name, prof]) => () => guard(name, async () => {   // nothing touched: the same choices are saved
  const s = await open(prof); await s.next(); await s.tap('[data-act="gp-back"]'); await s.next(); const x = await s.save();
  const skip = new Set(["start", "startOn", "built", "fitAt", "pv", "rwFit", "swaps", "adds", "paceUnknown"]), norm = o => J(Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => !skip.has(k) && v != null).sort()));
  t(x && norm(x) === norm(prof), name + ": Update with nothing changed keeps every choice", x ? norm(x) + "\n     " + norm(prof) : "not saved"); await s.ctx.close(); }));

jobs.push(() => guard("longer marathon long runs", async () => {   // Build 12: a saved plan keeps its long runs until the member taps Update my plan
  await import(new URL("../plan.js", import.meta.url)); const HP = globalThis.HP, long = q => HP.buildPlan(q, iso(T0)).weeks.map(w => Math.max(0, ...w.days.flatMap(d => d.sessions).filter(x => x.type === "long").map(x => x.mi)));
  const prof = {...RUN, raceDate: add(75), goalSec: 11700, weekly: 40, longest: 16, peak: 55, prSec: 5160, days: [0, 1, 3, 4, 5], longDay: 5, liftDays: [2], lifts: 1, start: iso(T0)}, s = await open(prof);
  const was = long(prof); await s.next(); const x = await s.save(), now = long(x);
  t(Math.max(...was) < 20 && Math.max(...now) >= 20 && Math.max(...now) <= 22, "a 40 mile runner taps Update my plan: long runs go from " + Math.max(...was) + " to 20 to 22 miles", {was, now}); await s.ctx.close(); }));

jobs.push(() => guard("build long runs to", async () => {   // Boss, Dec 22: the runner picks their own longest run on the Training plan page
  await import(new URL("../plan.js", import.meta.url)); const HP = globalThis.HP, long = q => Math.max(...HP.buildPlan(q, iso(T0)).weeks.flatMap(w => w.days.flatMap(d => d.sessions).filter(x => x.type === "long").map(x => x.mi)));
  const row = '[data-act="gp-num"][data-k="longPeak"]', base = {...RUN, raceDate: add(75), goalSec: 11700, weekly: 40, longest: 16, peak: 55, prSec: 5160, days: [0, 1, 3, 4, 5], longDay: 5, liftDays: [2], lifts: 1, start: iso(T0)};
  let s = await open(base); await s.next(); t(/^Build long runs to\s*2[012](\.5)? mi$/.test((await s.p.innerText(row)).trim()), "the row shows the plan's own longest run", await s.p.innerText(row));
  await s.tap(row); t(/Suggested for you: 2[012](\.5)? mi/.test(await s.sheet()), "the sheet says what is suggested", await s.sheet()); await s.done(); let x = await s.save(); t(x && x.longPeak == null, "Done without a change keeps the suggestion", x && x.longPeak); await s.ctx.close();
  s = await open(base); await s.next(); await s.tap(row); await s.wheel(0, "18 mi"); await s.done(); t(/18 mi/.test(await s.p.innerText(row)), "the row shows the pick", await s.p.innerText(row)); t(!(await over(s.p)).length, "no sideways overflow with the row"); x = await s.save();
  t(x && x.longPeak === 18 && x.longGoal === "marathon" && long(x) === 18, "a pick of 18 is saved and the plan stops at 18", x && {p: x.longPeak, g: x.longGoal, l: long(x)}); await s.ctx.close();
  s = await open({...RUN, weekly: 15, longest: 5, peak: 25}); await s.next(); await s.tap(row); await s.wheel(0, "22 mi"); await s.done(); const m = (await s.text()).match(/Your longest run tops out at [\d.]+ mi instead of 22: [^\n]+/);
  t(!!m, "a pick that isn't safe says where the plan stops and why", (await s.text()).slice(0, 700)); console.log("     " + (m || "")); x = await s.save(); t(x && x.longPeak === 22 && long(x) < 20, "and the saved plan stops there", x && long(x)); await s.ctx.close();
  s = await open(P.hyrox); await s.next(); t(!await s.p.locator(row).count(), "no such row on a HYROX plan"); await s.ctx.close(); }));

jobs.push(() => guard("several goals", async () => {
  const s = await open({...RUN, liftDays: undefined, ownWeek: undefined, lifts: 0, noLift: true}), {p} = s;
  t(/Main goal\s*Marathon\s*19 weeks to go/.test(await s.text()) && !/Strength/.test(await s.text()), "Goals leads with the main goal", await s.text());
  await s.tap('[data-act="gp-addgoal"]'); await s.pick("strength"); t(/Strength\s*\w{3} and \w{3}/.test(await s.text()), "strength is added beside the marathon with two days", await s.text());
  await s.tap('[data-act="gp-addgoal"]'); await s.pick("lose"); await s.wheel(1, "120 lb"); await s.done(); t(/doctor or registered dietitian/.test(await s.sheet()), "an unsafe goal weight is stopped, in words");
  await s.wheel(1, "175 lb"); await s.done(); t(/Lose weight\s*185 to 175 lb/.test(await s.text()), "losing weight sits beside them", await s.text());
  await s.tap('.ed-plus[data-act="gp-ev"]'); await s.tap('[data-act="gp-evn"][data-v="10K"]', 100); await s.done(); t(/10K/.test(await s.text()) && /marathon stays the main goal/.test(await s.text()), "another race is added before the marathon");
  await s.tap('.ed-plus[data-act="gp-ev"]'); await s.tap('[data-act="gp-evn"][data-v="Half marathon"]', 100);
  const d = new Date(+T0 + 150 * 864e5), M = d.toLocaleString("en-US", {month: "long", timeZone: "UTC"}); await s.wheel(2, String(d.getUTCFullYear())); await s.wheel(0, M); await s.wheel(1, String(d.getUTCDate()));
  t(/after your marathon, so this plan doesn't include it/.test(await s.sheet()), "a race after the marathon says so on the sheet", await s.sheet());
  await s.done(); t(/Half marathon\s*Not in this plan/.test(await s.text()) && /stays saved for your next plan/.test(await s.text()), "and on the page", await s.text());
  await s.next(); const lifts = await s.on("lift"), x = await s.save();
  t(x && x.goal === "marathon" && x.lifts === 2 && x.liftDays.join() === lifts && !x.noLift && x.goalWeight === 175 && x.bodyGoal === "lose" && x.trackWeight === true && x.events.length === 2 && x.peak === 40, "all of it is saved on one plan", x);
  const n = await p.evaluate(pr => HP.buildPlan(pr).weeks[2].days.reduce((a, d) => a + d.sessions.filter(q => q.type === "lift").length, 0), x); t(n === 2, "and the plan has both lifts"); await s.ctx.close(); }));

jobs.push(() => guard("every old control", async () => {
  const s = await open(RUN); await s.p.waitForTimeout(100); let txt = await s.text();
  for (const x of ["Race day", "Goal time", "Find my race", "Add a race", "Describe it in your own words"]) t(txt.includes(x), "Goals has: " + x);
  await s.tap('[data-act="gp-main"]'); const ms = await s.sheet(); for (const x of ["5K", "10K", "Half marathon", "Marathon", "50K", "Run fitter", "HYROX", "Sprint", "Olympic", "70.3", "140.6", "Lose weight", "Get fitter", "Build muscle", "Metric century", "10K swim"]) if (!ms.includes(x)) t(false, "main goals miss " + x);
  await s.close(); await s.next(); txt = await s.text();
  for (const x of ["Long run day", "Short days", "Now", "Build up to", "Longest run lately", "Recent race", "Where you lift", "Session length", "Experience", "Start", "See the plan first", "First name", "Weight", "Height", "Age", "Sex", "Outside of workouts", "Track my weight", "Units", "Where you train"]) t(txt.includes(x), "Training plan has: " + x);
  // change one of each and save
  await s.tap('[data-act="gp-num"][data-k="weekly"]'); await s.wheel(0, "26 mi"); await s.done(); await s.tap('[data-k="peak"]'); t(/Suggested for you/.test(await s.sheet()), "the peak wheel shows the suggestion"); await s.wheel(0, "45 mi"); await s.done();
  await s.tap('[data-act="gp-pr"]'); await s.pick("10k"); await s.wheel(0, "0 h"); await s.wheel(1, "05 min"); await s.done(); t(/doesn't fit/.test(await s.sheet()), "a time that can't be right is stopped"); await s.wheel(1, "48 min"); await s.wheel(2, "30 s"); await s.done();
  await s.tap('[data-act="gp-short"]'); await s.tap('[data-act="gp-sday"][data-v="3"]'); await s.tap('[data-act="gp-sunit"][data-v="min"]'); await s.wheel(0, "35 min"); await s.done(); t(/Short days\s*Thu, 35 min/.test(await s.text()), "short days read back", await s.text());
  await s.tap('.ed-d.run[data-v="2"]', 150); await s.tap('.ed-d.lift[data-v="4"]', 150); await s.tap('.ed-d.lift[data-v="2"]', 150); t(/Tuesday and Wednesday have both/.test(await s.text()), "days with both are named");
  await s.tap('[data-act="gp-long"]'); await s.pick("5"); await s.tap('[data-k="liftGear"]'); await s.pick("db"); await s.tap('[data-k="liftMin"]'); await s.pick("30"); await s.tap('[data-k="daily"]'); await s.pick("feet");
  await s.tap('[data-act="gp-start"]'); await s.pick("tomorrow"); await s.tap('[data-act="gp-preview"]'); t(/Phases/.test(await s.sheet()) && /From 26 mi/.test(await s.sheet()), "the plan can be seen first"); await s.close();
  const x = await s.save(); t(x && x.weekly === 26 && x.peak === 45 && x.prDist === "10k" && x.prSec === 2910 && J(x.shortDays) === '[{"d":3,"min":35}]' && x.days.join() === "0,1,2,3,5,6" && x.liftDays.join() === "1,2" && x.longDay === 5 && x.liftGear === "db" && x.liftMin === 30 && x.daily === "feet" && x.startOn, "every change is saved", x);
  await s.ctx.close(); }));

// Dec 22: sign-up fills the longest run in from the miles a week, so a new number later has to move it too (15 to 35 a week still started at 17); a longest run they typed stays
for (const [was, long, now, want] of [[15, 5, 35, 11], [45, 14, 10, 3], [15, 6, 35, 11], [20, 9, 35, 9]]) jobs.push(() => guard("new miles, " + was + " to " + now, async () => {
  const s = await open({...RUN, weekly: was, longest: long, peak: undefined}); await s.next(); await s.tap('[data-act="gp-num"][data-k="weekly"]'); await s.wheel(0, now + " mi"); await s.done();
  const x = await s.save(); t(x && x.weekly === now && x.longest === want, was + " mi with a " + long + " mi longest, changed to " + now + ": longest " + want, x && [x.weekly, x.longest]); await s.ctx.close(); }));

jobs.push(() => guard("lift room", async () => {
  const s = await open(P["70.3, 4 lifts asked"]); await s.next(); t(/You asked for 4 lifts a week\. This plan fits/.test(await s.text()), "4 lifts asked of a triathlon plan: it says what fits", await s.text()); await s.ctx.close();
  const h = await open(P.hyrox); await h.next(); const run = (await h.on("run")).split(","), on = (await h.on("lift")).split(",").filter(Boolean); for (const d of run) if (!on.includes(d)) await h.tap('.ed-d.lift[data-v="' + d + '"]', 200);
  t((await h.on("lift")).split(",").length === 3 && /up to 3 lifting days/.test(await h.p.innerText(".toast")), "HYROX stops at 3 lifting days and says why");
  await h.tap('.ed-d.run[data-v="' + (await h.on("lift")).split(",")[0] + '"]', 200); t((await h.on("lift")).split(",").length === 2, "unticking a training day frees its lift"); await h.ctx.close(); }));

jobs.push(() => guard("switching", async () => {
  const s = await open({...RUN, raceName: "City Marathon", raceCity: "Miami"}); t(/City Marathon/.test(await s.text()), "a picked race shows its name");
  await s.tap('[data-act="gp-main"]'); await s.pick("hyrox"); t(/HYROX/.test(await s.text()) && !/City Marathon|Goal time/.test(await s.text()), "switching to HYROX drops the marathon's name and time");
  await s.next(); await s.tap('[data-act="gp-save"]'); t(/Hours a week/.test(await s.sheet()) && /how many hours/.test(await s.text()), "and asks for training hours before saving"); await s.wheel(0, "6 h"); await s.done(); let x = await s.save();
  t(x && x.goal === "hyrox" && x.hours === 6 && x.raceDate === RUN.raceDate && !x.raceName && !x.goalSec && !x.ownWeek && x.liftDays.every(d => x.days.includes(d)), "the HYROX plan is saved", x);
  await s.edit(); await s.tap('[data-act="gp-main"]'); await s.pick("fit-lose"); t(!/Race day/.test(await s.text()) && /Goal weight/.test(await s.text()), "an everyday goal has no race day, and asks for a goal weight");
  await s.next(); await s.tap('[data-act="gp-save"]'); t(await s.p.$('.ed[data-ed="goals"]') && /Lose weight/.test(await s.sheet()), "a missing goal weight opens its own wheel"); await s.wheel(1, "172 lb"); await s.done(); await s.next(); x = await s.save();
  t(x && x.goal === "everyday" && x.bodyGoal === "lose" && x.goalWeight === 172 && x.raceDate == null && x.hours == null, "the everyday plan is saved", x);
  await s.edit(); await s.tap('[data-act="gp-main"]'); await s.pick("bike:100"); t(/Race day/.test(await s.sheet()), "back to a race: it asks for the day"); await s.done(); t(/Century ride/.test(await s.text()), "and names the ride"); await s.ctx.close(); }));

jobs.push(() => guard("leaving", async () => {
  const s = await open(RUN); await s.next(); await s.tap('.ed-d.run[data-v="4"]'); await s.tap('[data-act="gp-back"]'); await s.tap('[data-act="gp-back"]'); t(!(await s.p.$(".ed")) && !s.saved && /weren't saved/.test(await s.p.innerText(".toast")), "leaving saves nothing and says so");
  await s.tap(".toast-undo"); await s.next(); t((await s.on("run")) === "0,1,3,4,5,6", "Undo brings the draft back"); s.fail = true; await s.p.click('[data-act="gp-save"]'); await s.p.waitForSelector(".ed #s-err:not(:empty)", {timeout: 8000}); t((await s.on("run")) === "0,1,3,4,5,6", "a failed save keeps the draft on screen with the reason"); await s.ctx.close(); }));

// "Adjust plan" at the top of Plan (Dec 23; Boss: "Yes, add the button"): straight to the Training plan page, and Back is Plan
jobs.push(() => guard("adjust plan", async () => {
  const s = await open(RUN); await s.tap('[data-act="gp-back"]'); const B = '#app .pv6-top [data-act="adjust"]', on = k => s.p.$('.ed[data-ed="' + k + '"]'), back = () => s.p.getAttribute('.ed [data-act="gp-back"]', "aria-label");
  const q = await s.p.evaluate(B => { const e = document.querySelector(B), r = e.getBoundingClientRect(); return {t: e.textContent, h: r.height, y: r.top, hit: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === e}; }, B);
  t(q.t === "Adjust plan" && q.h >= 44 && q.y < 200 && q.hit, "Adjust plan sits at the top of Plan, easy to tap", q);
  t(!!(await s.p.$('#plan-tools [data-act="edit"]')), "the Change goal row is still at the bottom");
  await s.tap(B); t(await on("plan") && !(await on("goals")), "it opens the Training plan page, no Goals page first"); t((await back()) === "Back to Plan", "and Back says Plan", await back());
  await s.tap('[data-act="gp-back"]'); t(!(await s.p.$(".ed")) && await s.p.$(B) && !s.saved, "Back returns to Plan and saves nothing");
  await s.tap(B); await s.tap('.ed-d.run[data-v="4"]'); await s.tap('[data-act="gp-back"]'); t(/weren't saved/.test(await s.p.innerText(".toast")), "a change left behind says so");
  await s.tap(".toast-undo"); t(await on("plan") && (await s.on("run")) === "0,1,3,4,5,6" && (await back()) === "Back to Plan", "Undo brings it back, still one step from Plan");
  let x = await s.save(); t(x && x.days.join() === "0,1,3,4,5,6" && x.goal === "marathon" && x.goalSec === RUN.goalSec && x.raceDate === RUN.raceDate, "Update saves the change and keeps the goal and race", x);
  await s.edit(); await s.next(); t((await back()) === "Back to Goals", "the usual way in still goes back to Goals"); await s.ctx.close();
  const e = await open({...RUN, raceDate: add(-3)}); await e.tap('[data-act="gp-back"]'); if (await e.p.$(B)){ await e.tap(B); t(!!(await e.p.$('.ed[data-ed="goals"]')), "a finished race opens Goals, to pick what's next"); } else t(false, "no button after the race"); await e.ctx.close(); }));
for (const [w, f] of [[320, 1], [430, 1], [320, 1.4]]) jobs.push(() => guard("adjust fit " + w, async () => {
  const s = await open(RUN, {w, fs: f}); await s.tap('[data-act="gp-back"]'); const o = await s.p.evaluate(() => { const r = s => document.querySelector("#app .pv6-top " + s).getBoundingClientRect(), a = r(".pv6-adj"), u = r(".pv6-sub"), c = r(".calbtn"), h = [...document.querySelectorAll("#app .pv6-btns .arrow")].pop().getBoundingClientRect(); return {adj: [a.left, a.right, a.top, a.bottom], sub: [u.left, u.right], w: innerWidth, over: a.bottom - c.top, edge: Math.abs(a.right - h.right)}; });
  t(o.adj[1] <= o.w && o.sub[1] <= o.adj[0] + 1 && o.adj[2] >= 0 && o.over <= 1, w + " wide, " + f + "x text: Adjust plan fits beside the week line, clear of the arrows", o); await s.ctx.close(); }));

jobs.push(() => guard("own words, units", async () => {
  const s = await open(RUN); await s.tap('[data-act="gp-words"]'); await s.p.fill("#eds-t", "hello"); await s.done(); t(/couldn't tell/.test(await s.sheet()), "own words: says when it can't tell"); await s.p.fill("#eds-t", "lift 3 days and run 15 miles a week and lose weight"); await s.done(); t(/what I understood/.test(await s.sheet()), "own words: reads back what it understood"); await s.done();
  await s.next(); const u = await s.p.$('[data-act="gp-units"]'); t(!!u, "units are on the page"); await s.tap('[data-act="gp-units"]'); await s.pick("metric"); t(/km/.test(await s.text()) && /84 kg|83\.9 kg/.test(await s.text()), "kilometers change every number", await s.text());
  await s.tap('[data-k="weight"]'); await s.done(); const w = await s.p.evaluate(() => document.querySelector('[data-k="weight"] b').textContent); t(w === "83.9 kg", "Done without moving the wheel keeps the exact weight (" + w + ")"); await s.ctx.close(); }));

for (const [w, f] of [[320, 1], [430, 1], [393, 1.75], [320, 1.75]]) for (const k of ["half with weight goal, events and short day", "70.3, 4 lifts asked", "everyday, own week and kept miles"]) jobs.push(() => guard("fit " + w, async () => {
  const s = await open(P[k], {w, fs: f}), out = []; const chk = async n => { const o = await over(s.p); if (o.length) out.push(n + ": " + o.join(" / ")); };
  await s.p.waitForTimeout(700); await chk("goals"); for (const a of ["gp-addgoal", "gp-main", "gp-date", "gp-time", "gp-weight"]) if (await s.p.$('[data-act="' + a + '"]')){ await s.tap('[data-act="' + a + '"]'); await chk(a); await s.close(); }
  await s.tap('.ed-plus[data-act="gp-ev"]'); await chk("race"); await s.close(); await s.next(); await chk("plan"); for (const a of ["gp-short", "gp-pr", "gp-start"]) if (await s.p.$('[data-act="' + a + '"]')){ await s.tap('[data-act="' + a + '"]'); await chk(a); await s.close(); }
  t(!out.length, w + " wide, " + f + "x text, " + k + ": nothing sticks out", out.join("\n     ")); await s.ctx.close(); }));

await Promise.all(Array.from({length: 5}, async () => { while (jobs.length) await jobs.shift()(); }));
await b.close(); srv.close();
console.log(bad ? bad + " goals and plan edit check(s) failed" : "goals and training plan pages: all checks pass");
process.exit(bad ? 1 : 0);
