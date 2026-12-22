// The longer session on Saturday or Sunday, for every goal and sport (Dec 22, 2026, Matthew: "make sure that members can choose their
// longer session day on Saturday and Sunday too, for every kind of activity or goal they have"). Checks:
//   1. plan.js: for every goal and sport, from Monday-to-Friday weeks of 3, 4 and 5 days, picking Saturday or Sunday (the app's own
//      longPick) keeps the number of training days and puts the long session on that day in every normal week
//   2. Training plan page: Saturday and Sunday are always in the list; picking one she doesn't train moves the day over, says so and
//      saves; picking the old day again puts it all back; a lifting-only week has no row that does nothing
//   3. Sign-up: "A bit about you" has the row for every goal, Get fitter and own sports too
// Mocks the API in the browser (no live data). Run: node tests/long_day_weekend.mjs  (serves this folder itself)
import "../plan.js";
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8398);
let bad = 0; const t = (ok, name, x) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || x == null ? "" : "\n     " + (typeof x === "string" ? x : JSON.stringify(x)))); if (!ok) bad++; };
const iso = d => d.toISOString().slice(0, 10), T0 = new Date(), add = n => iso(new Date(+T0 + n * 864e5)), J = JSON.stringify;
const body = {weight: 185, goalWeight: null, heightIn: 70, age: 31, sex: "m", daily: "some", name: "Alex", pv: 4, built: iso(T0), start: add(-14)};
const HP = globalThis.HP, T = iso(T0), MON = HP.addDays(T, -((new Date(T + "T12:00:00Z").getUTCDay() + 6) % 7)), DF = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const code = fs.readFileSync(path.join(root, "index.html"), "utf8"), m0 = code.match(/\nfunction longPick\([\s\S]*?\n\}\n/);
const longPick = m0 ? new Function("DAYF", "return " + m0[0].trim())(DF) : (p, to) => { p.longDay = to; };
const FIT = {goal: "everyday", goalWeight: 172, raceDate: null, goalSec: null, fitLevel: "some", hours: null}, RACE = {raceDate: HP.addDays(T, 110)};
const ALL = {"5K": {goal: "5k", ...RACE}, "10K": {goal: "10k", ...RACE}, half: {goal: "half", ...RACE}, marathon: {goal: "marathon", ...RACE}, "50K": {goal: "50k", ...RACE}, "run fitter": {goal: "fitness", raceDate: null}, hyrox: {goal: "hyrox", ...RACE},
  "sprint tri": {goal: "tri_sprint", ...RACE}, "olympic tri": {goal: "tri_olympic", ...RACE}, "70.3": {goal: "tri_half", ...RACE}, "140.6": {goal: "tri_full", ...RACE}, "bike 50K": {goal: "bike", bikeEvent: "31", ...RACE}, century: {goal: "bike", bikeEvent: "100", ...RACE}, "swim 1500": {goal: "swim", swimEvent: "1500", ...RACE}, "10K swim": {goal: "swim", swimEvent: "10000", ...RACE}};
for (const [g, n] of [["lose", "lose weight"], ["maintain", "get fitter"], ["gain", "build muscle"]]) for (const c of ["walk", "run", "bike", "mix", "own"]) ALL[n + ", " + c] = {...FIT, bodyGoal: g, cardio: c, ...(c === "own" ? {otherSport: "tennis"} : {})};
const size = s => s.min || (s.mi || 0) * 10;
let plans = 0; const wrong = [];
for (const [name, g] of Object.entries(ALL)) for (const days of [[0, 2, 4], [0, 1, 3, 4], [0, 1, 2, 3, 4]]) for (const to of [5, 6]) for (const lift of ["none", "count", "days"]){
  if (lift === "days" && g.goal === "everyday" && days.length < 4) continue;
  const p = {...body, weekly: 20, longest: 7, hours: g.hours === null ? null : 6, prDist: "none", swimLevel: "ok", ...g, start: MON, days: days.slice(), longDay: 4, liftExp: "Some", lifts: lift === "none" ? 0 : 2, ...(lift === "none" ? {noLift: true} : {})};
  if (lift === "days"){ p.liftDays = [0, 4]; if (g.goal === "everyday"){ p.ownWeek = 1; p.cardioDays = days.filter(d => d !== 0); } else if (HP.isRun3(p)) p.ownWeek = 1; }
  longPick(p, to); plans++; const id = name + ", " + days.length + " days, lifts " + lift + ", " + DF[to];
  if (p.days.length !== days.length || !p.days.includes(to) || p.longDay !== to || (p.liftDays || []).length !== (lift === "days" ? 2 : 0)){ wrong.push(id + ": days " + p.days + " long " + p.longDay); continue; }
  let pl; try { pl = HP.buildPlan(p, T); } catch(e){ wrong.push(id + ": " + e.message); continue; }
  const wks = pl.weeks.filter((w, i) => i >= 1 && !/Taper|Race/.test(w.phase)), off = wks.filter(w => { const c = w.days.map(d => d.sessions.filter(s => s.type !== "lift" && s.type !== "race")), L = c.map(ss => ss.some(s => s.type === "long" || s.long) ? 1 : 0);
    if (w.days[to].sessions.some(s => s.type === "race")) return false;
    if (/^(bike|tri|swim)/.test(g.goal) || g.goal === "everyday"){ const big = Math.max(...c.flat().map(size)); return !c[to].some(s => s.long || size(s) >= big - 1); }
    return !L[to]; });
  if (off.length) wrong.push(id + ": " + off.length + " of " + wks.length + " weeks have it on another day, first " + off[0].start + " " + off[0].days.map(d => d.sessions.map(s => s.title).join("+")).join(" / ")); }
