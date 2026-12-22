// Back and swipe-back go to the screen you came from (Dec 22; Matthew: Progress > Training paces > edit paces > Back showed a
// blank page and landed on Coaching and training). Also: an old #more link never stays in the address bar, even before sign-in.
// A made-up member, no live data. Run: node tests/back_where_from.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const T = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8231);
let bad = 0; const t = (ok, name, x) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || x === undefined ? "" : " " + JSON.stringify(x))); if (!ok) bad++; };
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.toISOString().slice(0, 10); };
const profile = {name: "Casey", goal: "half", start: day(-9), raceDate: day(70), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
const ME = {user: {id: "u1", name: "Casey", email: "c@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile, activities: [{id: "a1", date: day(-2), type: "run", name: "Morning Run", mi: 5.1, minutes: 46, source: "garmin"}], done: [], health: [], food: [], features: {},
  ai: {on: true, asked: true, needs: false, available: true}, strava: {available: true, connected: false}, garmin: {available: true, connected: false}};
const b = await chromium.launch();
async function open(signedIn, hash){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true}), p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev|api\.milesetapp\.com/, r => r.fulfill({json: new URL(r.request().url()).pathname === "/api/me" ? ME : {}}));
  await ctx.addInitScript(si => { if (si) localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); }, signedIn);
  await p.goto("http://localhost:8231/index.html" + (hash || "")); await p.waitForTimeout(1800);
  return {p, ctx, errs};
}
const click = (p, s) => p.evaluate(s => { const e = [...document.querySelectorAll(s)].find(e => !e.closest(".pane.off")); if (e) e.click(); return !!e; }, s);
const where = p => p.evaluate(() => ({scr: (document.querySelector("#app .pane:not(.off) .ibar-lt") || {}).textContent || "", back: ((document.querySelector('#app .pane:not(.off) [data-act="back"]') || {}).textContent || "").trim(),
  words: ((document.querySelector("#app .pane:not(.off) .view") || {}).innerText || "").length}));
try {
  { const {p, ctx, errs} = await open(true);
    const step = async s => { t(await click(p, s), "tap " + s); await p.waitForTimeout(650); return where(p); };
    await p.evaluate(() => { const b = [...document.querySelectorAll("#tabbar button")].find(b => b.dataset.tab === "training"); b && b.click(); }); await p.waitForTimeout(700);
    const a = await step('[data-scr="t-paces"]');
    const c = await step('[data-scr="set-paces"]');
    t(c.back === "Training paces" || c.back === "Back", "Set your own paces: the back link names Training paces, or says Back when that is too long", c);
    const d = await step('#app [data-act="back"]');
    t(d.scr === a.scr && d.back === "Progress" && d.words > 100, "Back returns to Training paces (not Coaching and training), with its content", d);
    await step('[data-scr="set-paces"]'); const e = await step('[data-act="pzsave"]');
    t(e.scr === a.scr, "Save with nothing changed also returns to Training paces", e);
    const f = await step('#app [data-act="back"]');
    t(!f.back && f.words > 100, "one more Back is the Progress tab", f);
    // the Settings path still walks up through Settings
    await p.evaluate(() => { const b = document.createElement("button"); b.dataset.act = "go"; b.dataset.scr = "set-train"; document.querySelector("#app .pane:not(.off) .view").appendChild(b); b.click(); }); await p.waitForTimeout(650);
    const g = await step('[data-scr="set-paces"]');
    t(g.back === "Coaching and training" || g.back === "Back", "from Coaching and training, Back names it", g);
    const h = await step('#app [data-act="back"]');
    t(/Coaching/.test(h.scr), "Back returns to Coaching and training", h);
    t(!errs.length, "no page errors", errs); await ctx.close(); }
  for (const si of [false, true]){ const {p, ctx, errs} = await open(si, "#more");
    t(await p.evaluate(() => location.hash !== "#more"), (si ? "signed in" : "signed out / goal setup") + ": an old #more link leaves the address bar");
    t(!errs.length, "no page errors", errs); await ctx.close(); }
} finally { await b.close(); srv.close(); }
console.log(bad ? bad + " failed" : "ALL BACK CHECKS PASSED"); process.exit(bad ? 1 : 0);
