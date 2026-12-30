// Calculator -> plan handoff (Matthew, Nov 27, 2026: "a 'Build a plan around this result' button that opens the app's
// plan-first flow with the visitor's numbers carried in"). The race pace calculator sends ?goal=<5k|10k|half|marathon>&gt=<s>,
// the HYROX calculator ?goal=hyrox, the fueling calculator its own tag only (calc-pace / calc-hyrox / calc-fuel). A signed-out
// visitor's first setup starts on that race and goal time; anything else in the URL is ignored. API mocked; nothing is saved.
//   node tests/calc_handoff.mjs        (CHROME=/usr/bin/google-chrome if Playwright's browser isn't installed)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8098);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});

async function app(qs, switchTo){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage(), calls = []; p.setDefaultTimeout(10000);
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev|\/api\//, r => { const u = new URL(r.request().url()); calls.push(r.request().method() + " " + u.pathname); return r.fulfill({json: {left: 80}}); });
  await p.goto("http://localhost:8098/index.html" + qs); await p.waitForSelector(".welcome h1");
  // Dec 22: the start page always comes first, with the link's sport ticked; the race and goal time wait on the race screen.
  await p.click('.welcome [data-act="d1"]'); await p.waitForSelector('[data-act="gpick"][data-k="pick"]');
  if (!await p.locator('[data-act="gpick"][data-k="pick"][aria-pressed="true"]').count()) await p.click('[data-act="gpick"][data-k="pick"][data-v="run"]');
  await p.click('[data-act="gnext"]'); await p.waitForFunction(() => /race|HYROX/.test(document.querySelector("#obg-h").textContent));
  const read = async () => ({goal: await p.evaluate(() => (document.querySelector('[data-act="gpick"][data-k="goal"][aria-pressed="true"]') || {dataset: {}}).dataset.v || (/HYROX/.test(document.querySelector("#obg-h").textContent) ? "hyrox" : "")),
    gt: await p.locator("#g-gtime").count() ? await p.inputValue("#g-gtime") : null});
  const {goal, gt} = await read(); let other = null, saved = null;
  if (switchTo){ await p.click('[data-act="gpick"][data-k="goal"][data-v="' + switchTo + '"]'); other = await read(); }
  else if (goal){ await p.click('[data-act="gnext"]'); saved = await p.evaluate(() => { for (const st of [localStorage, sessionStorage]) for (const k of Object.keys(st)) try { const d = JSON.parse(st[k]).d1; if (d) return {goal: d.goal, goalSec: d.goalSec || null}; } catch(e){} return null; }); }
  await ctx.close(); return {goal, gt, calls, other, saved};
}
async function site(page, qs){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage();
  await p.route(/fonts\.googleapis|fonts\.gstatic/, r => r.abort());
  await p.goto("http://localhost:8098/home/" + page + (qs || "")); return {ctx, p};
}
const q = (href, k) => new URL(href).searchParams.get(k);
try {
  let r = await app("?src=calc-pace&goal=marathon&gt=12600");
  t(r.goal === "marathon" && r.gt === "3:30:00", "app: ?goal=marathon&gt=12600 starts the plan on Marathon, goal time 3:30:00 (" + r.goal + " " + r.gt + ")");
  t(r.saved && r.saved.goal === "marathon" && r.saved.goalSec === 12600, "app: moving on keeps Marathon and 3:30:00 for the plan (" + JSON.stringify(r.saved) + ")");
  r = await app("?src=calc-pace&goal=marathon&gt=12600", "10k");
  t(r.other.goal === "10k" && r.other.gt === "", "app: switching to another race drops the marathon goal time (" + JSON.stringify(r.other) + ")");
  r = await app("?src=home-goal&goal=marathon");
  t(r.goal === "marathon" && r.gt === "", "app: a race link with no goal time still opens on its race (" + r.goal + " '" + r.gt + "')");
  t(!r.calls.some(c => /PUT|POST/.test(c) && c !== "POST /api/guest-step"), "app: opening with the result sends nothing to the server (only the anonymous step count, which carries no numbers)");
  r = await app("?src=calc-hyrox&goal=hyrox");
  t(r.goal === "hyrox", "app: ?goal=hyrox starts the plan on HYROX (" + r.goal + ")");
  r = await app("?goal=evil&gt=5");
  t(r.goal === "" && r.gt === null, "app: an unknown goal is ignored (nothing ticked, no goal time) (" + r.goal + " '" + r.gt + "')");
  r = await app("?goal=10k&gt=99");
  t(r.goal === "10k" && r.gt === "", "app: a goal time under 10 minutes is ignored, the race is kept (" + r.goal + " '" + r.gt + "')");
  r = await app("");
  t(r.goal === "" && r.gt === null, "app: no result in the URL = the usual start (nothing ticked)");

  // race pace calculator
  let {ctx, p} = await site("race-pace-calculator.html");
  let h = await p.getAttribute("#handoff", "href");
  t(await p.locator("#handoff").innerText() === "Build a plan around this result", "pace page: the result card has 'Build a plan around this result'");
  t(q(h, "src") === "calc-pace" && q(h, "goal") === "half" && q(h, "gt") === "6900", "pace page: default result (half, 1:55:00) carried: " + h);
  await p.selectOption("#d", "42.195"); await p.fill("#th", "3"); await p.fill("#tm", "45"); await p.fill("#ts", "0");
  h = await p.getAttribute("#handoff", "href");
  t(q(h, "goal") === "marathon" && q(h, "gt") === "13500", "pace page: changing to a 3:45 marathon updates the link: " + h);
  await p.click('#mode button[data-m="pace"]'); await p.selectOption("#d", "5"); await p.selectOption("#u", "km"); await p.fill("#pm", "5"); await p.fill("#ps", "0");
  h = await p.getAttribute("#handoff", "href");
  t(q(h, "goal") === "5k" && q(h, "gt") === "1500", "pace page: pace mode, 5:00/km for a 5K carries 25:00: " + h);
  await p.selectOption("#d", "custom");
  h = await p.getAttribute("#handoff", "href");
  t(q(h, "goal") === null && q(h, "gt") === null && q(h, "src") === "calc-pace", "pace page: 'Other distance' carries only the tag: " + h);
  const box = await p.locator("#handoff").boundingBox();
  t(box && box.width <= 390 && box.height >= 44, "pace page: the button fits a phone and is a full-size tap target");
  await ctx.close();
  // the first-touch source still wins on the handoff link, and survives a recalculation
  ({ctx, p} = await site("race-pace-calculator.html", "?src=ig"));
  await p.fill("#tm", "50"); h = await p.getAttribute("#handoff", "href");
  t(q(h, "src") === "ig" && q(h, "goal") === "half" && q(h, "gt") === "6600", "pace page: a visitor who came from ?src=ig keeps 'ig' after recalculating: " + h);
  // end to end: the link opens the app on that plan
  await p.fill("#tm", "45"); h = await p.getAttribute("#handoff", "href");
  await ctx.close();
  const u = new URL(h); r = await app(u.search);
  t(r.goal === "half" && r.gt === "1:45:00", "pace page -> app: the link's result becomes the plan's goal (" + r.goal + " " + r.gt + ")");

  ({ctx, p} = await site("hyrox-pace-calculator.html"));
  h = await p.getAttribute(".handoff a", "href");
  t(q(h, "src") === "calc-hyrox" && q(h, "goal") === "hyrox", "HYROX page: 'Build a HYROX plan around this' opens a HYROX plan: " + h);
  await ctx.close();
  ({ctx, p} = await site("fueling-calculator.html"));
  h = await p.getAttribute(".handoff a", "href");
  t(q(h, "src") === "calc-fuel" && q(h, "goal") === null, "fueling page: its button carries the calc-fuel tag: " + h);
  await ctx.close();
} catch(e){ console.log("FAIL crashed: " + (e && e.stack || e)); bad++; }
await b.close(); srv.close();
console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
