// Workout recap preview pictures (Dec 7 redesign): a strength session and a run, light and dark, on a small (375x667) and a
// large (430x932) iPhone. Mocks the API in the browser (test member, no live data). Also checks the layout: nothing scrolls
// sideways, the last button clears the tab bar, and the hero, stats and week row are centred.
// Run: OUT=<folder> node tests/recap_shots.mjs   (serves this folder itself; without OUT it only checks)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const OUT = process.env.OUT; if (OUT) fs.mkdirSync(OUT, {recursive: true});
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(0);
const PORT = srv.address().port;
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const mon = (() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7); return day(Math.round((d - Date.now()) / 864e5)); })();
const profile = {name: "Tess", goal: "half", start: mon, raceDate: day(70), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 172, lifts: 3, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
const ACTS = {
  lift: {id: "a-lift", source: "garmin", date: day(0), start_local: day(0) + "T15:30:00", type: "lift", name: "Strength", minutes: 22, avg_hr: 112, cal: 148},
  run: {id: "a-run", source: "garmin", date: day(0), start_local: day(0) + "T07:05:00", type: "run", name: "Morning Run", mi: 3.1, minutes: 27, avg_hr: 152}};
const REV = {
  lift: {headline: "Strength done", meaning: "A short full-body session: enough to keep the habit and the strength without taking anything from your runs.", next: "Keep tomorrow's run easy and conversational.", verdict: "ok", title: "Strength"},
  run: {headline: "Right on target", numbers: "3.1 mi · 8:42/mi", meaning: "Easy pace held all the way, which is what builds your aerobic base.", next: "Keep tomorrow easy too.", verdict: "ok", title: "Easy run"}};
const b = await chromium.launch();
for (const kind of ["lift", "run"]) for (const theme of ["light", "dark"]) for (const [sz, vp] of [["small", {width: 375, height: 667}], ["large", {width: 430, height: 932}]]){
  const a = ACTS[kind];
  const ctx = await b.newContext({viewport: vp, deviceScaleFactor: 2, isMobile: true, hasTouch: true}), p = await ctx.newPage();
  await p.route(/fonts\.googleapis|fonts\.gstatic/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Tess Ray", email: "t@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile, activities: [a], reviews: {[a.id]: REV[kind]},
      features: {rename: true, ask: true}, coach: true, ai: {on: true, asked: true, needs: false, available: true}, strava: {available: true, connected: false}}});
    return r.fulfill({json: {ok: true}}); });
  await ctx.addInitScript(th => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-theme", th); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-actpop", "[]"); } catch(e){} }, theme);
  await p.goto("http://localhost:" + PORT + "/index.html#recap=" + a.id);
  await p.waitForSelector(".rc-hero .rc-h", {timeout: 10000}).catch(() => {});
  await p.waitForFunction(() => { const s = document.getElementById("splash"); return !s || getComputedStyle(s).display === "none" || s.hidden || +getComputedStyle(s).opacity === 0; }, null, {timeout: 8000}).catch(() => {});
  await p.waitForTimeout(900);
  const tag = kind + "-" + theme + "-" + sz;
  const L = await p.evaluate(() => {
    const r = s => { const e = document.querySelector(s); return e ? e.getBoundingClientRect() : null; }, hero = r(".rc-hero"), tb = document.getElementById("tabbar");
    const mid = e => e ? (e.left + e.right) / 2 : null, cx = hero ? mid(hero) : 0;
    const off = s => [...document.querySelectorAll(s)].map(e => Math.abs(mid(e.getBoundingClientRect()) - cx));
    window.scrollTo(0, document.scrollingElement.scrollHeight); 
    const last = [...document.querySelectorAll(".rc-acts .btn")].pop(), lb = last && last.getBoundingClientRect(), tr = tb && !tb.hidden ? tb.getBoundingClientRect() : null, ab = document.getElementById("askbar"), ar = ab && !ab.hidden ? ab.getBoundingClientRect() : null;
    const top = Math.min(tr ? tr.top : innerHeight, ar ? ar.top : innerHeight);
    return {wide: document.scrollingElement.scrollWidth, centred: Math.max(0, ...off(".rc-hero .rc-kick, .rc-hero .rc-h, .rc-hero .rc-you, .rc-hero .rc-chips, .rc-nums, .rc-dots")),
      padL: hero ? parseFloat(getComputedStyle(document.querySelector(".rc-hero")).paddingLeft) : 0, clear: lb ? top - lb.bottom : -1,
      btns: [...document.querySelectorAll(".rc-acts .btn")].map(e => e.textContent.trim())};
  });
  t(L.wide <= vp.width, tag + ": nothing scrolls sideways (" + L.wide + ")");
  t(L.centred < 2, tag + ": eyebrow, title, summary, pill, stats and week dots share one centre line (off by " + L.centred.toFixed(1) + "px)");
  t(L.padL >= 20, tag + ": the hero card has inner padding (" + L.padL + "px)");
  t(L.clear >= 12, tag + ": the last button sits clear of the tab bar and coach bar (" + Math.round(L.clear) + "px)");
  t(L.btns.length === 2 && /Back to my week/.test(L.btns[1]), tag + ": two buttons, the second goes to the plan (" + L.btns.join(" | ") + ")");
  if (OUT){ for (const [end, y] of [["top", 0], ["bottom", 1e6]]){ await p.evaluate(y => window.scrollTo(0, y), y); await p.waitForTimeout(350);
    await p.screenshot({path: path.join(OUT, tag + "-" + end + ".png")}); } }
  await ctx.close();
}
await b.close(); srv.close(); process.exit(bad ? 1 : 0);
