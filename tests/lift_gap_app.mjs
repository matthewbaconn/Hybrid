// Strength two days in a row, in the app (Dec 30, 2026; `liftgap`, held). HP.liftGap's own rules: tests/lift_gap.mjs
// A fake member on Wednesday Dec 30, 2026: Monday's strength was moved to today and is done, the next one is tomorrow.
//   1 Today and Plan show one card offering Friday   2 Move opens the usual sheet with Friday picked; nothing is saved until they confirm
//   3 Keep it hides the card for good, the plan stays   4 nothing while held, or before today's is done   5 layout
// Run: node tests/lift_gap_app.mjs   (SHOTS=<dir> for pictures)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import {fileURLToPath} from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "..");
const SHOTS = process.env.SHOTS || "";
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  const f = path.join(root, p); if (!f.startsWith(root)){ r.writeHead(404); r.end(); return; }
  fs.readFile(f, (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const ORIGIN = "http://127.0.0.1:" + srv.address().port;
const FONT_CSS = fs.readFileSync(path.join(root, "ios", "fonts", "fonts.css"), "utf8").replace(/url\(fonts\//g, "url(" + ORIGIN + "/ios/fonts/");

const NOW = "2026-12-30T21:00:00Z", today = "2026-12-30";
const USER = {id: "u1", name: "Alex", email: "fit@example.com", terms_at: "2026-12-14T10:00:00Z", created: "2026-12-14T10:00:00Z"};
const PROF = {name: "Alex", goal: "everyday", raceDate: null, goalSec: null, weekly: 15, longest: 6, prDist: "none", prSec: null, lifts: 3, liftExp: "Some", days: [0, 3, 6], longDay: 6, bodyGoal: "gain",
  fitLevel: "some", cardio: "walk", weight: 170, heightIn: 70, age: 34, sex: "m", start: "2026-12-14", built: "2026-12-15", pv: 3, keepPv: 4, swaps: [["2026-12-28", "2026-12-30"]]};
const PAST = []; for (let d = 14; d <= 29; d++) for (let i = 0; i < 3; i++) PAST.push("2026-12-" + d + "-" + i);
const DONE = PAST.concat([today + "-0", today + "-1"]);
const me = (o = {}) => ({user: USER, profile: o.profile || PROF, activities: [], done: o.done || DONE, features: o.held ? {} : {liftgap: true}, strava: {available: true, connected: false},
  garmin: {available: true, connected: false}, push: {key: "x", devices: 0}, settings: {tz: "America/New_York", run_time: "07:00", units_pref: "imperial"}});

let fails = 0; const t = (ok, name, info) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || info == null ? "" : " :: " + String(info).slice(0, 400))); if (!ok) fails++; };
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
async function open(o = {}){
  const ctx = await b.newContext({viewport: {width: o.w || 393, height: o.h || 852}, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1, timezoneId: "America/New_York", locale: "en-US"});
  await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.addInitScript(([th, sc]) => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now()));
    localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-theme", th);
    window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {}};
    if (sc !== 1) addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = (16 * sc) + "px"; }); }, [o.theme || "dark", o.scale || 1]);
  const p = await ctx.newPage(), errs = [], puts = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis\.com/, r => r.fulfill({contentType: "text/css", body: FONT_CSS}));
  await p.route(/fonts\.gstatic|tile\.openstreetmap|open-meteo|posthog|connect\.facebook\.net|googletagmanager/, r => r.abort());
  const body = me(o);
  await p.route(/workers\.dev|api\.milesetapp\.com|api\.hybrdrunning\.com/, r => { const q = r.request(), u = new URL(q.url());
    if (u.pathname === "/api/me") return r.fulfill({json: body});
    if (q.method() === "PUT") puts.push({path: u.pathname, body: JSON.parse(q.postData() || "{}")});
    return r.fulfill({json: {ok: true}}); });
  await p.goto(ORIGIN + "/"); await p.waitForTimeout(1500);
  await p.evaluate(() => document.querySelectorAll(".back").forEach(x => x.remove()));
  return {ctx, p, errs, puts};
}
const tab = async (p, k) => { await p.evaluate(k => document.querySelector('.tabbar [data-tab="' + k + '"]').click(), k); await p.waitForTimeout(600); };
// the app keeps other tabs' panes in the page (hidden, .pane.off): read and tap only the open one
const vis = s => ".pane:not(.off) " + s;
const txt = (p, s) => p.evaluate(s => { const e = [...document.querySelectorAll(s)].find(x => !x.closest(".pane.off")); return e ? e.innerText.replace(/\s+/g, " ").trim() : null; }, s);
const has = (p, s) => p.evaluate(s => [...document.querySelectorAll(s)].some(x => !x.closest(".pane.off")), s);
const shot = async (p, name, sel) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, {recursive: true}); await p.evaluate(() => scrollTo(0, 0)); await p.screenshot({path: path.join(SHOTS, name + ".png"), fullPage: !sel}); };
const profPuts = puts => puts.filter(x => x.path === "/api/profile");

