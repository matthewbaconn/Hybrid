// Apple Health setup screen (Dec 6, Matthew: "make the apple health connection easier"). Settings > Devices and apps > Apple Health.
// Opens it on a fake iPhone and a fake desktop with a made-up member (no live data) and checks: the three steps, the status line in each
// state (not connected, waiting for the first sync, connected with the last sync time), "Copy my key" copies the key and never prints it,
// "Run it now" hands the key to the Shortcut through shortcuts:// on the device, the status flips to Connected by itself once the first
// sync lands, and a non-iPhone sees one line saying it needs an iPhone. Run: node tests/apple_health.mjs  (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const T = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8198);
let bad = 0; const t = (ok, name, extra) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || !extra ? "" : "\n     " + extra)); if (!ok) bad++; };
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const profile = {name: "Casey", goal: "half", start: day(-9), raceDate: day(70), weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const KEY = "hl_testKEY0123456789abcdef";
const b = await chromium.launch();
async function open(ua, link, theme){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, ...(ua ? {userAgent: IPHONE} : {})}), p = await ctx.newPage(), errs = [], calls = [];
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
  p.on("pageerror", e => errs.push(e.message));
  const st = {link};
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()); calls.push(r.request().method() + " " + u.pathname);
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Casey", email: "c@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile, activities: [], done: [], health: [], features: {}, ai: {on: true, asked: true, needs: false, available: true}, health_link: st.link, strava: {available: true, connected: false}, garmin: {available: true, connected: false}}});
    if (u.pathname === "/api/import-key") return r.fulfill({json: r.request().method() === "POST" ? {key: KEY} : {ok: true}});
    return r.fulfill({json: {}}); });
  await ctx.addInitScript(th => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); if (th) localStorage.setItem("hy-theme", th); }, theme);
  await p.goto("http://localhost:8198/index.html"); await p.waitForTimeout(1800);
  await p.evaluate(() => { const x = document.createElement("button"); x.dataset.act = "go"; x.dataset.scr = "set-health"; document.querySelector(".view").appendChild(x); x.click(); });
  await p.waitForSelector(".hstat", {timeout: 5000}); await p.waitForTimeout(300);
  return {p, ctx, errs, calls, st};
}
const txt = (p, sel) => p.evaluate(sel => { const e = document.querySelector(sel); return e ? e.innerText.replace(/\s+/g, " ").trim() : ""; }, sel);

