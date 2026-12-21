// App speed (Matthew, Dec 7, 2026: "is there a way to make the [app] like 60fps or something because it just feels a little
// sluggish/laggy ... i mean the app not the site"). Serves this checkout, mocks the API in the browser (a made-up member with
// ten weeks of workouts, no live data), emulates an iPhone-sized phone with the CPU slowed 4x, and times:
//  - a tap to the new screen's first frame ("shown") and to the end of its fade ("settled") for the tab bar, a workout
//    sheet, the coach bar and checking off a workout;
//  - frames while scrolling Today, Plan and Progress (share of frames over 34 ms);
//  - long tasks (>50 ms) and the first render after a cold start.
// It fails if a tap takes longer than a generous ceiling, so a later change can't quietly make the app slow again.
//   node tests/app_speed.mjs            (JSON=1 prints the raw numbers; ROOT=<checkout> times another copy)
// Digging in: PROFILE=<file> writes the busiest functions during the tab taps, TRACE=<file> the browser's own time per step
// (style, layout, paint), XCSS="<css>" / XJS="<js>" try a change without editing the app; DEBUG=<file> logs progress.
// Headless Chromium is not iPhone Safari: treat the numbers as relative (before vs after), not as what a phone shows.
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(process.env.ROOT || path.join(path.dirname(new URL(import.meta.url).pathname), ".."));
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8093;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
await import(path.join(root, "plan.js")); const HP = globalThis.HP, mon = HP.mondayOf(today);
// a half-marathon member ten weeks in, every past run logged (Garmin), two lifts a week
const prof = {name: "Casey", goal: "half", raceDate: HP.addDays(mon, 7 * 6 + 6), days: [0, 1, 3, 5, 6], longDay: 6, weekly: 25, longest: 9, prDist: "10k", prSec: 3000,
  lifts: 2, liftExp: "Some", weight: 160, goalWeight: 155, start: HP.addDays(mon, -70), built: HP.addDays(mon, -70), pv: 2, age: 30};
const pl = HP.buildPlan(prof, today), acts = [], done = []; let n = 0;
for (const w of pl.weeks) for (const d of w.days){ if (d.date >= today) continue; d.sessions.forEach((s, i) => {
  if (s.type === "lift") acts.push({id: "l" + n++, source: "manual", date: d.date, type: "lift", name: s.title, minutes: 50});
  else if (s.type !== "rest"){ const mi = s.mi || 4; acts.push({id: "g" + n++, source: "garmin", date: d.date, start_local: d.date + "T06:40:00", type: "run", name: s.title || "Run", mi, minutes: Math.round(mi * 9.5), avg_hr: 148, rpe: 5}); }
  done.push(d.date + ":" + i); }); }
const ME = {user: {id: "u1", name: "Casey Runner", email: "casey@example.com", terms_at: "2026-11-01T10:00:00Z", created: prof.built}, profile: prof, activities: acts, done, features: {ask: true}, coach: true,
  strava: {available: true, connected: false}, garmin: {available: true, connected: true}, settings: {tz: "America/New_York", ai: "on"}};

