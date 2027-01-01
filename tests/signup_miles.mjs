// "How much do you run now?" at sign-up (Dec 22, 2026): who sees it, and that the wheel, km and the longest run save the right numbers.
// The plans themselves are checked in tests/signup_miles_plans.mjs. Run: node tests/signup_miles.mjs (CHROME=<path> for an installed browser)
import {createRequire} from "node:module"; import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import {fileURLToPath} from "node:url";
const {chromium} = createRequire(import.meta.url)("playwright"), root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png"};
const srv = http.createServer((q, r) => { let p = q.url.split("?")[0]; if (p.endsWith("/")) p += "index.html"; fs.readFile(path.join(root, p), (e, b) => { r.writeHead(e ? 404 : 200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, r)); const url = "http://localhost:" + srv.address().port + "/";
let bad = 0; const t = (ok, m) => { console.log((ok ? "ok   " : "FAIL ") + m); if (!ok) bad++; };
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
async function open(pick, race, o = {}){
  const ctx = await b.newContext({viewport: {width: 375, height: 667}, isMobile: true, hasTouch: true}), p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  await ctx.addInitScript(() => sessionStorage.setItem("hp-intro-seen", "1"));
  await p.route(/^https:/, r => /\/api\//.test(r.request().url()) ? r.fulfill({json: {}}) : r.abort());
  await p.goto(url); await p.waitForSelector(".welcome h1");
  p.tap1 = s => p.evaluate(s => document.querySelector(s).click(), s); p.next = async () => { await p.tap1('.obg-foot [data-act="gnext"]'); await p.waitForTimeout(150); };
  p.has = async s => await p.locator(s).count() > 0; p.wheel = async (s, txt) => { await p.evaluate(([s, x]) => { const w = document.querySelector(s + " .wh"), it = [...w.children]; w.style.scrollBehavior = "auto"; w.scrollTop = it.findIndex(e => e.textContent === x) * 36; }, [s, txt]); await p.waitForTimeout(150); };
  p.at = s => p.locator(s + ' .wh-i[aria-selected="true"]').textContent(); p.row = () => p.locator("#g-longrow em").textContent();
  p.saved = async () => { for (let i = 0; i < 60 && !await p.evaluate(() => localStorage.getItem("hp-pending")); i++) await p.next().catch(() => p.waitForTimeout(150)); return p.evaluate(() => { const x = JSON.parse(localStorage.getItem("hp-pending")); return [x.goal, x.weekly, x.longest]; }); };
  await p.tap1('.welcome [data-act="d1"]'); await p.waitForSelector("#obg-h"); await p.tap1('.ob-list [data-v="' + pick + '"]'); await p.next();
  if (race) await p.tap1('.ob-list [data-v="' + race + '"]'); if (!o.stop) await p.next(); return p; }
const done = async (p, n) => { t(!p.errs.length, n + ": no page errors " + p.errs.join()); await p.context().close(); };
const eq = (a, e, m) => t(JSON.stringify(a) === JSON.stringify(e), m + " " + JSON.stringify(a));
{ const p = await open("run", "marathon"); t(await p.has("#g-miles"), "a marathon runner is asked"); t(await p.at("#g-miles") === "15 mi", "the wheel starts at 15");
  const off = await p.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('#g-miles .wh-i[aria-selected="true"]')); const a = r.getBoundingClientRect(), b = document.querySelector("#g-miles .wh-band").getBoundingClientRect(); return Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2); }); t(off < 1.5, "the picked number is centered in its bar (" + off.toFixed(1) + "px off)"); await p.wheel("#g-miles", "45 mi"); eq(await p.saved(), ["marathon", 45, 14], "45 a week is saved, longest is 30% of it"); await done(p, "45"); }
{ const p = await open("run", "half"); await p.wheel("#g-miles", "Not running yet"); t(!await p.locator("#g-longrow").isVisible(), "not running yet: no longest run row"); eq(await p.saved(), ["half", 0, 2], "not running yet saves 0"); await done(p, "0"); }
{ const p = await open("run", "marathon"); t(!await p.has('button.obg-skip'), "no Skip (Jan 1, 2027): it quietly meant 15 miles a week"); eq(await p.saved(), ["marathon", 15, 5], "an untouched wheel saves the 15 it shows"); await done(p, "no skip"); }
{ const p = await open("run", "5k"); await p.wheel("#g-miles", "30 mi"); await p.tap1('[data-act="gsheet"][data-v="longest"]'); await p.waitForSelector(".ob-psheet");
  const r = await p.locator(".ob-psheet .wh-i").allTextContents(); t(r[0] === "8 mi" && r.at(-1) === "15 mi", "longest run offers a quarter to half of 30: " + r[0] + " to " + r.at(-1));
  await p.wheel(".ob-psheet", "12 mi"); await p.tap1('[data-act="gsheetx"].ob-psheet-x'); t(await p.row() === "Add", "Cancel leaves it empty"); t(await p.at("#g-miles") === "30 mi", "the week's wheel stays at 30 behind the sheet");
  await p.tap1('[data-act="gsheet"][data-v="longest"]'); await p.waitForTimeout(100); await p.wheel(".ob-psheet", "12 mi"); await p.tap1(".ob-psheet-ok"); t(await p.row() === "12 mi", "Done shows 12 mi");
  t(await p.evaluate(() => { const i = [...document.querySelectorAll("[id]")].map(e => e.id); return new Set(i).size === i.length; }), "no id is used twice");
  await p.wheel("#g-miles", "16 mi"); t(await p.row() === "8 mi", "a smaller week brings the longest run down with it"); await p.wheel("#g-miles", "30 mi");
  await p.next(); await p.tap1('[data-act="gback"]'); await p.waitForTimeout(150); t(await p.at("#g-miles") === "30 mi" && await p.row() === "12 mi", "Back keeps both answers"); eq(await p.saved(), ["5k", 30, 12], "both are saved"); await done(p, "longest"); }
{ const p = await open("run", "10k"); await p.tap1('[data-act="gunit"][data-v="metric"]'); await p.waitForTimeout(150); t(/ km$/.test(await p.at("#g-miles")), "km: " + await p.at("#g-miles")); await p.wheel("#g-miles", "50 km"); eq(await p.saved(), ["10k", 31.1, 9], "50 km is saved in miles"); await done(p, "km"); }
{ const p = await open("run", "marathon"); await p.next(); await p.tap1('[data-act="gback"]'); await p.waitForTimeout(100); await p.tap1('[data-act="gback"]'); await p.waitForTimeout(100); await p.tap1('.ob-list [data-v="fitness"]'); await p.next(); t(await p.has("#g-miles"), "no race, just run fitter is asked too"); await done(p, "fitness"); }
for (const [k] of [["swim"], ["strength"], ["bike"]]){ const p = await open(k, null, {stop: true}); let seen = false; for (let i = 0; i < 6 && !await p.has(".ob-about"); i++){ seen = seen || await p.has("#g-miles"); if (await p.has('.obg-foot [disabled]')) await p.tap1('.ob-list [data-act="gpick"]'); await p.next(); } t(!seen && await p.has(".ob-about"), k + " is not asked"); await done(p, k); }
// Jan 1, 2027: HYROX and triathlon are asked too, so a beginner doesn't start on race-effort work
for (const k of ["hyrox", "tri"]){ const p = await open(k, null, {stop: true}); for (let i = 0; i < 4 && !await p.has("#g-miles"); i++){ if (await p.has(".obg-foot [disabled]")) await p.tap1('.ob-list [data-act="gpick"]'); await p.next(); } t(await p.has("#g-miles") && /Your runs start there/.test(await p.innerText(".obg-h")), k + " is asked how much they run");
  await p.tap1('[data-act="gnorun"]').catch(() => p.wheel("#g-miles", "Not running yet")); await p.waitForTimeout(150); const g = await p.saved(); t(g[1] === 0 && g[2] === 2, k + ": not running yet is saved " + JSON.stringify(g)); await done(p, k); }
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "ALL PASS"); process.exit(bad ? 1 : 0);