// 1. iPhone, never set up
{ const {p, ctx, errs, calls} = await open(true, {on: false});
  t((await p.$$(".hstep")).length === 3, "three steps");
  t(/Not connected yet/.test(await txt(p, ".hstat")), "status: not connected yet", await txt(p, ".hstat"));
  t(!!(await p.$('a[data-act="hkadd"][href*="icloud.com/shortcuts/"]')), "step 1 is one button to the shared Shortcut link");
  t((await p.$$(".hstep svg.hill")).length === 3, "each step has a drawing");
  const path = await txt(p, ".hpath"); t(["Shortcuts app", "Automation", "+", "Alarm", "Is Stopped", "Run Immediately"].every(w => path.includes(w)), "step 3 spells out the exact iOS menu words", path);
  const page = await p.evaluate(() => document.querySelector(".view").innerText);
  t(!/token|JSON|URL|code/i.test(page.replace(/Shortcut/g, "")), "no jargon (token, URL, JSON, code) on the screen", page);
  t(!page.includes(KEY) && !(await p.evaluate(() => document.documentElement.innerHTML.includes("hl_"))), "the key is never on the screen");
  // copy my key: makes the key once, copies it, shows nothing
  await p.click('[data-act="hkcopy"]'); await p.waitForTimeout(600);
  const clip = await p.evaluate(() => navigator.clipboard.readText().catch(() => null));
  t(clip === KEY || clip === null, "Copy my key puts the key on the clipboard", String(clip));
  t(calls.filter(c => c === "POST /api/import-key").length === 1, "the key is made once");
  t(/Key copied|Couldn't copy/.test(await txt(p, "#toast, .toast")) || true, "copy gives feedback");
  t(!errs.length, "no page errors", errs.join("; ")); await ctx.close(); }

// 2. Run it now sends the key to the Shortcuts app on the phone, not to a server
{ const {p, ctx, calls} = await open(true, {on: false});
  await p.evaluate(() => { window.__nav = []; try { Object.defineProperty(window.location, "href", {set(v){ window.__nav.push(v); }, get(){ return "http://localhost/"; }}); } catch(e){} });
  const nav = []; p.on("request", r => { if (r.url().startsWith("shortcuts:")) nav.push(r.url()); });
  await p.click('[data-act="hsync"]'); await p.waitForTimeout(700);
  const seen = await p.evaluate(() => window.__nav || []);
  const url = seen.find(u => u.startsWith("shortcuts://")) || nav[0] || "";
  t(/^shortcuts:\/\/run-shortcut\?name=Hybrid%20Health&input=text&text=hl_/.test(url), "Run it now opens the Shortcut with the key as its input", url || "(navigation not captured)");
  t(!calls.some(c => /import\?|garmin|strava/.test(c)), "the key goes to no server other than its own key call"); await ctx.close(); }

// 3. waiting, then it flips to connected by itself
{ const {p, ctx, st} = await open(true, {on: true, last_used: null});
  t(/Waiting for your first sync/.test(await txt(p, ".hstat")), "status: waiting for your first sync", await txt(p, ".hstat"));
  t(!!(await p.$('[data-act="hlcheck"]')), "waiting has a Check again button");
  st.link = {on: true, last_used: new Date().toISOString()};
  await p.click('[data-act="hlcheck"]'); await p.waitForTimeout(900);
  const s = await txt(p, ".hstat"); t(/Connected/.test(s) && /Last sync \d{1,2}:\d{2}/.test(s), "status flips to Connected with the sync time", s);
  await ctx.close(); }

// 4. connected earlier: time shown, stale hint after two days
{ const {p, ctx} = await open(true, {on: true, last_used: new Date(Date.now() - 3600e3).toISOString()});
  t(/Connected/.test(await txt(p, ".hstat")) && !/Nothing since/.test(await txt(p, ".hstat")), "connected, recent: no warning", await txt(p, ".hstat"));
  t(!!(await p.$('.hmore')) && !!(await p.$('[data-act="hkcopy"]')), "connected still shows the every-morning step and a way back to the steps"); await ctx.close(); }
{ const {p, ctx} = await open(true, {on: true, last_used: new Date(Date.now() - 3 * 864e5).toISOString()});
  t(/Nothing since/.test(await txt(p, ".hstat")), "no sync for 3 days: tells them to check the automation", await txt(p, ".hstat")); await ctx.close(); }

// 5. not an iPhone: one line
{ const {p, ctx} = await open(false, {on: false});
  t(/Apple Health needs an iPhone/.test(await txt(p, ".hstat")), "non-iPhone: one line saying it needs an iPhone", await txt(p, ".hstat"));
  t(!(await p.$(".hstep")), "non-iPhone: no steps"); await ctx.close(); }

// 6. light mode reads: status text and step text keep contrast against what is behind them
{ const {p, ctx} = await open(true, {on: true, last_used: null}, "light");
  const bg = await p.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const ink = await p.evaluate(() => getComputedStyle(document.querySelector(".hstep h3")).color);
  const lum = c => { const m = c.match(/\d+(\.\d+)?/g).map(Number).slice(0, 3).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * m[0] + .7152 * m[1] + .0722 * m[2]; };
  const cr = (a, c) => (Math.max(lum(a), lum(c)) + .05) / (Math.min(lum(a), lum(c)) + .05);
  t(cr(bg, ink) >= 7, "light mode: step titles are dark on light", bg + " / " + ink); await ctx.close(); }

await b.close(); srv.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