const b = await chromium.launch();
async function open(sw){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 3, isMobile: true, hasTouch: true, serviceWorkers: sw ? "allow" : "block"});
  await ctx.addInitScript(ids => { try { localStorage.setItem("hy-actpop", ids); localStorage.setItem("hp-token", "speed"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now()));
    localStorage.setItem("hy-ftour", "1"); } catch(e){}
    window.__lt = []; try { new PerformanceObserver(l => l.getEntries().forEach(e => window.__lt.push({at: e.startTime, ms: e.duration}))).observe({type: "longtask", buffered: true}); } catch(e){} }, JSON.stringify(acts.map(a => a.id)));
  if (process.env.XCSS || process.env.XJS) await ctx.addInitScript(([c, j]) => { if (j) (0, eval)(j); if (c) document.addEventListener("DOMContentLoaded", () => { const st = document.createElement("style"); st.textContent = c; document.head.appendChild(st); }); }, [process.env.XCSS || "", process.env.XJS || ""]);
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()); return r.fulfill({json: u.pathname === "/api/me" ? ME : {ok: true}}); });
  const cdp = await ctx.newCDPSession(p); await cdp.send("Emulation.setCPUThrottlingRate", {rate: 4});
  return {ctx, p, cdp, errs};
}
// first frame with the app's Today on it, from navigation start
const coldStart = p => p.evaluate(() => new Promise(res => { const f = () => { if (document.querySelector("#app .view:not(.skl)")) requestAnimationFrame(() => res(performance.now())); else requestAnimationFrame(f); }; f(); }));
// tap something; "shown" = first frame after the screen changed, "settled" = the cross-fade (if any) has finished
async function tap(p, sel, until){
  return p.evaluate(async ([sel, until]) => {
    const el = document.querySelector(sel); if (!el) return {err: "missing " + sel};
    let vt = null; const o = document.startViewTransition; if (o) document.startViewTransition = function(...a){ vt = o.apply(document, a); return vt; };
    const lt0 = window.__lt.length, t0 = performance.now(); el.click();
    const shown = await new Promise(res => { let hit = false; const mo = until ? null : new MutationObserver(() => { hit = true; mo.disconnect(); }); if (mo) mo.observe(document.body, {childList: true, subtree: true, attributes: true});
      const f = () => { if (until ? document.querySelector(until) : hit) requestAnimationFrame(() => res(performance.now() - t0)); else if (performance.now() - t0 > 4000) res(-1); else requestAnimationFrame(f); }; f(); });
    if (shown < 0) return {err: "never showed " + (until || "a change")};
    if (vt) await vt.finished.catch(() => {}); await new Promise(r => requestAnimationFrame(() => r()));
    const settled = performance.now() - t0; if (o) document.startViewTransition = o;
    return {shown: Math.round(shown), settled: Math.round(settled), long: Math.round(window.__lt.slice(lt0).reduce((s, x) => s + x.ms, 0))};
  }, [sel, until]);
}
async function scroll(p, cdp){
  await p.evaluate(() => { window.scrollTo(0, 0); window.__fr = []; window.__on = true; let last = performance.now(); const f = t => { window.__fr.push(t - last); last = t; if (window.__on) requestAnimationFrame(f); }; requestAnimationFrame(f); });
  await cdp.send("Input.synthesizeScrollGesture", {x: 195, y: 600, yDistance: -1600, speed: 1400, gestureSourceType: "touch", repeatCount: 1});
  await cdp.send("Input.synthesizeScrollGesture", {x: 195, y: 300, yDistance: 1600, speed: 1400, gestureSourceType: "touch", repeatCount: 1});
  return p.evaluate(() => { window.__on = false; const f = window.__fr.slice(2), s = [...f].sort((a, b) => a - b);
    return {frames: f.length, p50: Math.round(s[Math.floor(s.length / 2)] || 0), p95: Math.round(s[Math.floor(s.length * .95)] || 0), slow: f.filter(x => x > 34).length, pctSlow: Math.round(100 * f.filter(x => x > 34).length / Math.max(1, f.length))}; });
}
const R = {}, log = m => process.env.DEBUG && fs.appendFileSync(process.env.DEBUG, new Date().toISOString().slice(11, 19) + " " + m + "\n");
// cold start, no service worker, then with the worker's cache (second load)
log("cold"); R.coldRuns = [];
for (let i = 0; i < 3; i++){ const {ctx, p} = await open(false); await p.goto("http://localhost:" + PORT + "/"); const t = await coldStart(p);
  const fcp = await p.evaluate(() => (performance.getEntriesByName("first-contentful-paint")[0] || {}).startTime || 0), lt = await p.evaluate(() => window.__lt.filter(x => x.at < 4000).reduce((s, x) => s + x.ms, 0));
  R.coldRuns.push({today: Math.round(t), fcp: Math.round(fcp), long: Math.round(lt)}); if (!i) R.nodesToday = await p.evaluate(() => document.querySelectorAll("*").length); await ctx.close(); }
{ const m = k => R.coldRuns.map(x => x[k]).sort((a, b) => a - b)[1]; R.cold = m("today"); R.coldFcp = m("fcp"); R.coldLong = m("long"); }
log("warm"); { const {ctx, p} = await open(true); await p.goto("http://localhost:" + PORT + "/"); await p.waitForTimeout(2500); await p.evaluate(() => navigator.serviceWorker && navigator.serviceWorker.ready);
  await p.goto("http://localhost:" + PORT + "/"); R.warm = Math.round(await coldStart(p)); await ctx.close(); }
log("taps"); const {ctx, p, cdp, errs} = await open(false);
await p.goto("http://localhost:" + PORT + "/"); await coldStart(p); await p.waitForTimeout(1500);
const T = (t) => `#tabbar [data-tab="${t}"]`, cur = t => `#tabbar [data-tab="${t}"][aria-current="page"]`;
const steps = [["Plan", T("plan"), "#app .view .weekhead, #app .view [id^='d-']"], ["Progress", T("training"), "#app .view .pa-seg"], ["Activities", T("activities"), cur("activities")],
  ["More", T("more"), cur("more")], ["Today", T("today"), "#app .view .tdy, " + cur("today")]];
R.taps = {}; R.nodes = {};
if (process.env.TRACE){ await b.startTracing(p, {categories: ["devtools.timeline", "disabled-by-default-devtools.timeline"]}); }
if (process.env.PROFILE){ await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", {interval: 200}); await cdp.send("Profiler.start"); }
for (let round = 0; round < 3; round++) for (const [name, sel, until] of steps){
  await p.waitForTimeout(400); log(name); const r = await tap(p, sel, until); (R.taps["Tab: " + name] ||= []).push(r);
  if (round === 0) R.nodes[name] = await p.evaluate(() => document.querySelectorAll("#app *").length); }
if (process.env.TRACE){ const buf = await b.stopTracing(), ev = JSON.parse(buf.toString()).traceEvents, agg = {};
  ev.filter(e => e.ph === "X" && e.dur).forEach(e => { agg[e.name] = (agg[e.name] || 0) + e.dur / 1000; });
  fs.writeFileSync(process.env.TRACE, Object.entries(agg).sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, v]) => v.toFixed(1).padStart(9) + " ms  " + k).join("\n")); }
