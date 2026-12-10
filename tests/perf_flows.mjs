// Smoothness measurements (perf pass, Dec 10, 2026). Mocked signed-in app on an iPhone-ish viewport with 4x CPU throttling.
// Per flow, 3 runs, medians: long tasks (>50ms: count/total/max), dropped frames (rAF delta >25ms) + p95 frame ms in the flow window,
// tap-to-next-paint latency (click to the second rAF), layout shifts (CLS).
// Run: node tests/perf_flows.mjs   FLOWS=cold,today,plan  RUNS=3  OUT=perf.json  node tests/perf_flows.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = +(process.env.PORT || 8161);
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(process.env.ROOT || root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const dw = d => (new Date(d + "T12:00:00").getDay() + 6) % 7, monday = add(today, -dw(today));
const allDays = [0, 1, 2, 3, 4, 5, 6].filter(d => d !== dw(add(today, 1)));
const prof = {name: "Casey", goal: "half", raceDate: add(monday, 7 * 14 + 6), weekly: 20, longest: 8, prDist: "none", days: allDays, longDay: dw(add(today, 2)), lifts: 0, liftExp: "Some", weight: 170, start: add(monday, -14), built: add(monday, -14), pv: 2};
const me = {user: {id: "u1", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z"}, profile: prof, activities: [], done: [add(today, -9) + "-0"], features: {},
  strava: {available: true, connected: false}, garmin: {available: true, connected: false}, push: {key: "", devices: 0}};
const FLOWS = (process.env.FLOWS || "cold,today,plan,planswipe,session,food,settings,sheet,tabs,scrollplan,scrolltoday").split(",");
const RUNS = +(process.env.RUNS || 3);
const med = a => { const s = a.filter(x => x != null).sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const b = await chromium.launch({args: ["--no-sandbox"]});

// in-page probes: long tasks, layout shifts, frame times (started/stopped by the flow)
const INIT = () => {
  window.__lt = []; window.__cls = 0; window.__fr = []; window.__run = false; window.__tap = [];
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lt.push(e.duration); }).observe({type: "longtask", buffered: true}); } catch (e) {}
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({type: "layout-shift", buffered: true}); } catch (e) {}
  let last = 0;
  const tick = t => { if (window.__run){ if (last) window.__fr.push(t - last); last = t; } else last = 0; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  // tap latency: from the click event to the second frame after it
  addEventListener("click", () => { const t0 = performance.now(); requestAnimationFrame(() => requestAnimationFrame(() => window.__tap.push(performance.now() - t0))); }, true);
};
async function open(){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"});
  const p = await ctx.newPage();
  await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ck-" + new Date().toISOString().slice(0, 10), "1"); } catch(e){} });
  await ctx.addInitScript(INIT);
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()).pathname;
    return r.fulfill({json: u === "/api/me" ? me : u === "/api/founding" ? {left: 80, max: 100, members: 20} : {ok: true}}); });
  const cdp = await ctx.newCDPSession(p);
  return {p, ctx, cdp};
}
const throttle = (cdp, rate) => cdp.send("Emulation.setCPUThrottlingRate", {rate});
const start = p => p.evaluate(() => { window.__lt.length = 0; window.__cls = 0; window.__fr.length = 0; window.__tap.length = 0; window.__run = true; });
const stop = async p => { await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); return p.evaluate(() => { window.__run = false;
  const f = window.__fr.slice().sort((a, b) => a - b), lt = window.__lt;
  return {lt: lt.filter(x => x > 50).length, ltTotal: lt.reduce((a, x) => a + (x > 50 ? x : 0), 0), ltMax: lt.reduce((a, x) => Math.max(a, x), 0),
    dropped: window.__fr.filter(x => x > 25).length, p95: f.length ? f[Math.floor(f.length * .95)] : 0, frames: f.length, tap: window.__tap.length ? Math.max(...window.__tap) : null, cls: window.__cls}; }); };
const swipe = async (cdp, x0, y0, x1, y1, steps = 14, ms = 12) => {
  await cdp.send("Input.dispatchTouchEvent", {type: "touchStart", touchPoints: [{x: x0, y: y0}]});
  for (let i = 1; i <= steps; i++){ await new Promise(r => setTimeout(r, ms)); await cdp.send("Input.dispatchTouchEvent", {type: "touchMove", touchPoints: [{x: x0 + (x1 - x0) * i / steps, y: y0 + (y1 - y0) * i / steps}]}); }
  await cdp.send("Input.dispatchTouchEvent", {type: "touchEnd", touchPoints: []});
};
const settle = (p, ms = 700) => p.waitForTimeout(ms);
const tab = async (p, t) => { await p.tap('#tabbar [data-tab="' + t + '"]'); await p.waitForTimeout(80); };
async function ready(p){ await p.waitForSelector("#tabbar:not([hidden])", {timeout: 20000}); await p.waitForFunction(() => !document.querySelector("#splash:not(.out)"), null, {timeout: 15000}).catch(() => {}); await p.waitForTimeout(1200); }

