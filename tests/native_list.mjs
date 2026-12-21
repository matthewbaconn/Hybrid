// Build 11, the Mac's native-iOS list (items 4, 5, 6, 9, 10). A real finger (CDP touch events) on an iPhone-sized page:
//   6. food rows: no visible x; swipe left shows Delete; Delete takes the food out with Undo, and Undo puts it back; a long
//      swipe deletes; a vertical drag is not a swipe; a long press opens the iOS menu (Log again, Delete), Log again adds a
//      copy; activities, Plan's week strip and day cards have a long-press menu too, and the press doesn't open them
//   9. the tab bar's … opens a real menu (More, Settings, Help) and More goes to More
//   5. a sub-screen's bar says where Back goes, and turns solid with the small title once the large title scrolls under it
//   4. Add food: Cancel / Add food / Add; Meal is a segmented control; the choices sit at half height, typing at full
//  10. Body and goals: height is picked on a wheel and saved
// Test member only; a local copy of the app; every API call answered by a stand-in. Usage: node tests/native_list.mjs
import fs from "node:fs"; import path from "node:path"; import http from "node:http"; import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(ROOT, "package.json")); const {chromium} = require("playwright");
const TYPES = {".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".json": "application/json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ r.writeHead(404); return r.end(); }
  r.writeHead(200, {"Content-Type": TYPES[path.extname(f)] || "application/octet-stream"}); fs.createReadStream(f).pipe(r); });
const PORT = 8367; await new Promise(ok => srv.listen(PORT, ok));
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const profile = {name: "Casey", goal: "half", start: day(-9), raceDate: day(70), weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, age: 34, sex: "f", lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6, units: "imperial"};
const acts = []; for (let i = 1; i <= 12; i++) acts.push({id: "a" + i, source: "strava", date: day(-i), start_local: day(-i) + "T07:00:00", type: "run", name: "Morning Run", mi: 4, sec: 2100});
const food = [
  {id: "f1", date: day(0), meal: "Breakfast", name: "Greek yogurt with berries", cal: 240, protein: 20, carbs: 28, fat: 5},
  {id: "f2", date: day(0), meal: "Breakfast", name: "Coffee with oat milk", cal: 60, protein: 1, carbs: 8, fat: 3},
  {id: "f3", date: day(0), meal: "Lunch", name: "Chicken burrito bowl", cal: 680, protein: 45, carbs: 70, fat: 22}];
const ME = {user: {id: "u1", name: "Casey", email: "c@t.test", terms_at: "2026-11-01T00:00:00Z", created: day(-20) + "T10:00:00Z"}, profile, activities: acts, food,
  done: [], lifts: [], health: [], features: {}, settings: {}, strava: {available: true, connected: true}, garmin: {available: true, connected: false}, push: {key: "", devices: 0}};
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
let fails = 0; const ok = (c, m, d) => { if (c) console.log("ok   " + m); else { fails++; console.log("FAIL " + m + (d !== undefined ? "  " + JSON.stringify(d) : "")); } };

const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
const ctx = await b.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, userAgent: IPHONE});
await ctx.addInitScript(() => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now()));
  localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-theme", "dark"); localStorage.setItem("hy-nblock", String(Date.now())); localStorage.setItem("hy-actpop", "new1," + Array.from({length: 30}, (_, i) => "a" + i).join(","));
  document.addEventListener("DOMContentLoaded", () => { const st = document.createElement("style"); st.textContent = "#splash{display:none!important}"; document.head.append(st); }); });
const p = await ctx.newPage(); const errs = []; p.on("pageerror", e => errs.push(e.message));
await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
let nid = 100;
await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()).pathname, m = r.request().method();
  if (u === "/api/me") return r.fulfill({json: ME});
  if (u === "/api/food" && m === "POST"){ const j = JSON.parse(r.request().postData()); return r.fulfill({json: {items: j.items.map(x => ({...x, id: "f" + (++nid), meal: j.meal, date: j.date}))}}); }
  return r.fulfill({json: {}}); });
const c = await ctx.newCDPSession(p); try { await c.send("Emulation.setSafeAreaInsetsOverride", {insets: {top: 59, bottom: 34}}); } catch {}
await p.goto(`http://localhost:${PORT}/index.html`); await p.waitForSelector("#tabbar:not([hidden])", {timeout: 15000});
await p.waitForTimeout(1500); await p.evaluate(() => document.querySelectorAll(".back").forEach(x => x.remove()));

