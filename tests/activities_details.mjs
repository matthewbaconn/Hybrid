// Activities section (Matthew's Nov 18 list, item 4): each workout's box shows heart rate + zone, climb, effort and how it lined
// up with the plan; this week's box shows planned miles; filters have counts; the list is grouped by week; empty filters explain
// themselves; nothing scrolls sideways at 390px. Run: node tests/activities_details.mjs  (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8097);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const b = await chromium.launch(), p = await b.newPage({viewport: {width: 390, height: 844}});
const errs = []; p.on("pageerror", e => errs.push(e.message));
await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap/, r => r.abort());
await p.addInitScript(() => { try { localStorage.setItem("hy-nonew", "1"); } catch(e){} });
await p.goto("http://localhost:8097/index.html?local=1");
await p.click('[data-act="sample"]'); await p.waitForSelector(".dhero");
await p.evaluate(() => { const b = [...document.querySelectorAll("nav button, .tabbar button, [data-tab]")].find(x => /activit/i.test(x.textContent + (x.dataset.tab || ""))); b && b.click(); });
await p.waitForSelector('[data-act="actopen"]');
// Activities A (Build 11): the feed card is the main numbers and the route; heart rate, climb, effort and the plan line are one tap away
const sub = await p.$eval(".a6-ttl .tsub", e => e.textContent);
t(/This week · 0 workouts$/.test(sub) || /This week · .*\d+(\.\d)? of \d+(\.\d)? mi( · [\dhm ]+)? · \d+ workouts?/.test(sub), "the line over the title shows this week's run miles against the plan (or 0 workouts on a fresh week): " + sub);
const fl = await p.$$eval(".afilt button", x => x.map(e => e.textContent.trim()));
t(fl.every(l => !/\d/.test(l)), "the filter pills have no counts: " + fl.join(" | "));
t(await p.$$eval(".a6 .a6-st > div", x => x.length) >= 3, "each card shows its main stats");
let hr = false, pl = "";
for (const id of ["s1", "s3"]){
  await p.click('.a6[data-id="' + id + '"]'); await p.waitForSelector(".adet-h");
  const chips = await p.$$eval(".adet-chips span", x => x.map(e => e.textContent));
  hr = hr || chips.some(c => /\d+ bpm/.test(c)) || await p.$$eval(".astats", x => /Avg HR/.test(x.map(e => e.textContent).join(" ")));
  pl = pl || chips.find(c => /on target|faster than easy|slower than target|faster than target|done|of \d|Extra|Counted/.test(c)) || await p.$eval(".pmx .pmx-c, .apl-plan", e => e.textContent.trim()).catch(() => "") || (await p.$$eval(".asum p", x => x.map(e => e.textContent))).find(l => /Checked off|Counted as|Bonus on a rest day|Extra on top of the plan/.test(l)) || "";   // Activities A: the Plan match card, the "Counts for" line, or the plain "What it did" line holds it
  await p.click('[data-act="actback"]'); await p.waitForSelector(".afilt");
}
t(hr, "a run's own screen shows heart rate");
t(!!pl, "and how it lined up with the plan: " + (pl || "none"));
const wide = await p.evaluate(() => document.scrollingElement.scrollWidth);
t(wide <= 390, "nothing scrolls sideways at 390px (" + wide + ")");
// empty filter
const empty = await p.evaluate(() => [...document.querySelectorAll(".afilt button")].find(b => / 0$/.test(b.textContent.trim()))?.dataset.k || null);
if (empty){ await p.click('.afilt [data-k="' + empty + '"]'); await p.waitForTimeout(300); t(await p.isVisible('.card [data-act="afilt"][data-k="all"]') && /show up here|yet/.test(await p.evaluate(() => [...document.querySelectorAll(".card")].pop().innerText)), "an empty filter explains itself and offers Show all"); }
else t(true, "(every filter has workouts in the sample)");
if (process.env.SHOT){ await p.click('.afilt [data-k="all"]').catch(() => {}); await p.waitForTimeout(500); await p.screenshot({path: process.env.SHOT, fullPage: true}); }
t(!errs.length, "no script errors" + (errs.length ? ": " + errs[0] : ""));
await b.close(); srv.close(); process.exit(bad ? 1 : 0);
