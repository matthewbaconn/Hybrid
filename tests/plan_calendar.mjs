// One calendar on Plan (Dec 21, Build 11; Matthew: "this screen repeats the calendar"): the week row opens into the month in place.
//   1 closed: the week row only, no month anywhere on the page
//   2 the calendar button opens it: one month, no week row, header arrows step months, picker, colour key, the Calendar screen's row
//   3 tap a day: its sheet, and the page follows to that day's week; the button closes it back to the week row
//   4 pull the row down opens it, push the handle up closes it, a short pull springs back; pull to refresh stays out of the way
//   5 swipe steps months; tapping the Plan tab again closes it; press and hold a month day has the day's menu
//   6 the headline on the first screen: "Start anywhere. Train for anything.", one sentence a line, on every phone size and on the web
//   7 layout open: 320, 393, 430 wide, text 1x and 1.75x, dark and light: nothing off screen
// Run: node tests/plan_calendar.mjs   (SHOTS=<dir> for pictures; ROOT=<folder> to serve another copy)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import {fileURLToPath} from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), root = process.env.ROOT || path.resolve(here, "..");
const SHOTS = process.env.SHOTS || "";
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  const f = path.join(root, p); if (!f.startsWith(root)){ r.writeHead(404); r.end(); return; }
  fs.readFile(f, (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const ORIGIN = "http://127.0.0.1:" + srv.address().port;
const FONT_CSS = fs.readFileSync(path.join(root, "ios", "fonts", "fonts.css"), "utf8").replace(/url\(fonts\//g, "url(" + ORIGIN + "/ios/fonts/");

const NOW = "2026-12-10T14:00:00Z", today = "2026-12-10";
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const USER = {id: "u1", name: "Alex Runner", email: "fit@example.com", terms_at: "2026-11-01T10:00:00Z", created: add(today, -20)};
const HALF = {name: "Alex", goal: "half", raceDate: add(today, 84), goalSec: 6300, weekly: 28, longest: 9, prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6,
  lifts: 2, liftDays: [1, 4], liftExp: "Some", ownWeek: 1, weight: 168, heightIn: 69, age: 31, sex: "f", start: add(today, -17), built: add(today, -17), pv: 3, peak: 40};
const run = (id, date, mi) => ({id, source: "garmin", date, type: "run", name: "Run", mi, minutes: Math.round(mi * 9), avg_hr: 145});
// this week: Mon Dec 7 and Tue Dec 8 run; last week (Nov 30 to Dec 6): 30.1 mi done
const LAST = [run("l1", "2026-11-30", 6), run("l2", "2026-12-01", 6.1), run("l3", "2026-12-03", 5), run("l4", "2026-12-05", 4.5), run("l5", "2026-12-06", 8.5)];
const THIS = [run("t1", "2026-12-07", 6), run("t2", "2026-12-08", 6)];
const me = (o = {}) => ({user: USER, profile: o.profile || HALF, activities: o.acts || LAST.concat(THIS), done: o.done || ["2026-12-08-1"], features: {}, strava: {available: true, connected: false},
  garmin: {available: true, connected: false}, push: {key: "x", devices: 0}, settings: {tz: "America/New_York", run_time: "07:00", units_pref: o.metric ? "metric" : "imperial"}});

let fails = 0; const t = (ok, name, info) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || info == null ? "" : " :: " + String(info).slice(0, 400))); if (!ok) fails++; };
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
async function open(o = {}){
  const ctx = await b.newContext({viewport: {width: o.w || 393, height: o.h || 852}, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1, timezoneId: "America/New_York", locale: "en-US"});
  await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.addInitScript(([th, sc, o_web]) => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now()));
    localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-theme", th);
    if (!o_web) window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {}};
    if (sc !== 1) addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = (16 * sc) + "px"; }); }, [o.theme || "dark", o.scale || 1, !!o.web]);
  const p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis\.com/, r => r.fulfill({contentType: "text/css", body: FONT_CSS}));
  await p.route(/fonts\.gstatic|tile\.openstreetmap|open-meteo|posthog|connect\.facebook\.net|googletagmanager/, r => r.abort());
  const body = me(o);
  await p.route(/workers\.dev|api\.milesetapp\.com|api\.hybrdrunning\.com/, r => { const u = new URL(r.request().url()); if (u.pathname === "/api/me") return r.fulfill({json: body}); return r.fulfill({json: {ok: true}}); });
  await p.goto(ORIGIN + "/"); await p.waitForTimeout(1300);
  await p.evaluate(() => { document.querySelectorAll(".back").forEach(x => x.remove()); document.querySelector('.tabbar [data-tab="plan"]').click(); });
  await p.waitForTimeout(700);
  return {ctx, p, errs};
}
const txt = (p, s) => p.evaluate(s => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, " ").trim() : null; }, s);
const shot = async (p, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, {recursive: true}); await p.screenshot({path: path.join(SHOTS, name + ".png"), fullPage: !!process.env.FULL}); };
const seen = p => p.evaluate(() => { const v = s => [...document.querySelectorAll(s)].filter(e => !e.closest(".pane.off") && e.getBoundingClientRect().height > 1).length; return {week: v(".pv6-cw .strip-vp"), month: v(".cal-vp"), exp: document.querySelector(".weekhead-card .calbtn").getAttribute("aria-expanded"), arrows: v(".weekhead-card .arrow"), title: (document.querySelector(".pv6-mo .cal-t span") || {}).textContent || null}; });
const drag = async (p, ctx, sel, dx, dy, ms = 16) => { const cdp = await ctx.newCDPSession(p), r = await p.$eval(sel, e => { const q = e.getBoundingClientRect(); return {x: q.left + q.width / 2, y: q.top + q.height / 2}; });
  const pt = k => [{x: r.x + dx * k, y: r.y + dy * k, id: 1}]; await cdp.send("Input.dispatchTouchEvent", {type: "touchStart", touchPoints: pt(0)});
  for (let i = 1; i <= 10; i++){ await cdp.send("Input.dispatchTouchEvent", {type: "touchMove", touchPoints: pt(i / 10)}); await p.waitForTimeout(ms); }
  return async () => { await cdp.send("Input.dispatchTouchEvent", {type: "touchEnd", touchPoints: []}); await p.waitForTimeout(600); }; };
