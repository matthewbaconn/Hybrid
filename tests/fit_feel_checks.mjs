// Fit and feel checks from the Dec 27 overnight pass (MILESET's Dec 22 Mac pass), on a made-up member with the API mocked:
//   1. the back button names the screen it goes back to whenever the name fits (Friends and Notification settings from the bell
//      said "Back"; a 12-letter limit cut "Notifications"), and a name that does not fit says Back instead of being cut off
//   2. the month calendar on a 320-wide iPhone: HYROX shown whole (it showed "HYR..."), and "Tempo" never broken in the middle
//   3. Food > Grocery list opens Meal prep scrolled to the grocery list
//   4. the splash holds a clear picture, so the iPhone web view counts the page as drawn and shows it (3-4 s of black before)
//   5. at the largest iPhone text on a small phone, no word in Settings, Account and Today's rings is broken across two lines
//      ("Devic / es", "Emai / l", "Recove / ry"): a list row puts its value under the title instead
// Run: node tests/fit_feel_checks.mjs      SHOTS=<dir> saves the pictures
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import {fileURLToPath} from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(process.env.ROOT || path.join(here, ".."));
const SHOTS = process.env.SHOTS || "";
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  const f = path.join(root, p); if (!f.startsWith(root)){ r.writeHead(404); r.end(); return; }
  fs.readFile(f, (e, b) => { if (e){ r.writeHead(404); r.end(); return; }
    if (p === "/index.html") b = Buffer.from(String(b).replace("function go(s){", "window.__go = s => go(s); window.__ev = c => eval(c);\nfunction go(s){"));   // test only: open a screen by name
    r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const ORIGIN = "http://127.0.0.1:" + srv.address().port;
const FONT_CSS = fs.readFileSync(path.join(root, "ios", "fonts", "fonts.css"), "utf8").replace(/url\(fonts\//g, "url(" + ORIGIN + "/ios/fonts/") +
  // the app's body text is the phone's own font (SF Pro), which no test machine has: Inter, a hair wider, stands in for it from a file, so
  // every machine measures the same (GitHub's fell back to DejaVu Sans, far wider than any phone's font)
  '@font-face{font-family:"Phone font";font-weight:100 900;src:url(data:font/woff2;base64,' + fs.readFileSync(path.join(here, "fixtures", "inter-latin.woff2")).toString("base64") + ') format("woff2")}:root{--f-body:"Phone font",sans-serif!important}';
const html = fs.readFileSync(path.join(root, "index.html"), "utf8"), IDS = [...html.match(/const SCR_T\s*=\s*\{([\s\S]*?)\};/)[1].matchAll(/(?:^|[,\s])"?([a-z][a-z0-9-]*)"?\s*:\s*"[^"]*"/g)].map(x => x[1]);

// a made-up member with 8 weeks of training, 15 nights from a watch, food and weigh-ins, so the charts and stats are filled in
const NOW = "2026-12-10T14:00:00Z", today = "2026-12-10";
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const HALF = {name: "Alex", goal: "half", raceDate: add(today, 84), goalSec: 6300, weekly: 28, longest: 9, prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6, lifts: 2, liftDays: [1, 4], liftExp: "Some", ownWeek: 1, weight: 168, goalWeight: 160, heightIn: 69, age: 31, sex: "f", start: add(today, -17), built: add(today, -17), pv: 3, peak: 40};
const ACTS = []; for (let w = 0, n = 0; w < 9; w++) for (const [o, type, mi, min] of [[0, "run", 5, 48], [1, "lift", 0, 45], [2, "run", 6, 43], [4, "bike", 14, 55], [5, "run", 9, 88]]){ const d = add(today, -57 + w * 7 + o); if (d <= today) ACTS.push({id: "a" + ++n, source: "garmin", date: d, type, name: {run: "Morning run", lift: "Upper body strength", bike: "Evening ride"}[type], mi, minutes: min, avg_hr: 146, cal: 480, elev_ft: 210}); }
const NIGHTS = Array.from({length: 15}, (_, i) => ({date: add(today, i - 14), source: "garmin", sleep_h: i % 5 ? 7.4 : 6.2, sleep_score: 81, hrv: 54 + (i * 7) % 11, rhr: 50 + (i * 5) % 6, steps: 7000 + i * 240, active_cal: 420, bb: 72, stress: 28, deep_min: 80, rem_min: 95, light_min: 265, awake_min: 20}));
const eat = (n, meal, name, cal, protein, carbs, fat) => ({id: "f" + n + name, date: add(today, -n), meal, name, cal, protein, carbs, fat});
const FOOD = [0, 1, 2, 3, 4, 5].flatMap(n => [eat(n, "Breakfast", "Eggs and toast", 420, 27, 32, 20), eat(n, "Lunch", "Chicken burrito bowl", 640, 42, 68, 19)]);
const USER = {id: "u1", name: "Alex Runner", email: "fit@example.com", terms_at: "2026-11-01T10:00:00Z", created: add(today, -60)};
const ME = {user: USER, profile: HALF, activities: ACTS, done: [], features: {ready2: true, ask: true, raceplan: true, effort: true}, health: NIGHTS, food: FOOD, weights: [0, 7, 14, 21, 28].map(n => ({date: add(today, -n), lb: 168 + n / 7})), checkins: [], coach: true, ai: {on: true, asked: true, needs: false, available: true},
  lifts: [28, 21, 14, 7, 1].map(n => ({date: add(today, -n), ex: "Back squat", weight: 130 - n, reps: 8, sets: 3})), garmin: {available: true, connected: true, last_push: NOW}, strava: {available: true, connected: false}, push: {key: "x", devices: 0}, settings: {tz: "America/New_York", run_time: "07:00", morning: "07:00", bedtime: "21:30"}};
// a brand-new member with nothing logged: the empty screens
const NEW = {...ME, activities: [], health: [], food: [], weights: [], lifts: [], profile: {...HALF, start: today, built: today}, garmin: {available: true, connected: false}, ai: {on: false, asked: false, needs: true, available: true}};

const b = await chromium.launch(), errs = new Set();
async function open(cfg, me, url = "/"){
  const ctx = await b.newContext({viewport: {width: cfg.w, height: cfg.w < 340 ? 568 : 852}, isMobile: true, hasTouch: true, deviceScaleFactor: +(process.env.DPR || 1), timezoneId: "America/New_York", locale: "en-US", serviceWorkers: "block"});
  await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.addInitScript(([theme, scale, inn]) => { localStorage.setItem("hy-theme", theme); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-ftour", "1"); if (inn) localStorage.setItem("hp-token", "test");
    const set = () => { if (document.documentElement) document.documentElement.style.fontSize = 16 * scale + "px"; }; if (scale > 1){ set(); document.addEventListener("DOMContentLoaded", set); } }, [cfg.theme, cfg.scale, !!me]);   // what the iPhone app does for Larger Text
  await ctx.route("**/*", r => { const u = new URL(r.request().url()); if (u.origin === ORIGIN) return r.continue(); if (u.hostname === "fonts.googleapis.com") return r.fulfill({contentType: "text/css", body: FONT_CSS});
    if (u.pathname === "/api/me") return me ? r.fulfill({json: me}) : r.fulfill({status: 401, json: {error: "auth"}}); if (u.pathname === "/api/founding") return r.fulfill({json: {left: 37, max: 100, ends: "2027-01-01", members: 63}});
    if (/workers\.dev$/.test(u.hostname) || u.hostname.startsWith("api.")) return r.fulfill({json: {ok: true, items: [], list: []}}); return r.abort(); });
  const p = await ctx.newPage(); p.on("pageerror", e => errs.add(e.message)); await p.goto(ORIGIN + url); await p.waitForTimeout(1500); await p.evaluate(() => document.fonts.ready);
  if (!await p.evaluate(() => [...document.fonts].some(f => /Phone font/.test(f.family) && f.status === "loaded"))) throw new Error("the stand-in phone font did not load"); return {p, ctx};
}
const click = (p, sel) => p.evaluate(sel => { const e = [...document.querySelectorAll(sel)].find(x => x.getClientRects().length) || document.querySelector(sel); if (!e) return false; e.click(); return true; }, sel);

let bad = 0; const T = (ok, name, x) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || x === undefined ? "" : "  " + JSON.stringify(x))); if (!ok) bad++; };
const shot = async (p, n) => { if (SHOTS){ fs.mkdirSync(SHOTS, {recursive: true}); await p.screenshot({path: path.join(SHOTS, n + ".png"), fullPage: /^(settings|set-acct)-/.test(n)}); } };
const closeAll = p => p.evaluate(() => { try { window.__ev("closeMenu()"); } catch(e){} });
const backTxt = p => p.evaluate(() => { const x = document.querySelector('#app .pane:not(.off) .ibar-back span') || document.querySelector("#app .ibar-back span"); return x ? {t: x.textContent, cut: x.scrollWidth > x.clientWidth + 1} : null; });
const S = p => p.evaluate(() => window.__ev("scr"));

// 1. back labels
for (const w of [393, 320]){
  const {p, ctx} = await open({w, theme: "dark", scale: 1}, {...ME, features: {...ME.features, friends: true}}); await closeAll(p); await p.waitForTimeout(500);
  await p.evaluate(() => window.__ev('go("notifs")')); await p.waitForTimeout(500);
  await click(p, '[data-act="ntfriends"]'); await p.waitForTimeout(600); let k = await backTxt(p);
  T(await S(p) === "friends" && k && k.t === "Notifications" && !k.cut, w + " wide: Friends opened from the bell goes Back to Notifications", k);
  await click(p, '#app .pane:not(.off) [data-act="back"]'); await p.waitForTimeout(600);
  await click(p, '[data-act="ntset"]'); await p.waitForTimeout(600); k = await backTxt(p);
  T(await S(p) === "set-notif" && k && k.t === "Notifications" && !k.cut, w + " wide: Notification settings opened from the bell goes Back to Notifications", k);
  await p.evaluate(() => window.__ev('go(null)')); await p.waitForTimeout(500); await closeAll(p);
  await click(p, '[data-act="profile"]'); await p.waitForTimeout(600); await p.evaluate(() => document.querySelector('.back [data-scr="set-acct"]').click()); await p.waitForTimeout(700); k = await backTxt(p);
  T(await S(p) === "set-acct" && k && k.t === "Profile", w + " wide: Account opened from the Profile sheet goes Back to Profile", k);
  await p.evaluate(() => { const x = document.querySelector('#app .pane:not(.off) [data-scr="set-profile"]'); x && x.click(); }); await p.waitForTimeout(600); k = await backTxt(p);
  T(k && !k.cut && (k.t === "Back" || k.t === "Account and profile"), w + " wide: a name too long for the bar says Back, never cut off", k);
  await ctx.close();
}
// at the largest iPhone text the bell's name still fits or says Back, never cut
{ const {p, ctx} = await open({w: 320, theme: "dark", scale: 1.75}, {...ME, features: {...ME.features, friends: true}}); await closeAll(p); await p.waitForTimeout(500);
  await p.evaluate(() => window.__ev('go("notifs")')); await p.waitForTimeout(500); await click(p, '[data-act="ntset"]'); await p.waitForTimeout(600); const k = await backTxt(p);
  T(k && !k.cut && ["Back", "Notifications"].includes(k.t), "320 wide, largest text: the back button is never cut off", k); await shot(p, "back-largest-320"); await ctx.close(); }

// 2. the month calendar at 320
for (const theme of ["dark", "light"]){
  const {p, ctx} = await open({w: 320, theme, scale: 1}, {...ME, profile: {...ME.profile, goal: "hyrox"}}); await closeAll(p); await p.waitForTimeout(400);
  await click(p, '#tabbar [data-tab="plan"]'); await p.waitForTimeout(400); await click(p, '[data-act="pcal"]'); await p.waitForTimeout(600); await closeAll(p); await p.waitForTimeout(300);
  const r = await p.evaluate(() => { const cut = [], broke = [];
    document.querySelectorAll(".cal-m.at .cl").forEach(e => { const t = e.textContent;
      if (e.classList.contains("w1")){ if (e.scrollWidth > e.clientWidth + 1) cut.push(t); return; }
      const first = t.split(" ")[0], n = e.firstChild; if (!n || first.length < 4) return; const rg = document.createRange(); rg.setStart(n, 0); rg.setEnd(n, first.length);
      if (rg.getClientRects().length > 1) broke.push(t); });
    return {n: document.querySelectorAll(".cal-m.at .cl").length, hyrox: [...document.querySelectorAll(".cal-m.at .cl")].filter(e => e.textContent === "HYROX").length, cut: [...new Set(cut)], broke: [...new Set(broke.filter(t => !/^Intervals/.test(t)))]}; });
  T(r.n > 20 && r.hyrox > 0 && !r.cut.length, "320 wide, " + theme + ": one-word days (HYROX, Cardio, Rest) are shown whole", r);
  T(!r.broke.length, "320 wide, " + theme + ": Tempo, Long and Easy are never broken in the middle", r.broke);
  const el = await p.$(".cal-m.at"); if (SHOTS && el) await el.screenshot({path: path.join(SHOTS, "month-320-" + theme + ".png")});
  await ctx.close();
}

// 3. Food > Grocery list
{ const MP = {id: "mp1", diet: "any", avoid: "", preps: [1, 2].map(n => ({label: "Prep " + n, meals: [{slot: "Lunch", name: "Chicken rice bowl", cal: 600, protein: 45}, {slot: "Dinner", name: "Salmon and potatoes", cal: 700, protein: 42}, {slot: "Snack", name: "Greek yogurt", cal: 200, protein: 20}]})),
    grocery: [{section: "Protein", items: ["Chicken breast", "Salmon", "Eggs"]}, {section: "Carbs", items: ["Rice", "Potatoes", "Oats"]}], tips: ["Cook the rice in one go"]};
  for (const w of [320, 430]){
    const {p, ctx} = await open({w, theme: "dark", scale: 1}, {...ME, mealplan: MP}); await closeAll(p); await p.waitForTimeout(500);
    await click(p, '#tabbar [data-tab="food"]'); await p.waitForTimeout(400);
    await p.evaluate(() => { const c = [...document.querySelectorAll('#app [data-act="gofood"][data-at]')].find(x => /Grocery/.test(x.innerText)); c.click(); }); await p.waitForTimeout(900);
    const r = await p.evaluate(() => { const g = document.getElementById("groc-list"), bar = document.querySelector("#app .pane:not(.off) .ibar"); return {scr: window.__ev("scr"), top: g && Math.round(g.getBoundingClientRect().top), bar: bar && bar.offsetHeight}; });
    T(r.scr === "meals" && r.top != null && r.top >= r.bar - 2 && r.top <= r.bar + 40, w + " wide: Grocery list opens Meal prep at the grocery list, just under the bar", r);
    await shot(p, "grocery-" + w); await ctx.close();
  }
}

// 5. whole words at the largest text
function splits(){
  const out = new Set(); const roots = [document.querySelector("#app .pane:not(.off)")].filter(Boolean);
  for (const root of roots){ const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n;
    while ((n = tw.nextNode())){ const t = n.textContent, el = n.parentElement; if (!t.trim() || !el || !el.checkVisibility()) continue; if (el.closest("svg, .ibar-lt, .dvm, .cal-m")) continue;
      const re = /[A-Za-z][A-Za-z'’]{3,}/g; let m;
      while ((m = re.exec(t))){ const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length); const q = [...r.getClientRects()].filter(x => x.width > 0);
        if (q.length > 1 && Math.abs(q[0].top - q[q.length - 1].top) > 2) out.add(m[0]); } } }
  return [...out];
}
function bigVals(){ const out = []; document.querySelectorAll("#app .pane:not(.off) :is(.slist > .srow,.scards > .scard).stk").forEach(r => { const v = r.querySelector(":scope > span:not(.mi):not(.sr)"), t0 = r.querySelector(":scope > b, :scope > div"); if (!v || !t0) return; const t = t0.matches("b") ? t0 : (t0.querySelector("b") || t0); const fv = parseFloat(getComputedStyle(v).fontSize), ft = parseFloat(getComputedStyle(t).fontSize); if (fv > ft + 0.1 || fv < ft * .8) out.push(t.textContent.trim().slice(0, 30) + " " + ft + "px / " + v.textContent.trim().slice(0, 20) + " " + fv + "px"); }); return out; }
for (const [w, theme] of [[320, "dark"], [320, "light"], [375, "dark"], [375, "light"]]){
  const {p, ctx} = await open({w, theme, scale: 1.75}, ME); await closeAll(p); await p.waitForTimeout(400);
  for (const s of ["settings", "set-acct"]){ await p.evaluate(s => window.__go(s), s); await p.waitForTimeout(500); const r = await p.evaluate(splits); T(!r.length, w + " wide, largest text, " + theme + ": " + s + " keeps every word whole", r); const bv = await p.evaluate(bigVals); T(!bv.length, w + " wide, largest text, " + theme + ": " + s + " values under a title are the same size as the title or a little smaller", bv); await shot(p, s + "-" + w + "-largest-" + theme); }
  await p.evaluate(() => window.__ev("go(null)")); await click(p, '#tabbar [data-tab="today"]'); await p.waitForTimeout(400);
  const r = await p.evaluate(() => { const out = []; document.querySelectorAll("#app .pane:not(.off) .t6rl").forEach(e => { const n = e.firstChild; if (!n) return; const rg = document.createRange(); rg.selectNodeContents(e); if (new Set([...rg.getClientRects()].map(x => Math.round(x.top))).size > 1 && !/\s/.test(e.textContent.trim())) out.push(e.textContent); }); return out; });
  T(!r.length, w + " wide, largest text: Today's ring names (Recovery, Fuel) stay whole", r);
  await ctx.close();
}

// 4. the splash
{ const {p, ctx} = await open({w: 393, theme: "dark", scale: 1}, null);
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8"), m = /<div id="splash"[^>]*>\s*<img class="sp-ne"[^>]*src="data:image\/png;base64,([^"]+)"/.exec(html);
  let w = 0, h = 0; if (m){ const buf = Buffer.from(m[1], "base64"); w = buf.readUInt32BE(16); h = buf.readUInt32BE(20); }
  T(!!m && w * h > 32 * 32, "the splash starts with a clear picture bigger than 32 by 32 (what the iPhone web view counts as drawn)", {w, h});
  await ctx.close(); }

for (const e of errs) T(false, "page error: " + e);
await b.close(); srv.close();
console.log(bad ? bad + " check(s) failed" : "fit and feel checks: all pass"); process.exit(bad ? 1 : 0);
