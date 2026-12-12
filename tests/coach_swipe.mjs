// Coach sheet swipe-down (Matthew, Dec 7, 2026: "swiping down the coachs bar felt laggy"). Serves this checkout, mocks the API
// in the browser (a made-up member, no live data), emulates a phone with touch and the CPU slowed 4x, opens the coach sheet
// and drags it down with real touch events (CDP), 60 per second. Measures:
//  - frames during the drag (share over 34 ms) and how far the sheet trails the finger (px, at each frame);
//  - release to closed (the sheet gone) for a long pull and for a quick flick;
//  - a short slow pull springs back; a pull that starts inside a scrolled message list scrolls the list, not the sheet.
// Fails on a regression. node tests/coach_swipe.mjs (JSON=1 raw numbers, ROOT=<checkout> another copy, SHOTS=<dir> saves
// the open sheet in dark and light for a pixel compare). Headless Chromium is not iPhone Safari: compare before vs after.
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(process.env.ROOT || path.join(path.dirname(new URL(import.meta.url).pathname), ".."));
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = +process.env.PORT || 8094;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date());
await import(path.join(root, "plan.js")); const HP = globalThis.HP, mon = HP.mondayOf(today);
const prof = {name: "Casey", goal: "half", raceDate: HP.addDays(mon, 48), days: [0, 1, 3, 5, 6], longDay: 6, weekly: 25, longest: 9, prDist: "10k", prSec: 3000,
  lifts: 2, liftExp: "Some", weight: 160, goalWeight: 155, start: HP.addDays(mon, -70), built: HP.addDays(mon, -70), pv: 2, age: 30};
const ME = {user: {id: "u1", name: "Casey Runner", email: "casey@example.com", terms_at: "2026-11-01T10:00:00Z", created: prof.built}, profile: prof, activities: [], done: [], features: {ask: true}, coach: true,
  strava: {available: true, connected: false}, garmin: {available: true, connected: true}, settings: {tz: "America/New_York", ai: "on"}};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const b = await chromium.launch();
