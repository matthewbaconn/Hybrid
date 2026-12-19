// Closing a sheet is smooth, not instant (Dec 11, Matthew: "when you hit a button or you swipe out of something ... there should be
// smooth transition. It should not be instant right away like it's a web app"). A sheet you close slides back down and its backdrop
// fades; it takes no taps while it leaves; opening another sheet right away clears it; with Reduce Motion on it goes at once.
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import "../plan.js";
const HP = globalThis.HP;
const root = process.env.APP_ROOT || path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const T = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".webp": "image/webp"};
const PORT = 8173, VIDEO = process.env.VIDEO;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const TODAY = day(0), monday = n => { const d = new Date(Date.now() + n * 864e5); return day(n - (d.getDay() + 6) % 7); };
const base = {name: "T", goal: "half", start: monday(-9), raceDate: day(70), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 172, lifts: 2, liftExp: "Some", days: [0,1,2,3,4,5,6], longDay: 6};
const plan0 = HP.buildPlan(base, TODAY), days = plan0.weeks.flatMap(w => w.days).filter(d => d.date > TODAY && d.date <= day(13));
const keyOf = type => { for (const d of days){ const i = d.sessions.findIndex(s => s.type === type); if (i >= 0) return d.date + "-" + i; } return null; };
const ME = {user: {id: "u1", name: "Tess", email: "t@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile: base, activities: [{id: "a-run", source: "manual", date: day(-1), start_local: day(-1) + "T07:00:00", type: "run", name: "Morning Run", mi: 5, minutes: 42}], done: [], health: [], weights: [],
  features: {ready2: true, ask: true, rename: true}, ai: {on: true, asked: true, needs: false, available: true}, coach: true,
  garmin: {available: true, connected: false, last_push: null}, strava: {available: true, connected: false}};

const b = await chromium.launch(); let bad = 0;
const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) bad++; };
const SHEETS = {editworkout: {act: "aedit", id: "a-run"}, newworkout: {act: "mywnew"}, change: {act: "chgopen", key: keyOf("easy")}};
async function page(motion){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: VIDEO ? 2 : 1, isMobile: true, hasTouch: true, colorScheme: "light", reducedMotion: motion,
    ...(VIDEO ? {recordVideo: {dir: VIDEO, size: {width: 390, height: 844}}} : {})}), p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const pn = new URL(r.request().url()).pathname; r.fulfill({json: pn === "/api/me" ? ME : {}}); });
  await ctx.addInitScript(() => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-theme", "light"); });
  await p.goto("http://localhost:" + PORT + "/index.html"); await p.waitForTimeout(1800);
  return {ctx, p, errs};
}
const open = (p, js) => p.evaluate(d => { const bt = document.createElement("button"); for (const [k, v] of Object.entries(d)) bt.dataset[k] = v; (document.querySelector(".view") || document.body).appendChild(bt); bt.click(); bt.remove(); }, js);
const tapAbove = p => p.evaluate(() => document.querySelector("body > .back:not(.out)").click());   // a tap on the dark area around the sheet
const state = p => p.evaluate(() => { const all = [...document.querySelectorAll("body > .back")], bk = all[all.length - 1], sh = bk && bk.querySelector(".sheet");
  return {txt: sh ? sh.innerText.trim().length : 0, n: all.length, out: !!(bk && bk.classList.contains("out")), y: sh ? Math.round(sh.getBoundingClientRect().top) : null, op: bk ? (cs => { const m = (cs.backgroundColor.match(/[\d.]+/g) || []).map(Number); return +cs.opacity * (m.length > 3 ? m[3] : m.length ? 1 : 0) / (window.__dim0 || 1); })(getComputedStyle(bk)) : null, pe: bk ? getComputedStyle(bk).pointerEvents : null, lock: document.documentElement.classList.contains("sheet-open")}; });

if (VIDEO){
  const {ctx, p} = await page("no-preference");
  for (const js of Object.values(SHEETS)){ await open(p, js); await p.waitForTimeout(900); await tapAbove(p); await p.waitForTimeout(900); }
  await ctx.close(); await b.close(); srv.close(); process.exit(0);
}
for (const [name, js] of Object.entries(SHEETS)){
  const {ctx, p, errs} = await page("no-preference");
  await open(p, js); await p.waitForTimeout(700);
  const y0 = (await state(p)).y;
  await p.evaluate(() => { const all = [...document.querySelectorAll("body > .back")], bk = all[all.length - 1], m = (getComputedStyle(bk).backgroundColor.match(/[\d.]+/g) || []).map(Number); window.__dim0 = (m.length > 3 ? m[3] : 1) || 1; });   // the open dim, so "op" is 1 before closing
  await tapAbove(p);
  await p.waitForTimeout(120); const mid = await state(p);
  ok(mid.n === 1 && mid.out && mid.y > y0 + 20 && mid.op < 1 && mid.pe === "none", name + ": closing slides the sheet down and fades the backdrop " + JSON.stringify({y0, ...mid}));
  ok(!mid.lock, name + ": the page underneath scrolls again as soon as you close it");
  await p.waitForTimeout(400); let end = await state(p);
  ok(end.n === 0, name + ": gone once it has slid away " + JSON.stringify(end));
  await open(p, js); await p.waitForTimeout(500); await tapAbove(p); await p.waitForTimeout(60); await open(p, js); await p.waitForTimeout(50);
  end = await state(p); ok(end.n === 1 && !end.out, name + ": opening it again straight away leaves just the new one " + JSON.stringify(end));
  await p.waitForTimeout(600); end = await state(p); ok(end.n === 1 && !end.out && Math.abs(end.y - y0) < 4 && end.txt > 20, name + ": and the new one stays open, filled in " + JSON.stringify(end));
  if (name !== "newworkout"){ await open(p, js); await p.waitForTimeout(80); end = await state(p);   // opened again while it is open (one sheet leading to another): the new one replaces it at once
  ok(end.n === 1 && !end.out && end.txt > 20, name + ": opening it over itself leaves one filled-in sheet " + JSON.stringify(end)); }
  ok(!errs.length, name + ": no page errors " + errs.slice(0, 2).join(" | "));
  await ctx.close();
}
{ const {ctx, p} = await page("reduce");
  await open(p, SHEETS.editworkout); await p.waitForTimeout(400); await tapAbove(p); await p.waitForTimeout(30);
  ok((await state(p)).n === 0, "Reduce Motion: the sheet goes at once"); await ctx.close(); }
await b.close(); srv.close();
console.log(bad ? bad + " failed" : "ALL PASS"); process.exit(bad ? 1 : 0);