const toggle = async p => { await p.click('.weekhead-card [data-act="pcal"].calbtn'); await p.waitForTimeout(600); };
if (process.env.BEFORE){ for (const theme of ["dark", "light"]){ const {ctx, p} = await open({theme}); await shot(p, "plan-" + theme); await ctx.close(); } await b.close(); srv.close(); process.exit(0); }

{ const {ctx, p, errs} = await open(); let s = await seen(p);
  t(s.week === 1 && s.month === 0 && s.exp === "false", "closed: the week row and no month on the page", JSON.stringify(s));
  await shot(p, "closed-dark");
  await toggle(p); s = await seen(p);
  t(s.month === 1 && s.week === 0 && s.exp === "true" && s.title === "December 2026", "the calendar button opens the month in place of the week row", JSON.stringify(s));
  t(s.arrows === 2, "one pair of arrows", s.arrows);
  const m = await txt(p, ".pv6-mo");
  const mk = await p.$$eval(".pv6-mo .cal-m.at .mk", e => new Set(e.map(x => (/c-(easy|long|strength)/.exec(x.className) || [])[1]).filter(Boolean)).size);   // the iPhone app shows a picture for each kind instead of its word (Jan 2, 2027)
  t((mk === 3 || (/Easy/.test(m) && /Long/.test(m) && /Lift/.test(m))) && /What the (colors|marks) mean/.test(m) && /Time off, races and busy days/.test(m), "marks, colour key and the way to time off, races and busy days", m);
  await shot(p, "open-dark");
  await p.click('.pv6-mo [data-act="wkkey"]'); await p.waitForTimeout(300); t(/Planned/.test(await txt(p, ".pv6-mo .wkkey-p") || ""), "the colour key opens"); await shot(p, "key-dark"); await p.click('.pv6-mo [data-act="wkkey"]');
  await p.click('.pv6-btns [aria-label="Next month"]'); await p.waitForTimeout(700); t((await seen(p)).title === "January 2027", "next arrow: January 2027", (await seen(p)).title);
  await p.click(".pv6-mo .cal-t"); await p.waitForTimeout(300); t(!!(await p.$(".pv6-mo .cal-mo")) && await p.$eval('.pv6-btns [aria-label="Next month"]', e => e.disabled), "the month name opens the month and year picker"); await shot(p, "picker-dark");
  await p.click('.pv6-mo [data-act="calyr"][data-dir="-1"]'); await p.waitForTimeout(200); await p.click('.pv6-mo [data-act="calpm"][aria-label="December 2026"]'); await p.waitForTimeout(400); t((await seen(p)).title === "December 2026", "pick December 2026", (await seen(p)).title);
  await p.click('.pv6-mo [data-date="2026-12-19"]'); await p.waitForTimeout(500);
  t(/Saturday, Dec 19/.test(await txt(p, ".back:not(.out) .sheet.pds") || "") && /^Week 4/.test(await txt(p, ".pv6-sub")), "tap a day in another week: its sheet, and the page shows that week", await txt(p, ".pv6-sub"));
  await p.click('.sheet.pds [data-act="close"]'); await p.waitForTimeout(400);
  t((await seen(p)).month === 1, "the month stays open after the sheet");
  await p.dispatchEvent('.pv6-mo [data-date="2026-12-19"]', "contextmenu"); await p.waitForTimeout(300); t(/Take time off/.test(await txt(p, "#lpm .lp-menu") || ""), "press and hold a month day: its menu", await txt(p, "#lpm .lp-menu"));
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  await toggle(p); s = await seen(p); t(s.week === 1 && s.month === 0, "the button closes it to the week row", JSON.stringify(s));
  t(/^Week 4/.test(await txt(p, ".pv6-sub")), "on the week that was picked");
  await toggle(p); await p.click('.pv6-mo [data-act="calopen"]'); await p.waitForTimeout(800); t(await txt(p, ".pane:not(.off) .scrbar h1, .scrbar h1") === "Calendar", "the row opens the Calendar screen");
  t(!errs.length, "no page errors", errs.join(" | ")); await ctx.close(); }

