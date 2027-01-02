// Looking back in the app (Dec 31, 2026): Pro goes 120 days back in Food, the nights list and Activities, Free 30. The day arrow stopped at 30
// for everyone and the workout list at 40 for good. Made-up members, no live API.
//   node tests/history_app.mjs           SHOTS=<folder> saves the pictures
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(process.env.ROOT || path.join(path.dirname(new URL(import.meta.url).pathname), ".."));
const SHOTS = process.env.SHOTS || ""; if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
let bad = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) bad++; };
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  const j = path.join(root, "jan1", p), f = fs.existsSync(j) ? j : path.join(root, p);   // the live app is in /jan1/ until Hybrid #877 puts it in its normal place
  if (!f.startsWith(root)){ r.writeHead(404); r.end(); return; }
  fs.readFile(f, (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const ORIGIN = "http://127.0.0.1:" + srv.address().port;
const FONT_CSS = fs.readFileSync(path.join(root, "ios", "fonts", "fonts.css"), "utf8").replace(/url\(fonts\//g, "url(" + ORIGIN + "/ios/fonts/");

let CLEAN = false;
const NOW = "2027-01-06T14:00:00Z", today = "2027-01-06";
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const OFF = {auto_adjust: false, dynamic_fuel: true, fuel_extras: false, watch_workouts: false, meal_prep: false, race_search: false, max_devices: 1, history_days: 30, coach_week: {used: 0, limit: 3, remaining: 3, unlimited: false}};
const WHO = {
  free: {entitlement: {tier: "free", active: false, paid: false, source: null, trial: false, paywall: true}, limits: {limited: true, paywall_enabled: true, ...OFF}},
  before: {entitlement: {tier: "free", active: false, paid: false, source: null, trial: false, paywall: false}},   // charging not on yet
  founding: {entitlement: {tier: "founding", active: true, paid: false, source: "founding", founding_no: 12, trial: false, paywall: true}, founding: 12},
  pro: {entitlement: {tier: "pro", active: true, paid: true, source: "apple", trial: false, paywall: true}}};
WHO.few = WHO.pro;
const ME = who => ({
  user: {id: "u1", name: "Alex Runner", email: "fit@example.com", terms_at: "2026-11-01T10:00:00Z", created: add(today, -20)},
  profile: {name: "Alex", goal: "half", raceDate: add(today, 84), goalSec: 6300, weekly: 28, longest: 9, prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6,
    lifts: 2, liftDays: [1, 4], liftExp: "Some", ownWeek: 1, weight: 168, heightIn: 69, age: 31, sex: "f", start: add(today, -17), built: add(today, -17), pv: 3, peak: 40},
  activities: Array.from({length: who === "few" ? 12 : 100}, (_, n) => ({id: "a" + n, date: add(today, -n), type: "run", name: "Run " + n, mi: 5, minutes: 45, source: "garmin"})),
  food: [0, 25, 80].filter(n => who !== "free" || n < 30).map(n => ({id: "f" + n, date: add(today, -n), meal: "Lunch", name: "Lunch from " + n + " days ago", cal: 700, protein: 40, carbs: 80, fat: 20})),
  health: Array.from({length: who === "free" ? 30 : 121}, (_, n) => ({date: add(today, -n), sleep_h: 7.2, rhr: 52, hrv: 55, sleep_score: 80, source: "garmin"})),
  done: [], features: {depth: true, clean: CLEAN}, strava: {available: true, connected: false}, garmin: {available: true, connected: true, workouts: 0},
  checkins: [{date: today, sleep_h: 7.6, sleep_q: 4, soreness: 2, energy: 4, stress: 2}], settings: {tz: "America/New_York", run_time: "07:00"}, ...WHO[who]});
const b = await chromium.launch();
async function open(who, {theme = "dark", w = 393, h = 852, out = false, pay = true, scale = SHOTS ? 2 : 1, lose = false} = {}){
  const ctx = await b.newContext({viewport: {width: w, height: h}, isMobile: true, hasTouch: true, deviceScaleFactor: scale, colorScheme: theme, timezoneId: "America/New_York", locale: "en-US", serviceWorkers: "block"});
  await ctx.clock.install({time: new Date(NOW)});
  await ctx.addInitScript(({theme, out}) => { if (!out) localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-theme", theme); localStorage.setItem("hy-new", "9999");
    localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-actpop", '["a0","a1","a2"]');
    if (out){ localStorage.setItem("hp-intro-seen", "1"); sessionStorage.setItem("hp-intro-seen", "1"); } }, {theme, out});
  const st = {prof: null};
  await ctx.route("**/*", r => { const u = new URL(r.request().url()), m = r.request().method(); if (u.origin === ORIGIN) return r.continue();
    if (u.hostname === "fonts.googleapis.com") return r.fulfill({contentType: "text/css", body: FONT_CSS});
    if (!u.hostname.endsWith("workers.dev") && !u.hostname.startsWith("api.")) return r.abort();
    if (u.pathname === "/api/founding") return r.fulfill({json: {left: 0, max: 100, members: 120, ends: "2027-01-01", paywall: pay}});
    if (u.pathname === "/api/signup") return r.fulfill({json: {token: "t", user: {id: "u1", name: "Casey", email: "casey@example.com", terms_at: "2027-01-06"}}});
    if (u.pathname === "/api/profile" && m === "PUT"){ st.prof = JSON.parse(r.request().postData() || "{}").profile; return r.fulfill({json: {ok: true}}); }
    if (u.pathname === "/api/me") return r.fulfill({json: out ? {...ME(who), profile: st.prof, activities: [], checkins: [], garmin: {available: true, connected: false}} : lose ? {...ME(who), profile: {...ME(who).profile, goalWeight: 150}} : ME(who)});
    return r.fulfill({json: {ok: true, items: [], list: []}}); });
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message)); p.on("dialog", d => d.dismiss());
  await p.goto(ORIGIN + "/"); await p.waitForSelector(out ? ".welcome h1" : "#tabbar:not([hidden])"); await p.evaluate(() => document.fonts.ready); await p.waitForFunction(() => !document.querySelector("#splash:not(.out)"), null, {timeout: 8000}).catch(() => {}); await p.waitForTimeout(SHOTS ? 1200 : 400);
  return p;
}
// the app keeps its functions private, so go places the way a tap does
const tap = async (p, d) => { await p.evaluate(d => { document.querySelectorAll(".back").forEach(x => x.remove()); const e = document.createElement("button"); Object.assign(e.dataset, d); e.hidden = true; document.body.append(e); e.click(); e.remove(); }, d); await p.waitForTimeout(700); };
const inp = '#fday-d', back = '[data-act="fday"][data-dir="-1"]', live = (p, s) => p.locator(s + ":visible").first();
const pick = (p, d) => p.evaluate(d => { const i = [...document.querySelectorAll("#fday-d")].find(e => e.offsetParent); i.value = d; i.dispatchEvent(new Event("change", {bubbles: true})); }, d).then(() => p.waitForTimeout(400));
const shot = async (p, n) => { if (SHOTS) await p.screenshot({path: path.join(SHOTS, n + ".png")}); };
const rows = p => p.evaluate(() => new Set([...document.querySelectorAll("[data-id]")].filter(e => e.offsetParent && /^a\d+$/.test(e.dataset.id)).map(e => e.dataset.id)).size);
for (const [who, far] of [["free", 30], ["pro", 120]]){
  const p = await open(who); await tap(p, {act: "go", scr: "fuel"});
  ok(await live(p, inp).getAttribute("min") === add(today, -far) && await live(p, inp).getAttribute("max") === today, who + ": the day picker goes back " + far + " days");
  await pick(p, add(today, -25)); ok((await live(p, ".fl").innerText()).includes("25 days ago"), who + ": 25 days ago shows what was eaten"); await live(p, ".fdate").scrollIntoViewIfNeeded();
  await pick(p, add(today, -far)); ok(await live(p, back).isDisabled(), who + ": the arrow stops at " + far); await pick(p, add(today, -far + 1)); ok(!(await live(p, back).isDisabled()), who + ": and not a day sooner");
  await live(p, back).click(); await p.waitForTimeout(300); ok(await live(p, inp).inputValue() === add(today, -far), who + ": the arrow still goes one day back");
  await pick(p, add(today, -far - 1)); ok(await live(p, inp).evaluate(e => true) && await p.evaluate(() => [...document.querySelectorAll("#fday-d")].find(e => e.offsetParent).getAttribute("value")) === add(today, -far), who + ": a typed day past the limit changes nothing");
  if (who === "pro"){ await pick(p, add(today, -80)); ok((await live(p, ".fl").innerText()).includes("80 days ago"), "pro: 80 days ago shows what was eaten"); await live(p, ".fdate").scrollIntoViewIfNeeded(); await shot(p, "food-80-days"); }
  await tap(p, {act: "go", scr: "t-sleep"}); await tap(p, {act: "qsopen", k: "nights"}); const t = await p.locator(".back .sheet").last().innerText(), n = +(t.match(/(\d+) nights/) || [])[1];
  ok(n === (who === "free" ? 30 : 121), who + ": every night lists " + n); ok(p.errs.length === 0, who + ": no page errors " + p.errs.join()); await p.context().close();
}
for (CLEAN of [false, true]){
  const p = await open("pro"), k = CLEAN ? "new look" : "today's look"; await tap(p, {act: "gotab", tab: "activities"}); const a = await rows(p), more = p.locator('[data-act="actmore"]:visible');
  ok(a === 40 && await more.count() === 1, k + ": 40 workouts, then Show older (" + a + ")"); await more.scrollIntoViewIfNeeded(); await shot(p, "older-" + (CLEAN ? "new" : "now"));
  await more.click(); await p.waitForTimeout(400); const c = await rows(p); await more.click(); await p.waitForTimeout(400); const d = await rows(p);
  ok(c === 80 && d === 100 && await more.count() === 0, k + ": 80, then all 100, then the button is gone (" + c + ", " + d + ")"); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), k + ": fits"); await p.context().close();
}
{ const p = await open("few"); await tap(p, {act: "gotab", tab: "activities"}); ok(await p.locator('[data-act="actmore"]').count() === 0, "12 workouts: no button"); }
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "ALL PASS history_app"); process.exit(bad ? 1 : 0);
