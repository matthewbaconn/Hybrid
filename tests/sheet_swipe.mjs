// Swipe down on an ordinary sheet (Matthew, Dec 11, 2026, TestFlight build 3: "some of the swipe downs look and feel glitchy like
// laggy"). Serves this checkout, mocks the API in the browser (a made-up member, no live data), emulates a phone with touch and
// the CPU slowed 4x, opens the Add food sheet and pulls it down with real touch events (CDP) WHILE it is still rising.
// Checks: the sheet never jumps back up or snaps to the top when the pull starts mid-rise (it carries on from where it is),
// it is drawn at the finger's spot in the same event (no frame behind), a tap leaves its GPU layer alone (no layer made and
// dropped per tap), a slow pull past a quarter closes it and a short one springs back. node tests/sheet_swipe.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(process.env.ROOT || path.join(path.dirname(new URL(import.meta.url).pathname), ".."));
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = +process.env.PORT || 8096;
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
let bad = 0; const fail = m => { console.log("FAIL " + m); bad++; }, ok = m => console.log("ok   " + m);
const {ctx, p, cdp, errs} = await open("dark"); await cdp.send("Emulation.setCPUThrottlingRate", {rate: 4});
const x = 195, pt = yy => [{x, y: yy, id: 1, radiusX: 4, radiusY: 4, force: 1}];
async function openFood(){
  await p.evaluate(() => { const k = document.createElement("button"); k.dataset.act = "faddopen"; k.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0"; document.body.appendChild(k); k.click(); k.remove(); });
  await p.waitForSelector(".back:not(.out) > .sheet.fadd", {timeout: 5000});
}
const top = () => p.evaluate(() => { const s = document.querySelector(".back:not(.out) > .sheet"); return s ? Math.round(s.getBoundingClientRect().top * 10) / 10 : null; });
// 1) pull while it is still rising
// Dec 11: on a slow CI machine the sheet rose another ~80 px between measuring the finger's spot and touching down, so the
// finger landed on the meal-type SELECT (which a pull rightly ignores) and the test failed though the app was fine. Slow the
// page's animations for the instant between measuring and touching, then let the rise carry on at full speed under the finger.
await cdp.send("Animation.enable");
await openFood(); await p.waitForTimeout(40); await cdp.send("Animation.setPlaybackRate", {playbackRate: 0.02});
if (+process.env.SS_DELAY) await sleep(+process.env.SS_DELAY);   // test-only: mimic a slow machine's gap
const g = await p.evaluate(() => { const s = document.querySelector(".back:not(.out) > .sheet"); s.scrollTop = 0; const r = s.getBoundingClientRect(); const y = Math.round(Math.max(r.top, 0) + 14); return {y, rising: s.getAnimations().length > 0}; });
await p.evaluate(() => { window.__tops = []; window.__same = []; addEventListener("touchmove", e => { const s = document.querySelector(".back:not(.out) > .sheet"); if (s) window.__same.push(s.style.transform); }, {passive: true}); });
if (+process.env.SS_DELAY) await sleep(+process.env.SS_DELAY);
await cdp.send("Input.dispatchTouchEvent", {type: "touchStart", touchPoints: pt(g.y)}); await cdp.send("Animation.setPlaybackRate", {playbackRate: 1});
const tops = [await top()], took = [false];
for (let i = 1; i <= 14; i++){ await cdp.send("Input.dispatchTouchEvent", {type: "touchMove", touchPoints: pt(g.y + 12 * i)}); tops.push(await top());
  took.push(await p.evaluate(() => /translate3d/.test(document.querySelector(".back:not(.out) > .sheet")?.style.transform || ""))); }
const same = await p.evaluate(() => window.__same);
const k = took.indexOf(true);   // the move where the pull took the sheet over (after the 8 px slop)
let up = 0; if (k > 0) for (let i = k + 1; i < tops.length; i++) up = Math.max(up, tops[i - 1] - tops[i]);
console.log("rising at the pull: " + g.rising + "; pull took over at move " + k + "; sheet top through the pull: " + tops.join(", "));
if (!g.rising) console.log("note: the open animation had already ended (slow machine); the mid-rise check is weaker");
if (k < 0) fail("the pull never took the sheet over");
if (up > 1) fail("the sheet moved back UP " + Math.round(up) + " px after the pull took over (it should follow the finger from where it was)"); else ok("once the pull takes over, the sheet only moves down with the finger, even mid-rise");
const exp = tops[k] + 12 * (tops.length - 1 - k), endTop = tops[tops.length - 1];
if (Math.abs(endTop - exp) > 3) fail("the sheet ended " + Math.round(endTop - exp) + " px from where the finger put it (it lost or gained ground mid-rise)"); else ok("the sheet keeps exactly the finger's distance from the takeover on");
const lastT = same.filter(Boolean).pop() || "";
if (!/translate3d\(0(px)?, ?[1-9]/.test(lastT)) fail("the touchmove did not move the sheet in the same event (" + lastT + ")"); else ok("the sheet moves in the same touchmove as the finger");
await cdp.send("Input.dispatchTouchEvent", {type: "touchEnd", touchPoints: []});
await p.waitForFunction(() => !document.querySelector(".back:not(.out) > .sheet.fadd"), null, {timeout: 3000}).then(() => ok("a pull past a quarter closed it"), () => fail("a long pull did not close the sheet"));
await p.waitForTimeout(400);
// 2) a tap keeps the sheet's layer; a short pull springs back
await openFood(); await p.waitForTimeout(700);
const y2 = await p.evaluate(() => { const s = document.querySelector(".back:not(.out) > .sheet"); return Math.round(s.getBoundingClientRect().top + 14); });
await cdp.send("Input.dispatchTouchEvent", {type: "touchStart", touchPoints: pt(y2)}); await cdp.send("Input.dispatchTouchEvent", {type: "touchEnd", touchPoints: []});
await cdp.send("Input.dispatchTouchEvent", {type: "touchStart", touchPoints: pt(y2)}); await cdp.send("Input.dispatchTouchEvent", {type: "touchEnd", touchPoints: []});
const wc = await p.evaluate(() => { const s = document.querySelector(".back:not(.out) > .sheet"); return s ? getComputedStyle(s).willChange : "gone"; });
if (!/transform/.test(wc)) fail("after a tap the sheet dropped its GPU layer (will-change " + wc + "): it would be made again on the next touch"); else ok("taps keep the sheet's GPU layer (no flicker per tap)");
await cdp.send("Input.dispatchTouchEvent", {type: "touchStart", touchPoints: pt(y2)});
for (let i = 1; i <= 6; i++){ await cdp.send("Input.dispatchTouchEvent", {type: "touchMove", touchPoints: pt(y2 + 6 * i)}); await new Promise(r => setTimeout(r, 40)); }
await new Promise(r => setTimeout(r, 120)); await cdp.send("Input.dispatchTouchEvent", {type: "touchEnd", touchPoints: []}); await p.waitForTimeout(600);
const back = await p.evaluate(() => { const s = document.querySelector(".back:not(.out) > .sheet.fadd"); return s ? s.style.transform || "none" : null; });
if (back === null) fail("a short slow pull closed the sheet"); else if (/[1-9]/.test(back)) fail("a short pull left the sheet moved (" + back + ")"); else ok("a short slow pull springs back");
if (errs.length) fail("page errors: " + errs.join(" | ")); else ok("no page errors");
await ctx.close(); await b.close(); srv.close();
console.log(bad ? bad + " failed" : "sheet swipe: all checks pass"); process.exit(bad ? 1 : 0);
