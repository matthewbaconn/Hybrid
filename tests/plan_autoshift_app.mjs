// Self-adjusting week in the app (Dec 21, 2026, Build 11): a missed day moves itself to the next open day and says so, with Undo.
// A fake member on Thursday Dec 10, 2026, 9am ET: runs Mon, Wed, Thu, Sat, Sun, lifts Mon and Thu; Wednesday's easy run wasn't done.
//   1 on open, Wednesday's run moves to Friday (the next open day): one PUT /api/profile with the swap and autoMv
//   2 Plan shows "Your week adjusted" above This week, Friday's card has the run and "Moved from Wed", Wednesday reads Rest; Today shows the card too
//   3 Undo: the run goes back to Wednesday, the record stays (so it isn't moved again: case 6) and Today asks "Not checked off" as before
//   4 I did it: put back and checked off (PUT /api/done for Wednesday's run)
//   5 Got it hides the card; the move stays
//   6 nothing moves when the run synced from the watch, when the day was already moved once (undone), or when the plan doesn't adapt (free tier)
//   7 layout: 320 and 393 wide, text 1x and 1.75x, dark and light: the card fits, no sideways scroll
// Run: node tests/plan_autoshift_app.mjs   (SHOTS=<dir> for pictures)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import {fileURLToPath} from "node:url";
// Mileset Red comes from the shared --accent token (looks legit, Dec 21): read it from the page instead of a fixed rgb
const isAccent = async (p, str) => { const a = await p.evaluate(() => ["--accent", "--accent-2"].map(v => { const e = document.createElement("i"); document.body.append(e); e.style.color = "var(" + v + ")"; const c = getComputedStyle(e).color; e.remove(); return c; })); const x = String(str || "").replace(/\s/g, ""); return a.some(c => x.includes(c.replace(/\s/g, "").replace(/^rgba?\(|\)$/g, ""))); };
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "..");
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
const HALF = {name: "Alex", goal: "half", raceDate: add(today, 84), goalSec: 6300, weekly: 28, longest: 9, prDist: "10k", prSec: 2880, days: [0, 2, 3, 5, 6], longDay: 6,
  lifts: 2, liftDays: [0, 3], liftExp: "Some", ownWeek: 1, weight: 168, heightIn: 69, age: 31, sex: "f", start: add(today, -17), built: add(today, -17), pv: 3, peak: 40};
const run = (id, date, mi) => ({id, source: "garmin", date, type: "run", name: "Run", mi, minutes: Math.round(mi * 9), avg_hr: 145});
const ACTS = [run("t1", "2026-12-07", 5.5)];
const me = (o = {}) => ({user: USER, profile: o.profile || HALF, activities: o.acts || ACTS, done: o.done || ["2026-12-07-0", "2026-12-07-1"], features: {}, strava: {available: true, connected: false},
  garmin: {available: true, connected: false}, push: {key: "x", devices: 0}, settings: {tz: "America/New_York", run_time: "07:00", units_pref: "imperial"},
  ...(o.free ? {entitlement: {tier: "free", active: false, paid: false, paywall: true}} : {})});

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