const live = sel => `[...document.querySelectorAll(${JSON.stringify(sel)})].filter(e => !e.closest(".pane.off"))`;
const act = (a, extra = "") => p.evaluate(s => { const e = [...document.querySelectorAll(s)].find(e => !e.closest(".pane.off")); if (e) e.click(); return !!e; }, '[data-act="' + a + '"]' + extra);
const tab = t => p.click('#tabbar [data-tab="' + t + '"]').then(() => p.waitForTimeout(500));
const go = scr => p.evaluate(s => { const e = document.createElement("button"); e.dataset.act = "go"; e.dataset.scr = s; e.hidden = true; document.body.append(e); e.click(); e.remove(); }, scr).then(() => p.waitForTimeout(500));
const touch = (type, x, y) => c.send("Input.dispatchTouchEvent", {type, touchPoints: type === "touchEnd" ? [] : [{x, y}]});
const swipe = async (x0, y, x1, steps = 10) => { await touch("touchStart", x0, y); for (let i = 1; i <= steps; i++){ await touch("touchMove", x0 + (x1 - x0) * i / steps, y); await p.waitForTimeout(16); } await touch("touchEnd"); };
const hold = async (x, y) => { await touch("touchStart", x, y); await p.waitForTimeout(650); await touch("touchEnd"); await p.waitForTimeout(450); };
const box = sel => p.evaluate(sel => { const r = [...document.querySelectorAll(sel)].find(e => !e.closest(".pane.off") && e.getBoundingClientRect().left >= 0 && e.getBoundingClientRect().right <= innerWidth); if (!r) return null;
  r.scrollIntoView({block: "center"}); const b = r.getBoundingClientRect(); return {x: b.x, y: b.y, w: b.width, h: b.height}; }, sel);
const menu = () => p.evaluate(() => [...document.querySelectorAll("#lpm .lp-menu button")].map(b => b.textContent.trim()));
const closeMenu = () => p.keyboard.press("Escape").then(() => p.waitForTimeout(350));

// 6. food rows
await tab("food"); await p.evaluate(() => scrollTo(0, 0));
ok(await p.evaluate(`${live(".fd-r .fd-x")}.every(e => e.getBoundingClientRect().width <= 1)`), "food rows show no x (it stays for VoiceOver)");
let bx = await box('.fd-r[data-fid="f1"]'); await p.waitForTimeout(250); bx = await box('.fd-r[data-fid="f1"]');
await swipe(bx.x + bx.w - 40, bx.y + bx.h / 2, bx.x + bx.w - 160); await p.waitForTimeout(400);
ok(await p.evaluate(() => { const d = document.querySelector('.fd-r[data-fid="f1"] .fd-sw'); return !!d && d.getBoundingClientRect().width >= 80; }), "a swipe left shows Delete");
await p.evaluate(() => document.querySelector('.fd-r[data-fid="f1"] .fd-sw').click()); await p.waitForTimeout(400);
ok(await p.evaluate(() => !document.querySelector('.fd-r[data-fid="f1"]') && /deleted/.test((document.querySelector(".toast-undo") || {}).parentElement?.textContent || "")), "Delete takes the food out and offers Undo");
await p.evaluate(() => document.querySelector(".toast-undo").click()); await p.waitForTimeout(400);
ok(await p.evaluate(() => !!document.querySelector('.fd-r[data-fid="f1"]')), "Undo puts it back");
bx = await box('.fd-r[data-fid="f2"]'); await swipe(bx.x + bx.w - 20, bx.y + bx.h / 2, bx.x + 30, 14); await p.waitForTimeout(700);
ok(await p.evaluate(() => !document.querySelector('.fd-r[data-fid="f2"]')), "a long swipe deletes straight away");
await p.evaluate(() => { const u = document.querySelector(".toast-undo"); if (u) u.click(); }); await p.waitForTimeout(400);
bx = await box('.fd-r[data-fid="f3"]'); await touch("touchStart", bx.x + 200, bx.y + 20); await touch("touchMove", bx.x + 205, bx.y + 60); await touch("touchMove", bx.x + 210, bx.y + 100); await touch("touchEnd"); await p.waitForTimeout(300);
ok(await p.evaluate(() => !document.querySelector(".fd-r.sw.swo")), "a vertical drag is not a swipe");
bx = await box('.fd-r[data-fid="f3"]'); await hold(bx.x + 100, bx.y + bx.h / 2);
ok((await menu()).join("|") === "Log again|Delete", "a long press on a food opens Log again / Delete", await menu());
await p.evaluate(() => [...document.querySelectorAll("#lpm button")].find(b => b.textContent.trim() === "Log again").click()); await p.waitForTimeout(600);
ok(await p.evaluate(`${live(".fd-r")}.filter(e => /Chicken burrito bowl/.test(e.textContent)).length === 2`), "Log again adds a copy");
ok(await p.evaluate(() => !document.getElementById("lpm") || document.getElementById("lpm").classList.contains("off")), "the menu closes after a pick");

await tab("activities"); bx = await box(".actc[data-id]");
if (bx){ await hold(bx.x + 60, bx.y + 30); const m = await menu(); ok(m.includes("Open"), "a long press on an activity opens its menu", m);
  ok(await p.evaluate(() => !document.querySelector(".scr-act, .adet")), "the press didn't open the activity"); await closeMenu(); } else ok(false, "an activity card to press");
await tab("plan"); await p.evaluate(() => scrollTo(0, 0)); bx = await box(".strip .pv6-sd.now");   /* Plan v6 (Dec 22): the round dates; today is in this week */
if (bx){ await hold(bx.x + bx.w / 2, bx.y + bx.h / 2); const m = await menu(); ok(m.includes("See the day"), "a long press on a Plan day opens its menu", m); await closeMenu(); } else ok(false, "a Plan strip day to press");