if (process.env.PROFILE){ const {profile} = await cdp.send("Profiler.stop"); const self = {}, byId = new Map(profile.nodes.map(x => [x.id, x])), dt = profile.timeDeltas;
  profile.samples.forEach((id, i) => { const nd = byId.get(id), k = nd.callFrame.functionName + " " + nd.callFrame.url.split("/").pop() + ":" + nd.callFrame.lineNumber; self[k] = (self[k] || 0) + (dt[i] || 0) / 1000; });
  fs.writeFileSync(process.env.PROFILE, Object.entries(self).sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, v]) => v.toFixed(1).padStart(8) + " ms  " + k).join("\n")); }
// a workout sheet (Today's session card), the coach bar, checking off today's first workout
for (let i = 0; i < 3; i++){
  await p.waitForTimeout(400); log("coach " + i); (R.taps["Open coach bar"] ||= []).push(await tap(p, "#askbar", ".sheet.asks, .sheet.asks-out")); await p.evaluate(() => document.querySelector('[data-act="askclose"]')?.click()); await p.waitForTimeout(400);
  const sess = await p.$('#app [data-act="go"][data-scr="session"], #app [data-scr="session"]');
  if (sess){ (R.taps["Open workout"] ||= []).push(await tap(p, '#app [data-scr="session"]', '.scrbar')); await p.waitForTimeout(300); await p.evaluate(() => document.querySelector('.scrbar [data-act="back"]')?.click()); await p.waitForTimeout(500); }
  if (await p.$('#app [data-act="done"]')){ (R.taps["Check off workout"] ||= []).push(await tap(p, '#app [data-act="done"]', null)); await p.waitForTimeout(600);
    await p.evaluate(() => { document.querySelector(".back")?.click(); }); await p.waitForTimeout(300);
    if (i < 2) await p.evaluate(() => document.querySelector('#app [data-act="done"]')?.click()); await p.waitForTimeout(400); await p.evaluate(() => document.querySelector(".back")?.click()); }
}
// scrolling
log("scroll");
await p.evaluate(() => document.querySelector('#tabbar [data-tab="today"]').click()); await p.waitForTimeout(800); R.scroll = {Today: await scroll(p, cdp)};
await p.evaluate(() => document.querySelector('#tabbar [data-tab="plan"]').click()); await p.waitForTimeout(800); R.scroll.Plan = await scroll(p, cdp);
await p.evaluate(() => document.querySelector('#tabbar [data-tab="training"]').click()); await p.waitForTimeout(800); R.scroll.Progress = await scroll(p, cdp);
R.errors = errs;
await b.close(); srv.close();
const med = a => { const s = a.map(x => x).sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const sum = {}; for (const k in R.taps){ const a = R.taps[k].filter(x => !x.err); if (!a.length){ sum[k] = R.taps[k][0]; continue; } sum[k] = {shown: med(a.map(x => x.shown)), settled: med(a.map(x => x.settled)), long: med(a.map(x => x.long))}; }
if (process.env.JSON) console.log(JSON.stringify({...R, sum}, null, 1));
console.log("Cold start: first paint " + R.coldFcp + " ms, Today on screen " + R.cold + " ms (" + R.coldLong + " ms long tasks); with the service worker: " + R.warm + " ms; DOM nodes " + R.nodesToday);
for (const k in sum) console.log((k + ":").padEnd(20) + " shown " + sum[k].shown + " ms, settled " + sum[k].settled + " ms, long tasks " + sum[k].long + " ms" + (sum[k].err ? " " + sum[k].err : ""));
for (const k in R.scroll) console.log(("Scroll " + k + ":").padEnd(20) + " " + R.scroll[k].frames + " frames, median " + R.scroll[k].p50 + " ms, p95 " + R.scroll[k].p95 + " ms, over 34 ms: " + R.scroll[k].pctSlow + "%");
console.log("DOM nodes per screen: " + JSON.stringify(R.nodes));
let bad = errs.length; if (errs.length) console.log("FAIL page errors: " + errs.join(" | "));
// generous ceilings (4x slower CPU): a tab or a sheet shows within 600 ms and answers taps again within 300 ms (before Dec 7 a
// view transition held every screen change for 330-520 ms)
for (const k in sum){ if (sum[k].err){ console.log("FAIL " + k + ": " + sum[k].err); bad++; continue; }
  if (sum[k].shown > 600){ console.log("FAIL " + k + " took " + sum[k].shown + " ms to show (ceiling 600)"); bad++; }
  if (sum[k].settled > 300){ console.log("FAIL " + k + " blocked taps for " + sum[k].settled + " ms (ceiling 300)"); bad++; } }
console.log(bad ? bad + " failed" : "app speed ok"); process.exit(bad ? 1 : 0);