// 1 + 2 the move, the cards
{ const {ctx, p, errs, puts} = await open();
  const pp = profPuts(puts);
  t(pp.length === 1, "1 one profile save on open", pp.length);
  const pr = pp[0] && pp[0].body.profile || {};
  t(JSON.stringify(pr.swaps) === JSON.stringify([["2026-12-09", "2026-12-11"]]) && JSON.stringify(pr.autoMv) === JSON.stringify([["2026-12-09", "2026-12-11"]]), "1 Wednesday's run moves to Friday (swap + autoMv)", JSON.stringify([pr.swaps, pr.autoMv]));
  const tc = await txt(p, ".shiftc");
  t(/Your week adjusted/.test(tc || "") && /Yesterday's Easy run · [\d.]+ mi wasn't checked off, so it moved to tomorrow, your next open day\./.test(tc || "") && /I did it/.test(tc) && /Undo/.test(tc) && /Got it/.test(tc), "2 Today: the card says what moved, in plain words", tc);
  await tab(p, "plan");
  const order = await p.evaluate(() => { const c = document.querySelector(".pane:not(.off) .shiftc"), w = document.querySelector(".pane:not(.off) .pv6-wk"); return !!c && !!w && !!(c.compareDocumentPosition(w) & Node.DOCUMENT_POSITION_FOLLOWING); });
  t(order, "2 Plan: the card sits right above This week");
  const fri = await txt(p, "#d-2026-12-11"), wed = await txt(p, "#d-2026-12-09");
  t(/Easy run/.test(fri || "") && /Moved from Wed/.test(fri || ""), "2 Friday's card: the easy run, Moved from Wed", fri);
  t(/Rest/.test(wed || "") && !/Missed/.test(wed || ""), "2 Wednesday reads Rest, not Missed", wed);
  const looks = await p.evaluate(() => { const c = document.querySelector(".pane:not(.off) .shiftc"), cs = getComputedStyle(c);
    return {r: cs.borderTopLeftRadius, bl: cs.borderLeftWidth, bg: cs.backgroundImage, chips: c.querySelectorAll(".pv6-chip,.chip").length, primary: c.querySelectorAll(".btn.primary").length, caps: [...c.querySelectorAll("*")].some(e => getComputedStyle(e).textTransform === "uppercase")}; });
  t(looks.r === "16px" && looks.bl === "0px" && looks.bg === "none" && !looks.chips && !looks.primary && !looks.caps, "2 looks legit: radius 16, no stripe, no gradient, no chip, no red button, no caps", JSON.stringify(looks));
  await shot(p, "plan-dark-393");
  t(!errs.length, "no page errors", errs.join(" | "));
  // 5 Got it
  await p.click(vis('.shiftc [data-act="amok"]')); await p.waitForTimeout(300);
  t(!(await has(p, ".shiftc")) && /Easy run/.test(await txt(p, "#d-2026-12-11") || ""), "5 Got it hides the card; the run stays on Friday");
  await ctx.close(); }
{ const {ctx, p} = await open({theme: "light"}); await tab(p, "plan"); await shot(p, "plan-light-393"); await tab(p, "today"); await shot(p, "today-light-393"); await ctx.close(); }
{ const {ctx, p} = await open(); await shot(p, "today-dark-393"); await ctx.close(); }
// 3 Undo
{ const {ctx, p, errs, puts} = await open(); await tab(p, "plan");
  await p.click(vis('.shiftc [data-act="amundo"]')); await p.waitForTimeout(400);
  const last = profPuts(puts).pop().body.profile;
  t(!last.swaps && JSON.stringify(last.autoMv) === JSON.stringify([["2026-12-09", "2026-12-11"]]), "3 Undo: the swap goes, the record stays", JSON.stringify([last.swaps, last.autoMv]));
  t(/Easy run/.test(await txt(p, "#d-2026-12-09") || "") && /Rest/.test(await txt(p, "#d-2026-12-11") || "") && !(await has(p, ".shiftc")), "3 the run is back on Wednesday, Friday is rest, the card is gone");
  t(/Put back on Wednesday/.test(await txt(p, "#toast, .toast") || await p.innerText("body")), "3 a toast says it was put back");
  await tab(p, "today");
  t(/Not checked off/.test(await p.innerText("#app")), "3 Today asks Not checked off, as before");
  t(!errs.length, "no page errors", errs.join(" | "));
  await ctx.close(); }
// 4 I did it
{ const {ctx, p, errs, puts} = await open();
  await p.click(vis('.shiftc [data-act="amdid"]')); await p.waitForTimeout(400);
  const dn = puts.filter(x => x.path === "/api/done").map(x => x.body.key);
  t(dn.includes("2026-12-09-0") && !profPuts(puts).pop().body.profile.swaps, "4 I did it: put back and Wednesday's run checked off", JSON.stringify(dn));
  t(!/Not checked off/.test(await p.innerText("#app")) && !(await has(p, ".shiftc")), "4 no card asks about Wednesday any more");
  t(!errs.length, "no page errors", errs.join(" | "));
  await ctx.close(); }
// 6 nothing moves
for (const [name, o] of [["the run synced from the watch", {acts: ACTS.concat([run("t2", "2026-12-09", 5.5)])}], ["the day was moved once and undone", {profile: {...HALF, autoMv: [["2026-12-09", "2026-12-11"]]}}],
  ["the plan doesn't adapt (free tier)", {free: true}], ["it was checked off", {done: ["2026-12-07-0", "2026-12-07-1", "2026-12-09-0"]}]]){
  const {ctx, p, puts} = await open(o);
  t(!profPuts(puts).length && !(await has(p, ".shiftc")), "6 nothing moves when " + name, JSON.stringify(profPuts(puts)));
  await ctx.close(); }
// 7 layout
for (const theme of ["dark", "light"]) for (const w of [320, 393]) for (const scale of [1, 1.75]){
  const {ctx, p, errs} = await open({w, h: w === 320 ? 568 : 852, theme, scale}); await tab(p, "plan");
  const r = await p.evaluate(() => { const c = document.querySelector(".pane:not(.off) .shiftc"); if (!c) return {none: 1}; const cr = c.getBoundingClientRect(), bad = [];
    c.querySelectorAll("h3,p,button").forEach(e => { const x = e.getBoundingClientRect(); if (x.right > cr.right + 1 || x.left < cr.left - 1 || e.scrollWidth > e.clientWidth + 1) bad.push(e.textContent.slice(0, 30)); });
    return {bad, side: document.documentElement.scrollWidth > innerWidth}; });
  t(!r.none && !r.bad.length && !r.side && !errs.length, "7 layout " + theme + " " + w + "px text " + scale + "x: the card fits", JSON.stringify(r) + errs.join(" | "));
  await ctx.close(); }
await b.close(); srv.close();
console.log(fails ? fails + " FAILED" : "ALL SELF-ADJUSTING WEEK CHECKS PASSED");
process.exit(fails ? 1 : 0);