// 9. the Profile button (option C, Dec 19: it replaced the … menu; More, Settings and Help sit in its sheet)
await tab("today"); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(300);
ok(await p.evaluate(() => !document.querySelector('[data-act="menu"]:not(.pfs *)') || [...document.querySelectorAll('[data-act="menu"]')].every(e => e.closest(".pane.off"))), "the tab bar has no separate gear, the Profile sheet holds Settings");
ok(await p.evaluate(() => !document.querySelector('#app [data-act="tabmenu"]')), "no … button is left next to the Profile button");
await act("profile"); await p.waitForTimeout(600); let m = await p.evaluate(() => [...document.querySelectorAll(".pfs .pf-row")].map(b => b.textContent.trim()));
ok(["More", "All settings", "Help and support"].every(x => m.some(r => r.startsWith(x))), "Profile opens a sheet with More, All settings and Help", m);
await p.click('.pfs [data-tab="more"]'); await p.waitForTimeout(600);
ok(await p.evaluate(() => [...document.querySelectorAll("#app .scard")].some(e => !e.closest(".pane.off") && /Find a race/.test(e.textContent))), "More in the sheet opens More");

// 5. a sub-screen's bar
await go("settings"); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(300);
const bar = () => p.evaluate(() => { const b = document.querySelector("#app .scrbar.ibar"); return b ? {back: b.querySelector(".ibar-back").textContent.trim(), on: b.classList.contains("on"), t: b.querySelector("h1").textContent, op: getComputedStyle(b.querySelector("h1")).opacity} : null; });
let s = await bar(); ok(s && s.back === "More" && !s.on && s.t === "Settings", "Settings' bar says ‹ More, clear at the top", s);
await p.evaluate(() => scrollTo(0, 400)); await p.waitForTimeout(500); s = await bar();
ok(s && s.on && +s.op > .9, "scrolled, the bar turns solid and shows the small title", s);

// 4. Add food sheet
await tab("food"); await p.evaluate(() => scrollTo(0, 0)); await act("faddopen"); await p.waitForTimeout(600);
const sheet = () => p.evaluate(() => { const e = document.querySelector(".sheet.fadd"); return e ? {h: Math.round(e.getBoundingClientRect().height), half: e.classList.contains("fa-half"), hd: [...e.querySelectorAll(".fa-hd .fa-tb, .fa-hd h2")].map(x => x.firstChild.textContent.trim()), meal: document.getElementById("food-meal").value,
  seg: [...e.querySelectorAll('.fa-seg [role="radio"]')].map(x => x.textContent + (x.getAttribute("aria-checked") === "true" ? "*" : ""))} : null; });
let f = await sheet(); ok(f && f.hd.join("|") === "Cancel|Add food|Add" && f.half && f.seg.length === 4, "Add food: Cancel / Add food / Add, four meals, at half height", f);
await p.click('.fa-seg [data-m="Snack"]'); await p.waitForTimeout(200); f = await sheet();
ok(f.meal === "Snack" && f.seg.includes("Snack*"), "tapping Snack picks it", f);
const h1 = f.h; await p.click('.sheet.fadd [data-act="fsv"][data-v="manual"]'); await p.waitForTimeout(500); f = await sheet();
ok(f && !f.half && f.h > h1, "typing a food in opens at full height", {before: h1, after: f && f.h});
await p.fill("#m-name", "Rice cakes"); await p.fill("#m-cal", "70"); await p.click('.sheet.fadd .fa-add'); await p.waitForTimeout(700);
ok(await p.evaluate(() => !document.querySelector(".sheet.fadd") && [...document.querySelectorAll(".fd-r")].some(e => !e.closest(".pane.off") && /Rice cakes/.test(e.textContent))), "Add in the header saves it to the diary");

// 10. height wheel
await go("settings"); await go("set-acct"); await go("set-profile"); await act("hpick"); await p.waitForTimeout(500);
ok(await p.evaluate(() => document.querySelectorAll(".sheet.hpk .wh").length === 2), "Height opens a wheel (ft and in)");
await p.evaluate(() => { document.querySelector(".wh[data-k=ft]").scrollTop = 36 * 2; document.querySelector(".wh[data-k=in]").scrollTop = 36 * 9; }); await p.waitForTimeout(400);
await act("hdone"); await p.waitForTimeout(400);
ok(await p.evaluate(() => document.getElementById("pf-hv").textContent === "5 ft 9 in" && !document.querySelector(".sheet.hpk")), "Done shows 5 ft 9 in on the row");
await act("pfsave"); await p.waitForTimeout(800); await go("set-profile");
ok(await p.evaluate(() => document.getElementById("pf-hv").textContent === "5 ft 9 in"), "saved: Body and goals opens with 5 ft 9 in");

ok(!errs.length, "no page errors", errs.slice(0, 3));
await b.close(); srv.close();
console.log(fails ? fails + " native list check(s) failed" : "native list: all checks pass"); process.exit(fails ? 1 : 0);