async function open(theme){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block"});
  await ctx.addInitScript(t => { try { localStorage.setItem("hp-token", "swipe"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now()));
    localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-theme", t); } catch(e){} }, theme || "dark");
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()); return r.fulfill({json: u.pathname === "/api/me" ? ME : {ok: true}}); });
  const cdp = await ctx.newCDPSession(p);
  await p.goto("http://localhost:" + PORT + "/"); await p.waitForSelector("#askbar:not([hidden])", {timeout: 15000}); await p.waitForTimeout(800);
  return {ctx, p, cdp, errs};
}
// open the coach sheet; long = a conversation that overflows the message list
async function openSheet(p, long){
  await p.evaluate(() => document.getElementById("askbar").click());
  await p.waitForSelector(".sheet.asks");
  // wait until it has finished opening: while the coach morphs up from the bar the sheet is clipped (clip-path), and a touch on
  // where its header will be lands on the backdrop instead (Dec 11: the quick flick "stayed open" about 1 run in 5 at 4x CPU)
  await p.waitForFunction(() => { const s = document.querySelector(".sheet.asks"); if (!s || (s.getAnimations && s.getAnimations().length)) return false;
    const y = s.getBoundingClientRect().top; const ok = window.__shY === y; window.__shY = y; return ok; }, null, {polling: 100, timeout: 5000}).catch(() => {});
  await p.waitForTimeout(150);
  if (long) await p.evaluate(() => { const l = document.querySelector(".ask-log"); let h = "";
    for (let i = 0; i < 10; i++) h += '<p class="ask-m u">Question ' + i + ' about my long run and fueling?</p><p class="ask-m a">Answer ' + i + ': keep it easy, take 30-60 g of carbs an hour after the first hour, and drink to thirst.</p>';
    l.innerHTML = h; l.style.scrollBehavior = "auto"; l.scrollTop = l.scrollHeight; l.style.scrollBehavior = ""; });
  await p.evaluate(() => document.getElementById("ask-q")?.focus({preventScroll: true}));   // as on a phone: the box has the cursor (keyboard up)
}
// drag from (x, y) down by dist px in n moves, one every gap ms; returns frames, finger lag and release-to-closed
async function drag(p, cdp, y, dist, n, gap){
  await p.evaluate(() => { const W = window; W.__fr = []; W.__lag = []; W.__on = true; W.__end = 0; W.__gone = 0; W.__fy = 0; W.__sy0 = scrollY; W.__sy = 0; W.__ls = 0; const lg = document.querySelector(".ask-log"); W.__lt0 = lg ? lg.scrollTop : 0;
    const sh = document.querySelector(".sheet.asks"); W.__t0 = sh.getBoundingClientRect().top; W.__y0 = null;
    let last = performance.now(); const f = t => { W.__fr.push(t - last); last = t; W.__sy = Math.max(W.__sy, Math.abs(scrollY - W.__sy0)); const l2 = document.querySelector(".ask-log"); if (l2 && W.__fy) W.__ls = Math.max(W.__ls, Math.abs(l2.scrollTop - W.__lt0)); if (W.__on) requestAnimationFrame(f); }; requestAnimationFrame(f);
    // after the app's own touchmove (window bubble runs last), at the next frame: where is the sheet vs the finger
    addEventListener("touchmove", e => { const fy = e.touches[0].clientY; if (W.__y0 == null) W.__y0 = fy; W.__fy = fy;
      requestAnimationFrame(() => { if (!W.__on) return; const s = document.querySelector(".back .sheet"); if (s) W.__lag.push({f: W.__fy - W.__y0, s: s.getBoundingClientRect().top - W.__t0}); }); }, {passive: true});
    addEventListener("touchend", () => { const s = document.querySelector(".back .sheet"); W.__st = s ? s.getBoundingClientRect().top - W.__t0 : -1; }, {capture: true, once: true});
    addEventListener("touchend", () => { W.__end = performance.now(); W.__kb = 0; document.addEventListener("focusout", () => { if (!W.__kb) W.__kb = performance.now(); }, {once: true}); const mo = new MutationObserver(() => { if (!document.querySelector(".back")){ W.__gone = performance.now(); mo.disconnect(); } }); mo.observe(document.body, {childList: true}); }, {once: true}); });
  const x = 195, pt = yy => [{x, y: yy, id: 1, radiusX: 4, radiusY: 4, force: 1}];
  await cdp.send("Input.dispatchTouchEvent", {type: "touchStart", touchPoints: pt(y)}); await sleep(gap);
  for (let i = 1; i <= n; i++){ await cdp.send("Input.dispatchTouchEvent", {type: "touchMove", touchPoints: pt(y + dist * i / n)}); if (i < n) await sleep(gap); }
  await cdp.send("Input.dispatchTouchEvent", {type: "touchEnd", touchPoints: []});   // lifted right after the last move, as in a flick
  await p.waitForFunction(() => window.__gone || performance.now() - window.__end > 1200, null, {timeout: 5000}).catch(() => {});
  return p.evaluate(() => { const st = window.__st; const W = window; W.__on = false; const f = W.__fr.slice(2), s = [...f].sort((a, b) => a - b), lag = W.__lag.slice(1).map(x => Math.max(0, x.f - x.s));
    return {frames: f.length, p95: Math.round(s[Math.floor(s.length * .95)] || 0), slow: Math.round(100 * f.filter(x => x > 34).length / Math.max(1, f.length)),
      lag: lag.length ? Math.round(lag.reduce((a, b) => a + b, 0) / lag.length) : -1, moved: Math.round(st), page: Math.round(W.__sy), list: Math.round(W.__ls), kb: W.__kb ? Math.round(W.__kb - W.__end) : (document.activeElement && document.activeElement.id === "ask-q" ? -1 : 0), closed: W.__gone ? Math.round(W.__gone - W.__end) : -1, open: !!document.querySelector(".back:not(.out) .sheet.asks")}; });
}
const R = {runs: []}; let bad = 0; const fail = m => { console.log("FAIL " + m); bad++; };
{ const {ctx, p, cdp, errs} = await open("dark"); await cdp.send("Emulation.setCPUThrottlingRate", {rate: 4});
  const hdr = async () => p.evaluate(() => { const r = document.querySelector(".sheet.asks .ask-h").getBoundingClientRect(); return Math.round(r.top + r.height / 2); });
  for (let i = 0; i < 3; i++){ await openSheet(p, false); R.runs.push(await drag(p, cdp, await hdr(), 320, 20, 16)); await p.waitForTimeout(400); }
  await openSheet(p, false); R.flick = await drag(p, cdp, await hdr(), 120, 4, 16); await p.waitForTimeout(400);
  await openSheet(p, false); R.short = await drag(p, cdp, await hdr(), 40, 8, 40); await p.waitForTimeout(500);
  R.shortOpen = await p.evaluate(() => !!document.querySelector(".back:not(.out) .sheet.asks") && !document.querySelector(".sheet.asks").style.transform.match(/[1-9]/));
  await p.evaluate(() => document.querySelector('[data-act="askclose"]')?.click()); await p.waitForTimeout(500);
  await openSheet(p, true); const ly = await p.evaluate(() => { const l = document.querySelector(".ask-log"), r = l.getBoundingClientRect(); return {y: Math.round(r.top + 30), top: l.scrollTop}; });
  R.list = await drag(p, cdp, ly.y, 200, 12, 16); R.list.scrolledFrom = ly.top; R.list.scrolledTo = await p.evaluate(() => document.querySelector(".ask-log")?.scrollTop ?? -1);
  R.errors = errs; await ctx.close(); }