for (const web of [false, true]){ const {ctx, p, errs} = await open({web}), k = web ? "web: " : "app: ";
  await p.evaluate(() => window.scrollTo(0, 0));
  let up = await drag(p, ctx, ".pv6-cw .pv6-sd.now", 4, 200);
  const mid = await p.evaluate(() => ({h: document.querySelector(".pv6-cw").offsetHeight, ptr: getComputedStyle(document.getElementById("ptr")).opacity, y: scrollY})); if (!web) await shot(p, "pull-dark");
  t(mid.h > 150 && mid.h < 330 && +mid.ptr === 0 && mid.y === 0, k + "the month follows the finger, no refresh and no scroll", JSON.stringify(mid));
  await up(); let s = await seen(p); t(s.month === 1 && s.week === 0 && s.exp === "true", k + "let go: open", JSON.stringify(s));
  up = await drag(p, ctx, ".pv6-mo .cal-vp", -220, 0); await up(); t((await seen(p)).title === "January 2027", k + "swipe steps the month", (await seen(p)).title);
  up = await drag(p, ctx, ".pv6-grab", 0, -260); await up(); s = await seen(p); t(s.week === 1 && s.month === 0, k + "push the handle up: the week row", JSON.stringify(s));
  await p.evaluate(() => window.scrollTo(0, 0));
  up = await drag(p, ctx, ".pv6-cw .pv6-sd.now", 0, 40, 60); await up(); s = await seen(p); t(s.week === 1 && s.month === 0, k + "a short pull springs back", JSON.stringify(s));
  up = await drag(p, ctx, ".pv6-cw .pv6-sd.now", -220, 0); await up(); t(/^Week 4/.test(await txt(p, ".pv6-sub")), k + "sideways still changes the week", await txt(p, ".pv6-sub"));
  await toggle(p); await p.click('#tabbar [data-tab="plan"]'); await p.waitForTimeout(500); s = await seen(p); t(s.week === 1 && s.month === 0, k + "tapping Plan again closes it", JSON.stringify(s));
  t(!errs.length, k + "no page errors", errs.join(" | ")); await ctx.close(); }