t(m0 && !wrong.length, plans + " plans, every goal and sport: the long session is on the Saturday or Sunday picked, with the same number of training days", wrong.length + " wrong\n     " + wrong.slice(0, 12).join("\n     "));

const SHOTS = process.env.SHOTS; if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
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
  await p.goto("http://localhost:8398/#plan"); await p.waitForSelector("#tabbar:not([hidden])", {timeout: 20000}); await p.waitForTimeout(500);
  if (o.fs) await p.addStyleTag({content: "html{font-size:" + o.fs * 100 + "%!important}"});
  s.tap = async (sel, ms = 420) => { await p.click(sel); await p.waitForTimeout(ms); };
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


const base = {...body, lifts: 2, liftExp: "Some", prDist: "none", weekly: 20, longest: 7, hours: 5, swimLevel: "ok", days: [0, 1, 3, 4], longDay: 4};
const PAGE = {half: {...base, goal: "half", ...RACE}, hyrox: {...base, goal: "hyrox", ...RACE}, "70.3": {...base, goal: "tri_half", ...RACE}, bike: {...base, goal: "bike", bikeEvent: "62", ...RACE}, swim: {...base, goal: "swim", swimEvent: "5000", ...RACE},
  "lose weight": {...base, ...FIT, bodyGoal: "lose", cardio: "walk"}, "lose weight, own week": {...base, ...FIT, bodyGoal: "lose", cardio: "walk", ownWeek: 1, cardioDays: [1, 4], liftDays: [0, 3]}, "own week, lifts Saturday": {...base, ...FIT, bodyGoal: "gain", cardio: "bike", ownWeek: 1, days: [0, 1, 4, 5], cardioDays: [1, 4], liftDays: [0, 5]}};
for (const [name, prof] of Object.entries(PAGE)) await guard(name, async () => {
  const s = await open(prof); await s.next(); await s.tap('[data-act="gp-long"]');
  const list = await s.p.$$eval('.back:not(.out) [data-act="gp-pick"]', es => es.map(e => +e.dataset.v)); t(list.includes(5) && list.includes(6), name + ": Saturday and Sunday are in the list", list);
  if (SHOTS && name === "lose weight, own week") await s.p.screenshot({path: SHOTS + "/list.png"});
  await s.pick("5"); const said = await s.p.innerText(".toast").catch(() => ""); if (SHOTS && name === "lose weight, own week") await s.p.screenshot({path: SHOTS + "/moved.png"});
  t(/Friday/.test(said) && /Saturday/.test(said) && /still train 4 days/.test(said), name + ": it says the day moved over", said);
  t(/Saturday/.test(await s.p.innerText('[data-act="gp-long"]')), name + ": the row shows Saturday"); const run = await s.on("run"), lift = await s.on("lift");
  const x = await s.save(); t(x && x.longDay === 5 && x.days.length === 4 && x.days.includes(5), name + ": saved, still 4 training days", x && {days: x.days, long: x.longDay, run, lift});
  if (name === "own week, lifts Saturday") t(x && x.liftDays.join() === "0,4" && x.cardioDays.join() === "1,5", name + ": the Saturday lift moved to Friday", x && {l: x.liftDays, c: x.cardioDays}); await s.ctx.close(); });
await guard("back again", async () => { const s = await open(PAGE["lose weight, own week"]); await s.next(); for (const d of ["5", "6", "4"]){ await s.tap('[data-act="gp-long"]'); await s.pick(d); }
  const x = await s.save(); t(x && x.days.join() === "0,1,3,4" && x.cardioDays.join() === "1,4" && x.liftDays.join() === "0,3" && x.longDay === 4, "Saturday, then Sunday, then Friday again: the week is as it was", x && {d: x.days, c: x.cardioDays, l: x.liftDays}); await s.ctx.close(); });