// Pending replies must leave the existing composer focused and preserve a follow-up draft.
{
  const {ctx, p, errs} = await open("dark");
  let finish;
  const waiting = new Promise(resolve => { finish = resolve; });
  await p.route("**/api/ask", async route => {
    await waiting;
    await route.fulfill({json: {answer: "Fixture coach response"}});
  });
  try {
    await openSheet(p, false);
    const input = p.locator("#ask-q");
    await p.evaluate(() => { window.__coachComposer = document.activeElement; });
    await input.fill("First question");
    const requested = p.waitForRequest("**/api/ask");
    await input.press("Enter");
    await requested;
    const composerStayed = () => p.evaluate(() =>
      document.activeElement === window.__coachComposer && document.activeElement.id === "ask-q");
    if (!(await composerStayed())) fail("sending a message replaced or blurred the composer");
    await input.fill("Follow-up draft");
    finish();
    await p.getByText("Fixture coach response", {exact: true}).waitFor();
    if (!(await composerStayed()) || await input.inputValue() !== "Follow-up draft") fail("a reply replaced the focused composer or cleared the draft");
    if (errs.length) fail("coach reply page errors: " + errs.join(" | "));
  } finally { finish(); await ctx.close(); }
}
if (process.env.SHOTS){ fs.mkdirSync(process.env.SHOTS, {recursive: true});
  for (const t of ["dark", "light"]){ const {ctx, p} = await open(t); await openSheet(p, true); await p.evaluate(() => document.activeElement.blur()); await p.waitForTimeout(400); await p.screenshot({path: path.join(process.env.SHOTS, t + ".png")}); await ctx.close(); } }
await b.close(); srv.close();
const med = k => R.runs.map(x => x[k]).sort((a, b) => a - b)[1];
R.sum = {slow: med("slow"), p95: med("p95"), lag: med("lag"), closed: med("closed"), kb: med("kb")};
if (process.env.JSON) console.log(JSON.stringify(R, null, 1));
console.log("Pull down 320 px: frames over 34 ms " + R.sum.slow + "%, p95 " + R.sum.p95 + " ms, sheet trails the finger by " + R.sum.lag + " px, release to closed " + R.sum.closed + " ms, keyboard told to close after " + R.sum.kb + " ms");
console.log("Quick 120 px flick: " + (R.flick.closed >= 0 ? "closed in " + R.flick.closed + " ms" : "stayed open") + "; short slow pull: " + (R.shortOpen ? "sprang back" : "closed"));
console.log("Pull inside a scrolled message list: sheet moved " + R.list.moved + " px, list scrollTop " + R.list.scrolledFrom + " -> " + R.list.scrolledTo);
if (R.errors.length) fail("page errors: " + R.errors.join(" | "));
// ceilings (4x slower CPU, headless): the sheet keeps up with the finger and closes within ~300 ms of letting go
if (R.sum.closed < 0 || R.sum.closed > 320) fail("release to closed " + R.sum.closed + " ms (ceiling 320)");
if (R.sum.kb < 0 || R.sum.kb > 60) fail("the keyboard stays up " + R.sum.kb + " ms after letting go (ceiling 60): it should go down with the sheet");
if (R.sum.lag > 24) fail("sheet trails the finger by " + R.sum.lag + " px (ceiling 24)");
if (R.sum.slow > 20) fail(R.sum.slow + "% of drag frames over 34 ms (ceiling 20%)");
if (R.flick.closed < 0 || R.flick.closed > 320) fail("a quick flick did not close the sheet promptly (" + R.flick.closed + " ms)");
if (!R.shortOpen) fail("a short slow pull closed the sheet instead of springing back");
const nat = R.runs.concat(R.flick).reduce((m, x) => Math.max(m, x.page, x.list), 0); R.sum.native = nat;
if (nat > 2) fail("the page or the message list scrolled under a pull on the sheet (" + nat + " px): the browser and the drag fought over the gesture");
if (R.list.moved > 4) fail("a pull inside a scrolled message list moved the sheet (" + R.list.moved + " px)");
console.log(bad ? bad + " failed" : "coach swipe ok"); process.exit(bad ? 1 : 0);
