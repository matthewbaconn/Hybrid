import {answerTracking} from "./run_walk.mjs";
// A first marathoner sees how long their longest run is before they build the plan (Boss, Dec 26, 2026; Build 13, new plans only).
// Walks sign-up at 9 mi a week, 3 run days, a race 16 weeks out, to "Your plan", then the Training plan page after saving. Mocks the API.
// Run: node tests/marathon_note.mjs   SHOTS=<dir> saves phone pictures. W=320 for a small phone.
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = +(process.env.PORT || 8098), SHOTS = process.env.SITE_ROOT ? null : process.env.SHOTS;
const SITE = process.env.SITE_ROOT ? path.resolve(process.env.SITE_ROOT) : root;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(SITE, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const b = await chromium.launch();
const ctx = await b.newContext({viewport: {width: +process.env.W || 393, height: 852}, deviceScaleFactor: SHOTS ? 2 : 1});
await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-new", "9999"); } catch(e){} });
const p = await ctx.newPage(), state = {saved: null};
p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
await p.route(/hybrid-api\.hybridapp\.workers\.dev|api\.milesetapp\.com/, async r => {
  const u = new URL(r.request().url());
  if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z"}, profile: null, activities: [], done: [], features: {}, strava: {available: false, connected: false}}});
  if (u.pathname === "/api/profile" && r.request().method() === "PUT"){ state.saved = JSON.parse(r.request().postData() || "{}").profile; return r.fulfill({json: {ok: true}}); }
  return r.fulfill({json: {}});
});
let shot = 0; const snap = async name => { if (SHOTS){ fs.mkdirSync(SHOTS, {recursive: true}); await p.screenshot({path: path.join(SHOTS, String(++shot).padStart(2, "0") + "-" + name + ".png"), fullPage: true}); } };
const h2 = () => p.evaluate(() => (document.querySelector("section.setup h2.sec-t") || {}).textContent || "");
const next = async () => { await p.click('[data-act="next"]'); await p.waitForTimeout(250); };
const err = () => p.evaluate(() => { const e = document.querySelector("#s-err"); return e ? e.textContent.trim() : ""; });
const LINE = /Your longest run before race day is ([\d.]+) mi\. Most marathon plans reach 18 mi or more, but that's too big a jump from where you are now in 16 weeks\. With a later race it can build further\. Plan on walk breaks on race day\./;
try {
  await p.goto("http://localhost:" + PORT + "/"); await p.waitForSelector("h2.sec-t >> text=What's your goal?", {timeout: 15000});
  await p.click('label.opt:has(input[value="marathon"])');
  const d = new Date(); d.setDate(d.getDate() - (d.getDay() + 6) % 7 + 15 * 7 + 5); await p.fill("#s-date", d.toLocaleDateString("en-CA")); await next();
  await p.fill("#s-weekly", "9"); await p.fill("#s-longest", "4.5"); await next();
  for (let i = 0; i < 10 && !(await p.$('section.rsetup[data-rs="preview"]')); i++){
    if (await p.$('input[name="days"]')) for (const k of [0, 1, 2, 3, 4, 5, 6]) if ((await p.isChecked('input[name="days"][value="' + k + '"]')) !== [1, 3, 5].includes(k)) await p.click('label.opt:has(input[name="days"][value="' + k + '"])');
    if (await p.$("#s-w")) await p.fill("#s-w", "150");
    const was = await h2(); await next(); await answerTracking(p); if (await h2() === was && await err()){ console.log("stuck on " + was + ": " + await err()); break; } }
  const txt = await p.evaluate(() => document.querySelector("section.setup").innerText), m = txt.match(LINE);
  t(!!m, "sign-up's plan preview says how long the longest run is" + (m ? " (" + m[1] + " mi)" : ": " + txt.slice(0, 500)));
  t(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scroll");
  await p.evaluate(() => window.scrollTo(0, 0)); if (SHOTS){ fs.mkdirSync(SHOTS, {recursive: true}); await p.screenshot({path: path.join(SHOTS, "longest-run-line.png")}); }
  await next(); await p.waitForTimeout(1500); const s = state.saved || {}, HPp = await p.evaluate(x => { const v = HP.buildPlan(x, x.built).v3; return [v.far, v.longNote || ""]; }, s);
  t(s.pv >= 6 && m && +m[1] === HPp[0] && LINE.test(HPp[1]), "the saved plan has the longest run the line named (" + HPp[0] + " mi, version " + s.pv + ")");
} catch(e){ console.log("FAIL " + e.message.slice(0, 400)); bad++; }
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