await guard("short day", async () => { const s = await open({...PAGE.half, days: [0, 1, 3, 4, 5], shortDays: [{d: 5, mi: 3}]}); await s.next(); await s.tap('[data-act="gp-long"]'); await s.pick("5");
  const x = await s.save(); t(x && x.longDay === 5 && !x.shortDays && x.days.join() === "0,1,3,4,5", "a short Saturday picked for the long run is no longer short", x && {d: x.days, s: x.shortDays}); await s.ctx.close(); });
await guard("lifting only", async () => { const s = await open({...base, ...FIT, bodyGoal: "gain", cardio: "walk", ownWeek: 1, lifts: 4, liftDays: [0, 1, 3, 4]}); await s.next();
  t(!(await s.p.$('[data-act="gp-long"]')) && /Add a cardio day/.test(await s.text()), "lifting only: no row that does nothing, and it says how to get a longer session"); await s.ctx.close(); });

// sign-up, "A bit about you"
for (const [name, picks, goal, label] of [["strength", ["strength"], "fit-gain", "Longer session day"], ["lose weight", ["lose"], null, "Longer session day"], ["run", ["run"], "half", "Long run day"], ["bike", ["bike"], "bike:62", "Long ride day"], ["swim", ["swim"], "swim:5000", "Longest session day"], ["triathlon", ["tri"], "tri_half", "Longest session day"], ["hyrox", ["hyrox"], null, "Long run day"], ["own sport", ["other"], null, "Longer session day"]]) await guard("sign-up, " + name, async () => {
  const ctx = await b.newContext({viewport: {width: name === "run" ? 320 : 393, height: 852}, isMobile: true, hasTouch: true}), p = await ctx.newPage(); p.on("pageerror", e => t(false, "page error", e.message));
  await p.route(/fonts\.|tile\.|open-meteo/, r => r.abort()); await p.route(/workers\.dev|api\.milesetapp/, r => r.fulfill({json: {ok: true}}));
  await ctx.addInitScript(() => { localStorage.setItem("hp-intro-seen", "1"); sessionStorage.setItem("hp-intro-seen", "1"); });
  await p.goto("http://localhost:8398/?go=plan"); await p.waitForTimeout(1500); if (!(await p.$('[data-act="gpick"][data-k="pick"]'))) await p.click('[data-act="d1"]'); await p.waitForTimeout(500);
  const have = await p.$$eval('[data-act="gpick"][data-k="pick"]', es => es.map(e => e.dataset.v)); for (const x of picks){ if (!have.includes(x)) throw Error("picks are " + have); await p.click('[data-act="gpick"][data-k="pick"][data-v="' + x + '"]'); }
  if (picks[0] === "other") await p.fill("#g-other", "Tennis");
  for (let i = 0; i < 6 && !(await p.$('[data-act="gopen"][data-v="days"]')); i++){ if (goal && await p.$('[data-act="gpick"][data-k="goal"][data-v="' + goal + '"]')) await p.click('[data-act="gpick"][data-k="goal"][data-v="' + goal + '"]'); await p.click('.obg:not(.ob-still) [data-act="gnext"]'); await p.waitForTimeout(700); }
  await p.click('[data-act="gopen"][data-v="days"]'); for (const d of [1, 6]) await p.click('[data-act="gpick"][data-k="days"][data-v="' + d + '"]');   // Mon Tue Wed Fri, no weekend
  const row = p.locator('[data-act="gopen"][data-v="long"]'); t(await row.count() === 1 && (await row.innerText()).includes(label), "sign-up, " + name + ": asks " + label, await p.innerText(".ob-about"));
  await row.click(); const opts = await p.$$eval('[data-act="gpick"][data-k="longDay"]', es => es.map(e => +e.dataset.v)); t(opts.includes(5) && opts.includes(6), "sign-up, " + name + ": Saturday and Sunday are offered", opts);
  await p.click('[data-act="gpick"][data-k="longDay"][data-v="6"]'); await p.waitForTimeout(300); const all = await p.innerText(".ob-about");
  t(/Mon, Tue, Wed, Sun/.test(all) && /Friday/.test(all) && /still train 4 days/.test(all), "sign-up, " + name + ": Sunday takes over Friday, still 4 days, and it says so", all);
  t(!(await p.evaluate(() => [...document.querySelectorAll(".ob-about *")].some(e => { const q = e.getBoundingClientRect(); return q.width && (q.right > innerWidth + .6 || q.left < -.6); }))), "sign-up, " + name + ": nothing runs off the screen");
  if (SHOTS) await p.screenshot({path: SHOTS + "/signup-" + name.replace(/ /g, "-") + ".png"}); await ctx.close(); });
await b.close(); srv.close(); console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