const flows = {
  async cold(){   // fresh context: navigate to tabbar visible; measure from navigation start
    const {p, ctx, cdp} = await open(); await throttle(cdp, 4);
    const t0 = Date.now(); await p.goto("http://localhost:" + PORT + "/"); await p.waitForSelector("#tabbar:not([hidden])", {timeout: 30000}); const tti = Date.now() - t0;
    await p.waitForTimeout(1500);
    const r = await p.evaluate(() => ({lt: __lt.filter(x => x > 50).length, ltTotal: __lt.reduce((a, x) => a + (x > 50 ? x : 0), 0), ltMax: Math.max(0, ...__lt), cls: __cls, dropped: 0, p95: 0, tap: null}));
    r.tti = tti; await ctx.close(); return r; },
  async today(){ const {p, ctx, cdp} = await open(); await p.goto("http://localhost:" + PORT + "/"); await ready(p); await tab(p, "plan"); await settle(p); await throttle(cdp, 4);
    await start(p); await p.tap('#tabbar [data-tab="today"]'); await settle(p, 1200); const r = await stop(p); await ctx.close(); return r; },
  async plan(){ const {p, ctx, cdp} = await open(); await p.goto("http://localhost:" + PORT + "/"); await ready(p); await throttle(cdp, 4);
    await start(p); await p.tap('#tabbar [data-tab="plan"]'); await settle(p, 1200); const r = await stop(p); await ctx.close(); return r; },
  async planswipe(){ const {p, ctx, cdp} = await open(); await p.goto("http://localhost:" + PORT + "/"); await ready(p); await tab(p, "plan"); await settle(p); await throttle(cdp, 4);
    const y = await p.evaluate(() => { const e = document.querySelector(".wkrow, .weekrow, .wk-row, [class*=week]"); const r = e && e.getBoundingClientRect(); return r && r.height ? r.top + r.height / 2 : 160; });
    await start(p); await swipe(cdp, 330, y, 60, y); await settle(p, 800); await swipe(cdp, 60, y, 330, y); await settle(p, 800); const r = await stop(p); await ctx.close(); return r; },
  async session(){ const {p, ctx, cdp} = await open(); await p.goto("http://localhost:" + PORT + "/"); await ready(p); await tab(p, "plan"); await settle(p); await throttle(cdp, 4);
    const sel = '[data-act="goday"].now';   // a day with a workout in it: opens that day's detail
    await start(p); await p.tap(sel); await settle(p, 1000); const r = await stop(p); r.sel = sel; await ctx.close(); return r; },
  async probe(){ const {p, ctx} = await open(); await p.goto("http://localhost:" + PORT + "/"); await ready(p); await tab(p, "plan"); await settle(p);   // lists what is tappable on Plan (to pick the session selector)
    console.log(await p.evaluate(() => [...document.querySelectorAll("[data-act]")].filter(x => x.offsetHeight).map(x => x.dataset.act + ":" + x.className).map(s => s.split(":")[0]).filter((v, i, a) => a.indexOf(v) === i).join(" | "))); await ctx.close(); return {}; },
  async prof(){ const {p, ctx, cdp} = await open(); const cold = !!process.env.COLD; if (!cold){ await p.goto("http://localhost:" + PORT + "/"); await ready(p); await tab(p, "plan"); await settle(p); } await throttle(cdp, 4);   // COLD=1: profile the load, else tab switches: top self-time functions (find what a long task is made of)
    await cdp.send("Profiler.enable"); await cdp.send("Profiler.start");
    if (cold){ await p.goto("http://localhost:" + PORT + "/"); await ready(p); }
    else for (const t of ["today", "plan", "food", "today"]){ await p.tap('#tabbar [data-tab="' + t + '"]'); await p.waitForTimeout(600); }
    const {profile} = await cdp.send("Profiler.stop"), self = {}, dt = profile.timeDeltas, byId = {}; profile.nodes.forEach(n => byId[n.id] = n);
    profile.samples.forEach((id, i) => { const f = byId[id].callFrame, k = f.functionName + " " + f.url.split("/").pop() + ":" + f.lineNumber; self[k] = (self[k] || 0) + dt[i] / 1000; });
    console.log(Object.entries(self).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => v.toFixed(0) + "ms " + k).join("\n")); await ctx.close(); return {}; },
  async food(){ const {p, ctx, cdp} = await open(); await p.goto("http://localhost:" + PORT + "/"); await ready(p); await throttle(cdp, 4);
    await start(p); await p.tap('#tabbar [data-tab="food"]'); await settle(p, 1200); const r = await stop(p); await ctx.close(); return r; },
  async settings(){ const {p, ctx, cdp} = await open(); await p.goto("http://localhost:" + PORT + "/"); await ready(p); await throttle(cdp, 4);
    await start(p); await p.tap('[data-act="menu"]'); await settle(p, 1000); const r = await stop(p); await ctx.close(); return r; },
  async sheet(){ const {p, ctx, cdp} = await open(); await p.goto("http://localhost:" + PORT + "/"); await ready(p); await throttle(cdp, 4);
    await start(p); const l = await p.$('button[data-act="pauseopen"]'); if (l){ await l.scrollIntoViewIfNeeded(); await l.tap(); } await settle(p, 800);
    await p.keyboard.press("Escape"); await p.evaluate(() => { const c = document.querySelector(".sheet [data-act=close], [data-act=close]"); c && c.click(); }); await settle(p, 600); const r = await stop(p); await ctx.close(); return r; },
  async tabs(){ const {p, ctx, cdp} = await open(); await p.goto("http://localhost:" + PORT + "/"); await ready(p); await throttle(cdp, 4);
    await start(p); for (const t of ["plan", "food", "training", "activities", "today", "plan", "today"]){ await p.tap('#tabbar [data-tab="' + t + '"]'); await p.waitForTimeout(450); } const r = await stop(p); await ctx.close(); return r; },
  async scrollplan(){ const {p, ctx, cdp} = await open(); await p.goto("http://localhost:" + PORT + "/"); await ready(p); await tab(p, "plan"); await settle(p); await throttle(cdp, 4);
    await start(p); for (let i = 0; i < 3; i++){ await swipe(cdp, 200, 700, 200, 150, 16, 10); await p.waitForTimeout(250); } for (let i = 0; i < 3; i++){ await swipe(cdp, 200, 150, 200, 700, 16, 10); await p.waitForTimeout(250); } const r = await stop(p); await ctx.close(); return r; },
  async scrolltoday(){ const {p, ctx, cdp} = await open(); await p.goto("http://localhost:" + PORT + "/"); await ready(p); await throttle(cdp, 4);
    await start(p); for (let i = 0; i < 3; i++){ await swipe(cdp, 200, 700, 200, 150, 16, 10); await p.waitForTimeout(250); } for (let i = 0; i < 3; i++){ await swipe(cdp, 200, 150, 200, 700, 16, 10); await p.waitForTimeout(250); } const r = await stop(p); await ctx.close(); return r; },
};
const out = {};
for (const f of FLOWS){ const runs = []; for (let i = 0; i < RUNS; i++){ try { runs.push(await flows[f]()); } catch (e) { runs.push({err: String(e.message).slice(0, 80)}); } }
  const ok = runs.filter(r => !r.err), k = n => med(ok.map(r => r[n]));
  out[f] = {lt: k("lt"), ltTotal: k("ltTotal"), ltMax: k("ltMax"), dropped: k("dropped"), p95: k("p95"), tap: k("tap"), cls: k("cls"), tti: k("tti"), errs: runs.length - ok.length, sel: ok[0] && ok[0].sel}; }
await b.close(); srv.close();
const n = (x, d = 0) => x == null ? "-" : (+x).toFixed(d);
console.log("| flow | long tasks (n / total ms / max ms) | dropped frames | p95 frame ms | tap ms | CLS | TTI ms |\n|---|---|---|---|---|---|---|");
for (const [f, v] of Object.entries(out)) console.log(`| ${f}${v.errs ? " (" + v.errs + " err)" : ""} | ${n(v.lt)} / ${n(v.ltTotal)} / ${n(v.ltMax)} | ${n(v.dropped)} | ${n(v.p95, 1)} | ${n(v.tap)} | ${n(v.cls, 3)} | ${n(v.tti)} |`);
fs.writeFileSync(process.env.OUT || "perf_flows.json", JSON.stringify(out, null, 1));