const G = ".gapc";
{ const {ctx, p, errs, puts} = await open();
  const c = await txt(p, G);
  t(/Strength two days in a row/.test(c || "") && /You did strength today, and tomorrow has your next one/.test(c || "") && /Friday is free/.test(c || "") && /Move to Friday/.test(c) && /Keep it tomorrow/.test(c), "1 Today: the card offers Friday", c);
  t(!profPuts(puts).length, "1 nothing is saved by itself");
  await shot(p, "today-dark");
  await tab(p, "plan"); t(await has(p, G), "1 Plan shows it too"); t(await p.evaluate(() => document.querySelectorAll(".pane:not(.off) .shiftc").length) === 1, "1 only one card"); await shot(p, "plan-dark");
  await p.click(vis('[data-act="gapmove"]')); await p.waitForTimeout(500);
  const on = await p.evaluate(() => { const s = document.querySelector(".back .sheet, .back"); return s ? s.innerText.replace(/\s+/g, " ") : ""; });
  t(/Fri/.test(on) && !profPuts(puts).length, "2 the Move sheet opens, nothing saved yet", on);
  if (SHOTS) await p.screenshot({path: path.join(SHOTS, "move-sheet-dark.png")});
  const go = await p.evaluate(() => { const x = [...document.querySelectorAll(".back button.primary, .back .btn.primary")].pop(); if (!x) return null; const s = x.innerText; x.click(); return s; }); await p.waitForTimeout(700);
  const pr = (profPuts(puts).pop() || {body: {profile: {}}}).body.profile;
  t(JSON.stringify(pr.swaps) === JSON.stringify([["2026-12-28", "2026-12-30"], ["2026-12-31", "2027-01-01"]]), "2 confirming moves only that workout to Friday", [go, pr.swaps]);
  t(!(await has(p, G)), "2 the card is gone after the move");
  t(!errs.length, "no page errors", errs.join(" | ")); await ctx.close(); }
{ const {ctx, p, errs, puts} = await open({theme: "light"}); await shot(p, "today-light"); await tab(p, "plan"); await shot(p, "plan-light");
  await p.click(vis('[data-act="gapok"]')); await p.waitForTimeout(400); await tab(p, "today");
  t(!(await has(p, G)) && !profPuts(puts).length, "3 Keep it: the card is gone, the plan is unchanged"); t(!errs.length, "no page errors", errs.join(" | ")); await ctx.close(); }
for (const [n, o] of [["the feature is held", {held: true}], ["today's strength isn't done", {done: PAST}], ["nothing was moved", {profile: {...PROF, swaps: []}}]]){
  const {ctx, p, errs} = await open(o); const a = await has(p, G); await tab(p, "plan"); t(!a && !(await has(p, G)) && !errs.length, "4 no card when " + n, errs.join(" | ")); await ctx.close(); }
for (const theme of ["dark", "light"]) for (const w of [320, 393]) for (const scale of [1, 1.75]){
  const {ctx, p, errs} = await open({w, h: w === 320 ? 568 : 852, theme, scale}); await tab(p, "plan");
  const r = await p.evaluate(() => { const c = document.querySelector(".pane:not(.off) .gapc"); if (!c) return {none: 1}; const cr = c.getBoundingClientRect(), bad = [];
    c.querySelectorAll("h3,p,button").forEach(e => { const x = e.getBoundingClientRect(); if (x.right > cr.right + 1 || x.left < cr.left - 1 || e.scrollWidth > e.clientWidth + 1) bad.push(e.textContent.slice(0, 30)); if (e.tagName === "BUTTON" && x.height < 43.5) bad.push("small " + e.textContent + x.height); });
    return {bad, side: document.documentElement.scrollWidth > innerWidth}; });
  t(!r.none && !r.bad.length && !r.side && !errs.length, "5 layout " + theme + " " + w + "px text " + scale + "x", JSON.stringify(r) + errs.join(" | ")); await ctx.close(); }
await b.close(); srv.close(); console.log(fails ? fails + " FAILED" : "ALL LIFT GAP APP CHECKS PASSED"); process.exit(fails ? 1 : 0);