for (const theme of ["dark", "light"]) for (const w of [320, 393, 430]) for (const scale of [1, 1.75]){
  const {ctx, p, errs} = await open({w, h: w === 320 ? 568 : 852, theme, scale}); if (w === 393 && scale === 1 && theme === "light") await shot(p, "closed-light");
  await toggle(p); await p.evaluate(() => window.scrollTo(0, 0)); await shot(p, "open-" + theme + "-" + w + "-" + scale);
  const bad = await p.evaluate(() => { const W = innerWidth, o = []; if (document.documentElement.scrollWidth > W) o.push("page scrolls sideways");
    document.querySelectorAll(".weekhead-card :is(button,h2,span,.pv6-grab)").forEach(e => { if (e.closest(".cal-m:not(.at)")) return; const r = e.getBoundingClientRect(); if (r.width && (r.left < -1 || r.right > W + 1)) o.push(e.className + " off screen"); });
    const cs = document.querySelector(".pv6-mo .cal-m.at"), vp = document.querySelector(".cal-vp"); if (cs.offsetHeight > vp.offsetHeight + 1) o.push("last week cut off"); return [...new Set(o)]; });
  // the month title is never cut short, for the longest month name, here and on the Calendar screen
  const cut = () => p.evaluate(() => [...document.querySelectorAll(".cal-t span")].filter(e => !e.closest(".pane.off")).map(e => { e.textContent = "September 2026"; return e.scrollWidth > e.clientWidth + 1 ? "title cut: " + e.scrollWidth + " in " + e.clientWidth : ""; }).filter(Boolean));
  bad.push(...(await cut())); await p.click('.pv6-mo [data-act="calopen"]'); await p.waitForTimeout(700); bad.push(...(await cut()).map(x => "Calendar screen " + x));
  t(!bad.length && !errs.length, "open, " + theme + " " + w + " at " + scale + "x", bad.concat(errs).join(" | ")); await ctx.close(); }

for (const theme of ["dark", "light"]) for (const [w, h, web, scale] of [[320, 568, 0, 1], [375, 667, 0, 1], [393, 852, 0, 1], [430, 932, 0, 1], [393, 852, 0, 1.75], [320, 568, 0, 1.75], [393, 760, 1, 1], [1280, 800, 1, 1]]){
  const ctx = await b.newContext({viewport: {width: w, height: h}, isMobile: w < 800, hasTouch: w < 800, deviceScaleFactor: SHOTS ? 2 : 1}), p = await ctx.newPage();
  await ctx.addInitScript(([th, web, sc]) => { Object.defineProperty(Navigator.prototype, "webdriver", {get: () => false, configurable: true}); localStorage.setItem("hy-theme", th); sessionStorage.setItem("hp-intro-seen", "1");
    if (!web) window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {}}; if (sc !== 1) addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = 16 * sc + "px"; }); }, [theme, web, scale]);
  await p.route(/fonts\.googleapis\.com/, r => r.fulfill({contentType: "text/css", body: FONT_CSS})); await p.route(/fonts\.gstatic|facebook|posthog|googletagmanager|accounts\.google|appleid/, r => r.abort());
  await p.route(/workers\.dev|api\.milesetapp\.com/, r => r.fulfill({json: {left: 48, max: 100}}));
  await p.goto(ORIGIN + "/"); await p.waitForSelector(".welcome h1"); await p.waitForTimeout(2200);
  const m = await p.evaluate(() => { const h = document.querySelector(".welcome h1"), s = [...h.querySelectorAll("span")].map(e => { const g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect(); return {l: r.left, r: r.right, n: g.getClientRects().length, c: (r.left + r.right) / 2}; });
    const go = document.querySelector(".welcome .btn.go").getBoundingClientRect(); return {t: h.innerText.replace(/\s+/g, " ").trim(), lead: document.querySelector(".welcome .lead").innerText.replace(/\s+/g, " ").trim(), s, W: innerWidth, sw: document.documentElement.scrollWidth, bg: getComputedStyle(document.documentElement).backgroundColor === getComputedStyle(document.body).backgroundColor, go: go.bottom, H: innerHeight}; });
  t(m.t === "Start anywhere. Train for anything." && m.lead === "Training, food, recovery and your people, together." && m.bg &&   /* no black band under a short page in light mode */ m.s.every(x => x.n === 1 && x.l >= 8 && x.r <= m.W - 8 && Math.abs(x.c - m.W / 2) < 2) && m.sw <= m.W && (scale > 1 || m.go <= m.H), "welcome headline, " + theme + " " + w + "x" + h + (web ? " web" : " app") + " " + scale + "x", JSON.stringify(m));
  await shot(p, "welcome-" + theme + "-" + w + (web ? "-web" : "") + (scale > 1 ? "-big" : "")); await ctx.close(); }

await b.close(); srv.close(); console.log(fails ? fails + " failed" : "all good"); process.exit(fails ? 1 : 0);
